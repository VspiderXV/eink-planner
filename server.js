'use strict';
/**
 * E-Ink Planner Generator - local web server.
 *
 * Privacy model: everything runs on the user's own machine. The server
 *  - listens on the loopback interface only (127.0.0.1) and refuses to start on
 *    any other address unless ALLOW_REMOTE=1 is set on purpose,
 *  - makes no outgoing network requests and loads no third-party scripts, fonts or images,
 *  - keeps no database or log of the settings it receives (only "generated <file>, <size>").
 *
 * Endpoints
 *   GET  /api/options   device / country / style lists used to build the form
 *   POST /api/preview   one sample page of each kind as a small PDF (live preview)
 *   POST /api/generate  the full planner PDF (downloaded by the browser)
 * Everything else is static files from ./public plus the pdf.js build under /vendor/pdfjs.
 */
const path = require('path');
const express = require('express');
const { DEVICES, TOOLBARS } = require('./src/devices');
const { COUNTRIES } = require('./src/holidays');
const { normalize, fileName, STYLES, PAPERS } = require('./src/options');
const { generatePlanner, generatePreview } = require('./src/planner');
const { InputError } = require('./src/errors');
const { LAYOUT, ZONES, TAB_KEYS } = require('./src/layout');
const { STR } = require('./src/i18n');

const PORT = parseInt(process.env.PORT, 10) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const ALLOW_REMOTE = process.env.ALLOW_REMOTE === '1';
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

// Safety net: never expose the planner (and whatever a user types into it) to the network by accident.
if (!LOOPBACK.has(HOST) && !ALLOW_REMOTE) {
  console.error(`Refusing to listen on "${HOST}". This tool is meant to stay on your own computer.\n` +
    'Set ALLOW_REMOTE=1 if you really want to serve it on a network.');
  process.exit(1);
}

// Content-Security-Policy: only same-origin resources; no inline/remote scripts, no framing, no form posts.
// 'wasm-unsafe-eval' is required by pdf.js' WebAssembly decoders; plain eval() stays blocked.
const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const app = express();
app.disable('x-powered-by');

/** Reject requests whose Host header is not loopback (defence against DNS-rebinding attacks). */
app.use((req, res, next) => {
  if (ALLOW_REMOTE) return next();
  const hostName = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  if (!LOOPBACK.has(hostName)) return res.status(403).type('text/plain').send('Forbidden host');
  return next();
});

/** Security headers for every response. */
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  });
  next();
});

// Settings are small JSON objects; anything bigger (or not JSON) is rejected.
app.use(express.json({ limit: '100kb', type: 'application/json' }));

// pdf.js (used only for the in-page preview) is served from node_modules so no CDN is needed.
app.use('/vendor/pdfjs', express.static(path.join(__dirname, 'node_modules', 'pdfjs-dist', 'build'), { dotfiles: 'deny' }));
app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'deny' }));

/** Static lists the front-end needs to build its form (single source of truth lives in ./src). */
app.get('/api/options', (req, res) => {
  res.json({
    devices: DEVICES.map(({ id, brand, name, token, w, h, ppi }) => ({ id, brand, name, token, w, h, ppi })),
    countries: COUNTRIES, styles: STYLES, papers: PAPERS,
    toolbars: TOOLBARS,
    zones: ZONES, tabKeys: TAB_KEYS,
    // page sections, each with its default heading per planner language
    layout: Object.fromEntries(Object.entries(LAYOUT).map(([page, defs]) => [page,
      defs.map((d) => ({ ...d, names: d.str ? { en: STR.en[d.str], es: STR.es[d.str] } : null }))])),
  });
});

/**
 * Wraps an async route so that:
 *  - InputError (bad user settings) -> HTTP 400 with its user-facing message,
 *  - anything else                  -> HTTP 500 with a generic message; details stay in the server console only.
 */
const route = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof InputError) return res.status(400).json({ error: err.message });
    console.error('Internal error:', err && err.stack ? err.stack : err);
    return res.status(500).json({ error: 'Something went wrong while building the planner.' });
  }
};

/** Builds the full planner and returns it as a PDF download (see fileName() in src/options.js). */
app.post('/api/generate', route(async (req, res) => {
  const opts = normalize(req.body);
  const t0 = Date.now();
  const pdf = await generatePlanner(opts);
  const filename = fileName(opts); // sanitised in src/options.js
  console.log(`Generated ${filename} (${(pdf.length / 1024).toFixed(0)} KB) in ${Date.now() - t0} ms`);
  res.attachment(filename); // sets Content-Type and an encoding-safe Content-Disposition
  res.set({
    'Content-Length': pdf.length,
    'Cache-Control': 'no-store',
  });
  res.send(Buffer.from(pdf));
}));

/**
 * Live preview: a PDF that only renders one sample page per page type.
 * Header X-Preview-Pages = "key:page,key:page,..." (1-based page numbers in that PDF).
 * Headers X-Planner-Pages / X-Planner-Bytes = page count and approximate size of the full planner.
 */
app.post('/api/preview', route(async (req, res) => {
  const { bytes, samples, estimate } = await generatePreview(normalize(req.body));
  res.set({
    'X-Planner-Pages': estimate.pages,
    'X-Planner-Bytes': estimate.bytes,
    'Content-Type': 'application/pdf',
    'X-Preview-Pages': samples.map((x) => `${x.key}:${x.page + 1}`).join(','),
    'Cache-Control': 'no-store',
  });
  res.send(Buffer.from(bytes));
}));

// Malformed JSON bodies and the like: answer with JSON, never with a stack trace.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err && err.status >= 400 && err.status < 500 ? err.status : 500;
  res.status(status).json({ error: status === 500 ? 'Something went wrong.' : 'Invalid request.' });
});

app.listen(PORT, HOST, () => console.log(`E-Ink Planner Generator running at http://${HOST}:${PORT}`));
