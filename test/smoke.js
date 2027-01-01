'use strict';
/**
 * Smoke test (run with `npm test`): generates planners for several configurations and checks that
 *  - the PDFs build, have the expected page counts and a PDF outline,
 *  - every internal hyperlink points at a real page,
 *  - invalid settings are rejected with an InputError,
 *  - file names follow Planner_YEAR_DEVICE.pdf.
 * No network, no browser and no files are needed.
 */
const assert = require('assert');
const { PDFDocument, PDFName, PDFArray, PDFDict } = require('pdf-lib');
const { normalize, fileName } = require('../src/options');
const { generatePlanner, generatePreview } = require('../src/planner');
const { InputError } = require('../src/errors');

const ALL = { year: 1, quarter: 1, month: 1, week: 1, day: 1, todo: 1, habits: 1, meetings: 1, notes: 1, goals: 1, budget: 1, braindump: 1, food: 1 };

/** Counts pages/links in a PDF and how many links do not point at a page of the same document. */
async function inspect(bytes) {
  const doc = await PDFDocument.load(bytes);
  const pages = doc.getPages();
  const refs = new Set(pages.map((p) => p.ref.toString()));
  let links = 0, bad = 0;
  for (const p of pages) {
    const annots = p.node.Annots();
    if (!annots) continue;
    for (let i = 0; i < annots.size(); i++) {
      const dest = annots.lookup(i, PDFDict).lookup(PDFName.of('Dest'), PDFArray);
      links++;
      if (!refs.has(dest.get(0).toString())) bad++;
    }
  }
  return { pages: pages.length, links, bad, outline: !!doc.catalog.get(PDFName.of('Outlines')) };
}

const cases = [
  ['whole year, all pages', { startDate: '2027-01-01', endDate: '2027-12-31', sections: ALL, cover: true }, { minPages: 500, name: 'Planner_2027_Boox_NoteAir.pdf' }],
  ['quarter, landscape', { startDate: '2027-04-01', endDate: '2027-06-30', orientation: 'landscape', sections: ALL, style: 'modern', lang: 'es', country: 'MX' }, { minPages: 100 }],
  ['multi-year overview', { startDate: '2027-01-01', endDate: '2028-12-31', sections: { year: 1, month: 1, week: 1 }, style: 'elegant' }, { minPages: 100 }],
  ['single month, weekly meetings', { startDate: '2027-02-01', endDate: '2027-02-28', sections: { month: 1, meetings: 1, day: 1 }, meetingMode: 'weekly', meetingName: 'Sync', meetingDay: 2 }, { minPages: 30 }],
];

(async () => {
  for (const [label, extra, expect] of cases) {
    const o = normalize({ device: 'boox-air', country: 'US', habits: 'Water\nRead', ...extra });
    const r = await inspect(await generatePlanner(o));
    assert.ok(r.pages >= expect.minPages, `${label}: only ${r.pages} pages`);
    assert.strictEqual(r.bad, 0, `${label}: ${r.bad} broken links`);
    assert.ok(r.links > 0 && r.outline, `${label}: missing links/outline`);
    if (expect.name) assert.strictEqual(fileName(o), expect.name);
    console.log(`ok  ${label}: ${r.pages} pages, ${r.links} links`);
  }

  // live-preview mode renders one sample per page type
  const pv = await generatePreview(normalize({ device: 'remarkable-2', startDate: '2027-01-01', endDate: '2027-01-31', sections: ALL, cover: true }));
  assert.ok(pv.samples.length >= 10);
  console.log(`ok  preview samples: ${pv.samples.map((s) => s.key).join(', ')}`);

  // invalid input must be an InputError (safe to show to the user), never a crash
  const bad = [
    {}, { device: 'nope' },
    { device: 'boox-air', startDate: '2027-05-01', endDate: '2027-04-01', sections: { day: 1 } },
    { device: 'boox-air', startDate: '2027-01-01', endDate: '2031-12-31', sections: { day: 1 } },
    { device: 'boox-air', startDate: '2027-01-01', endDate: '2027-12-31', sections: {} },
  ];
  for (const b of bad) {
    let err = null;
    try { await generatePlanner(normalize(b)); } catch (e) { err = e; }
    assert.ok(err instanceof InputError, `expected InputError for ${JSON.stringify(b).slice(0, 80)}, got ${err && err.name}`);
  }
  console.log(`ok  ${bad.length} invalid inputs rejected with InputError`);
  console.log('all smoke tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
