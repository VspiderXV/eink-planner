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

  // custom screens, removed / resized / renamed sections and custom file names
  const base = { device: 'boox-air', startDate: '2027-01-01', endDate: '2027-01-31', country: 'US', habits: 'Water\nRead', sections: ALL };
  const layouts = require('../src/layout').LAYOUT;
  let variants = 0;
  for (const [page, defs] of Object.entries(layouts)) {
    // every non-empty combination of sections, at small and large sizes, on the smallest screen both ways round
    for (let mask = 1; mask < 2 ** defs.length; mask++) {
      for (const orientation of ['portrait', 'landscape']) {
        for (const big of [0, 1]) {
          const extra = {};
          defs.forEach((d, i) => { extra[`lay_${page}_${d.key}_on`] = !!(mask & (1 << i)); extra[`lay_${page}_${d.key}_size`] = i === big ? 80 : d.min; extra[`lay_${page}_${d.key}_name`] = 'A very long custom section name'; });
          const r = await generatePreview(normalize({ ...base, device: 'boox-page', orientation, style: 'modern', ...extra }));
          assert.strictEqual((await inspect(r.bytes)).bad, 0);
          variants++;
        }
      }
    }
  }
  console.log(`ok  ${variants} section layouts`);

  // sections moved into every zone, reordered, with square markers, contents page and custom side-tab order
  for (const zone of require('../src/layout').ZONES) {
    for (const orientation of ['portrait', 'landscape']) {
      const extra = { orientation, marker: 'square', tabOrder: 'notes,months,contents', sections: { ...ALL, contents: 1 } };
      for (const [page, defs] of Object.entries(layouts)) {
        extra[`lay_${page}_order`] = defs.map((d) => d.key).reverse().join(',');
        defs.forEach((d, i) => { extra[`lay_${page}_${d.key}_on`] = true; extra[`lay_${page}_${d.key}_pos`] = i ? zone : 'left'; });
      }
      const r = await generatePreview(normalize({ ...base, device: 'boox-page', ...extra }));
      assert.strictEqual((await inspect(r.bytes)).bad, 0);
    }
  }
  const full = await inspect(await generatePlanner(normalize({ ...base, startDate: '2027-01-01', endDate: '2028-12-31', meetingMode: 'weekly', meetingDay: 2, sections: { ...ALL, contents: 1 }, cover: true })));
  assert.strictEqual(full.bad, 0);
  assert.throws(() => normalize({ ...base, sections: { contents: 1 } }), InputError);
  // numbered sections: overview pages (several when needed), none for a single page
  const lists = await generatePreview(normalize({ ...base, notesPages: 200, todoNames: 'Work\nHome', goalsPages: 1, sections: ALL }));
  const keys = lists.samples.map((x) => x.key);
  assert.ok(['notesov', 'todoov', 'dumpov', 'meetov'].every((k) => keys.includes(k)) && !keys.includes('goalsov'), keys.join());
  const many = await inspect(await generatePlanner(normalize({ ...base, notesPages: 200, todoPages: 100, meetingPages: 200, goalsPages: 20, braindumpPages: 50, sections: ALL })));
  assert.strictEqual(many.bad, 0);
  // toolbar space keeps the page size and shifts the content; removed side tabs force the contents page
  const spaced = normalize({ ...base, toolbarOn: true, toolbarPreset: 'custom', marginTop: 100, marginLeft: 80, paperSpacing: 60, notesPaper: 'grid', tabHidden: 'contents,notes,months', sections: ALL });
  assert.ok(spaced.sections.contents && spaced.tabHidden.join() === 'months,notes', spaced.tabHidden.join());
  const spacedPdf = await generatePlanner(spaced);
  assert.strictEqual((await inspect(spacedPdf)).bad, 0);
  const box = (await PDFDocument.load(spacedPdf)).getPage(0).getMediaBox();
  assert.ok(box.width === 445 && box.height === 593 && Math.abs(box.x + (80 * 72) / 227) < 0.01 && box.y === 0, JSON.stringify(box));
  assert.throws(() => normalize({ ...base, toolbarOn: true, toolbarPreset: 'custom', marginLeft: 900 }), InputError);
  // toolbar space is off by default; presets follow the device and sit on the chosen edge
  const margins = (extra) => normalize({ ...base, device: 'supernote-manta', marginTop: 50, ...extra }).margins;
  assert.deepStrictEqual(margins({}), { top: 0, left: 0, bottom: 0, right: 0 });
  assert.deepStrictEqual(margins({ toolbarOn: true }), { top: 0, left: (118 * 72) / 300, bottom: 0, right: 0 });
  assert.strictEqual(margins({ toolbarOn: true, toolbarPreset: 'remarkable-2', toolbarSide: 'bottom' }).bottom, (120 * 72) / 300);
  assert.strictEqual(normalize({ ...base, toolbarOn: true, marginTop: 50 }).margins.top, (50 * 72) / 227);
  assert.ok(!normalize({ ...base, tabHidden: 'food', sections: { day: 1 } }).sections.contents);
  // page margins: automatic unless set; toolbar space is taken off the margin on its side
  const { Planner } = require('../src/planner');
  const built = async (extra) => {
    const p = new Planner(normalize({ ...base, device: 'supernote-manta', ...extra }));
    await p.init();
    return p;
  };
  const plain = await built({});
  const barTop = await built({ toolbarOn: true, toolbarSide: 'top' });
  assert.ok(plain.mt > 20 && barTop.mt < 5 && barTop.mb === plain.mb && barTop.xL === plain.xL, 'toolbar reduces that margin only');
  const own = await built({ pageMarginTop: 300, pageMarginLeft: 0, toolbarOn: true, toolbarSide: 'top' });
  assert.ok(Math.abs(own.mt - (182 * 72) / 300) < 0.01 && own.xL === 0, 'own margins, reduced by the toolbar');
  assert.throws(() => normalize({ ...base, pageMarginLeft: 900 }), InputError);
  console.log('ok  toolbar space, paper spacing and removed side tabs');
  // several meeting types: each gets its own pages, and the page count estimate is exact
  const types = '1\tSales\n3\t\n5\tOps';
  for (const meetingMode of ['numbered', 'weekly']) {
    const mo = normalize({ ...base, meetingMode, meetingTypes: types, meetingPages: 30, sections: { day: 1, meetings: 1, contents: 1 } });
    assert.deepStrictEqual(mo.meetings.map((x) => x.name), ['Sales', '', 'Ops']);
    const prev = await generatePreview(mo);
    const out = await inspect(await generatePlanner(mo));
    assert.strictEqual(out.bad, 0);
    assert.strictEqual(prev.estimate.pages, out.pages);
    assert.ok(prev.samples.some((x) => x.key === 'meetmenu'));
  }
  assert.strictEqual(normalize({ ...base, meetingTypes: Array(20).fill('1\tx').join('\n') }).meetings.length, 10);
  console.log('ok  meeting types and estimate');
  console.log(`ok  zones, order, contents and overviews (${full.pages} pages, ${full.links} links)`);

  const custom = normalize({ ...base, device: 'custom', pixelWidth: 1872, pixelHeight: 1404, ppi: 227, orientation: 'portrait' });
  const doc = await PDFDocument.load((await generatePreview(custom)).bytes);
  const { width, height } = doc.getPage(0).getSize();
  assert.ok(width > height && Math.abs(width - 1872 * 72 / 227) < 0.01, 'custom page size');
  assert.strictEqual(fileName(custom), 'Planner_2027-01-01_2027-01-31_Custom_1872x1404.pdf');
  assert.strictEqual(fileName(normalize({ ...base, fileName: ' ../My: plan?.PDF ' })), 'My plan.pdf');
  assert.strictEqual(fileName(normalize({ ...base, fileName: 'con' })), '_con.pdf');
  assert.throws(() => normalize({ ...base, device: 'custom', pixelWidth: 100, pixelHeight: 100 }), InputError);
  console.log('ok  custom screen and file names');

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
