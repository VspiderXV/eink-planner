// Developer tool: renders habit / brain-dump sample pages with long habit names to test-out/ to check text wrapping.
const fs = require('fs'); const { execFileSync } = require('child_process');
const { normalize } = require('../src/options'); const { generatePreview } = require('../src/planner');
const habits = 'Drink two liters of water every day\nExercise for at least thirty minutes\nRead a chapter of a non-fiction book\nSleep eight hours\nMeditate\nWrite a gratitude journal entry';
const run = async (name, extra) => {
  const o = normalize({ device: 'boox-air', style: 'modern', country: 'US', startDate: '2027-01-01', endDate: '2027-03-31', habits, cover: true, coverButton: false, coverTitle: 'T',
    sections: { day: 1, habits: 1, braindump: 1, month: 1 }, ...extra });
  const r = await generatePreview(o);
  fs.writeFileSync(`test-out/${name}.pdf`, r.bytes);
  for (const s of r.samples) execFileSync('pdftoppm', ['-f', String(s.page + 1), '-l', String(s.page + 1), '-r', String(45), '-png', `test-out/${name}.pdf`, `test-out/${name}_${s.key}`], { stdio: 'ignore' });
  console.log(name, r.samples.map((s) => s.key).join(','));
};
(async () => { await run('hp', {}); await run('hl', { orientation: 'landscape', style: 'elegant' }); })();
