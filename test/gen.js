// Developer tool: writes one sample planner to test-out/.  node test/gen.js [style] [device] [lang] [country] [weekStart] [timeFormat]
const fs = require('fs');
const { normalize } = require('../src/options');
const { generatePlanner } = require('../src/planner');
(async () => {
  const [style='simple', device='boox-air', lang='en', country='US', ws='monday', tf='12'] = process.argv.slice(2);
  const o = normalize({ year: 2027, device, style, lang, country, weekStart: ws, timeFormat: tf,
    habits: 'Water\nExercise\nRead\nSleep 8h\nMeditate', meetingPages: 12, todoPages: 3, notesPages: 3,
    sections: { year:1, month:1, week:1, day:1, todo:1, habits:1, meetings:1, notes:1 } });
  const t = Date.now();
  const pdf = await generatePlanner(o);
  const f = `test-out/${style}_${device}_${lang}.pdf`;
  fs.writeFileSync(f, pdf);
  console.log(f, (pdf.length/1024|0)+' KB', Date.now()-t+' ms');
})().catch(e => { console.error(e); process.exit(1); });
