// Developer tool: writes planners for several date ranges / orientations to test-out/ (quarter, custom range, multi-year, landscape).
const fs = require('fs');
const { normalize } = require('../src/options');
const { generatePlanner } = require('../src/planner');
const all = { year:1, quarter:1, month:1, week:1, day:1, todo:1, habits:1, meetings:1, notes:1, goals:1, budget:1 };
const base = { device: 'boox-air', style: 'modern', lang: 'en', country: 'CA', habits: 'Water\nRead', notesPages: 2, todoPages: 2, sections: all, cover: true, coverTitle: 'Test', slot: '30' };
const cases = [
  ['q2', { startDate: '2027-04-01', endDate: '2027-06-30' }],
  ['custom', { startDate: '2027-03-15', endDate: '2027-05-10', style: 'elegant', lang: 'es', country: 'ES' }],
  ['multi', { startDate: '2027-01-01', endDate: '2028-12-31', style: 'simple', sections: { year:1, month:1, week:1 } }],
  ['land', { startDate: '2027-01-01', endDate: '2027-03-31', orientation: 'landscape', style: 'modern', meetingMode: 'weekly', meetingName: 'Team sync', meetingDay: 2, todoNames: 'Work\nHome' }],
  ['landsn', { startDate: '2027-02-01', endDate: '2027-02-28', orientation: 'landscape', style: 'simple', weekStart: 'sunday', timeFormat: 'none', device: 'supernote-a5x' }],
];
(async () => {
  for (const [name, extra] of cases) {
    const o = normalize({ ...base, ...extra });
    const t = Date.now();
    const pdf = await generatePlanner(o);
    fs.writeFileSync(`test-out/r_${name}.pdf`, pdf);
    console.log(name, o.startDate, o.endDate, (pdf.length / 1024 | 0) + ' KB', Date.now() - t + ' ms');
  }
})().catch((e) => { console.error(e); process.exit(1); });
