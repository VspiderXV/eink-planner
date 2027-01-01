'use strict';
/**
 * Developer tool: loads a page in a headless Chromium-based browser (Edge or Chrome), optionally runs
 * some JavaScript, prints console errors / CSP violations and saves a screenshot.
 *
 *   node test/browser.js <url> <out.png> [evalBefore] [width=1400] [height=1000] [evalAfter]
 *
 * The browser is found automatically in the usual install locations; set BROWSER_PATH to override.
 * It is started with a throw-away profile (deleted afterwards) and its debugging port only listens
 * on 127.0.0.1. Nothing here is used by the app itself.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const [url, out, pre, W = '1400', H = '1000', post] = process.argv.slice(2);
if (!url || !out) { console.error('usage: node test/browser.js <url> <out.png> [evalBefore] [width] [height] [evalAfter]'); process.exit(2); }

/** Returns the first browser executable that exists on this machine. */
function findBrowser() {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) { console.error('No Chrome/Edge found. Set BROWSER_PATH.'); process.exit(2); }
  return found;
}

const port = 9333 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'planner-browser-'));
const proc = spawn(findBrowser(), ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1',
  `--user-data-dir=${profile}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Stops the browser and removes the temporary profile. */
function cleanup(code) {
  try { proc.kill(); } catch (_) { /* already gone */ }
  setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) { /* best effort */ } process.exit(code); }, 500);
}

(async () => {
  let targets;
  for (let i = 0; i < 40; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.find((t) => t.type === 'page')) break; } catch (_) { /* browser still starting */ }
    await sleep(250);
  }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });

  let id = 0;
  const pending = {};
  const logs = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending[d.id]) pending[d.id](d);
    else if (d.method === 'Runtime.consoleAPICalled') logs.push(`${d.params.type}: ${d.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    else if (d.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + JSON.stringify(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    else if (d.method === 'Log.entryAdded' && d.params.entry.level !== 'info') logs.push(`${d.params.entry.source}/${d.params.entry.level}: ${d.params.entry.text} ${d.params.entry.url || ''}`);
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result;

  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  await sleep(4500);
  if (pre) { const r = await evalJs(pre); console.log('eval:', JSON.stringify(r?.result?.value ?? r)); await sleep(2500); }
  if (post) { const r = await evalJs(post); console.log('post:', JSON.stringify(r?.result?.value ?? r)); }
  const st = await evalJs("(document.getElementById('status')||{}).textContent + ' | tabs: ' + ((document.getElementById('ptabs')||{}).textContent)");
  console.log(st?.result?.value);
  console.log(logs.length ? 'console/log messages:\n' + logs.join('\n') : 'no console errors or CSP violations');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  ws.close();
  cleanup(0);
})().catch((e) => { console.error(e); cleanup(1); });
