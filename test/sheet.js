// Developer tool: renders one sample page of every page type to PNGs in test-out/ (needs pdftoppm).  node test/sheet.js <name> '<json settings>'
const fs = require('fs'); const { execFileSync } = require('child_process');
const { normalize } = require('../src/options'); const { generatePreview } = require('../src/planner');
const [name, json] = process.argv.slice(2);
const all = { year:1, quarter:1, month:1, week:1, day:1, todo:1, habits:1, meetings:1, notes:1, goals:1, budget:1 };
const o = normalize({ device: 'boox-air', style: 'modern', lang: 'en', country: 'US', habits: 'Water\nRead\nGym', sections: all, cover: true, coverTitle: 'Test', ...JSON.parse(json) });
generatePreview(o).then((r) => {
  fs.writeFileSync(`test-out/${name}.pdf`, r.bytes);
  const dpi = o.orientation === 'landscape' ? 40 : 34;
  r.samples.forEach((s) => execFileSync('pdftoppm', ['-f', String(s.page + 1), '-l', String(s.page + 1), '-r', String(dpi), '-png', `test-out/${name}.pdf`, `test-out/${name}_${s.key}`], { stdio: 'ignore' }));
  console.log(r.samples.map((s) => s.key).join(','));
});
