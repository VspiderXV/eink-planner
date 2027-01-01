'use strict';
/**
 * Validation of user settings. Everything that arrives from the browser goes through normalize() before the
 * planner engine sees it, so the engine can trust its input.
 */
const { DEVICES, TOOLBARS } = require('./devices');
const { COUNTRIES } = require('./holidays');
const { InputError } = require('./errors');
const { LAYOUT, ZONES, TAB_KEYS } = require('./layout');

/** Visual styles the planner engine knows (see THEMES in planner.js). */
const STYLES = ['simple', 'elegant', 'modern'];
/** Paper types for note pages. */
const PAPERS = ['lined', 'dotted', 'grid', 'blank'];
/**
 * Page types the user can switch on or off; must match the `sec_*` chips in public/index.html and SECTIONS in public/app.js.
 */
const SECTION_KEYS = ['year', 'quarter', 'month', 'week', 'day', 'todo', 'habits', 'meetings', 'notes', 'goals', 'budget', 'braindump', 'food', 'contents'];
/**
 * Longest allowed date range (about 3 years); keeps generation time and file size reasonable.
 */
const MAX_DAYS = 1100;

/**
 * Parses an integer and clamps it to [min, max]; returns `def` when the value is not a number.
 */
const int = (v, def, min, max) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
/** Returns `v` when it is one of the allowed values, otherwise the default. */
const pick = (v, list, def) => (list.includes(v) ? v : def);
/**
 * Turns a textarea string (or array) into at most `max` trimmed, non-empty entries of `len` characters each.
 */
const lines = (v, max, len) => (Array.isArray(v) ? v : String(v || '').split(/\r?\n/))
  .map((h) => String(h).trim().slice(0, len)).filter(Boolean).slice(0, max);

/**
 * Strict 'YYYY-MM-DD' to UTC Date; returns null when malformed or not a real calendar day (e.g. 2027-02-30).
 */
function parseISO(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return d;
}
/** UTC Date to 'YYYY-MM-DD'. */
const iso = (d) => d.toISOString().slice(0, 10);

/** Pixel density assumed for a custom screen when none is given (typical for 10.3" e-ink). */
const DEFAULT_PPI = 227;

/**
 * Builds the device row of a user-defined screen. `w`/`h` are points in portrait, like the rows in devices.js;
 * `landscape` says whether the entered page is wider than tall.
 */
function customDevice(raw) {
  const pw = parseInt(raw.pixelWidth, 10), ph = parseInt(raw.pixelHeight, 10);
  if (!(pw > 0 && ph > 0)) throw new InputError('Enter the width and height of the custom screen in pixels.');
  const ppi = int(raw.ppi, DEFAULT_PPI, 100, 600);
  const short = Math.min(pw, ph) * 72 / ppi, long = Math.max(pw, ph) * 72 / ppi;
  if (short < 250 || long > 1500) {
    throw new InputError(`At ${ppi} PPI each side must be between ${Math.ceil(250 * ppi / 72)} and ${Math.floor(1500 * ppi / 72)} pixels.`);
  }
  if (long / short > 2.5) throw new InputError('The custom page is too narrow: the long side can be at most 2.5 times the short side.');
  return { id: 'custom', brand: 'Custom', token: `Custom_${pw}x${ph}`, w: short, h: long, ppi, landscape: pw > ph };
}

/**
 * Blank strips (in points) to keep free for a device's toolbar. Nothing unless `toolbarOn`. A preset is one strip
 * on the `toolbarSide` edge; 'custom' takes a size in screen pixels for each edge. Without a choice the device's
 * own preset applies. At least 60% of the page must stay usable each way.
 */
function marginsOf(raw, device, landscape) {
  const px = (v) => int(v, 0, 0, 5000);
  const pt = (v) => (px(v) * 72) / device.ppi;
  let m = { top: 0, left: 0, bottom: 0, right: 0 };
  if (raw.toolbarOn !== true) return m;
  const preset = raw.toolbarPreset === 'custom' ? null
    : TOOLBARS.find((t) => t.id === raw.toolbarPreset) || TOOLBARS.find((t) => t.devices.includes(device.id));
  if (preset) m[pick(raw.toolbarSide, ['top', 'bottom', 'left', 'right'], 'left')] = pt(preset.px);
  else m = { top: pt(raw.marginTop), left: pt(raw.marginLeft), bottom: pt(raw.marginBottom), right: pt(raw.marginRight) };
  const w = landscape ? device.h : device.w, h = landscape ? device.w : device.h;
  if (m.left + m.right > w * 0.4 || m.top + m.bottom > h * 0.4) {
    const max = (side) => Math.floor((side * 0.4 * device.ppi) / 72);
    throw new InputError(`The empty space is too large. On this screen, left + right can be at most ${max(w)} px and top + bottom ${max(h)} px.`);
  }
  return m;
}

/**
 * Up to 10 meeting types, one per line as "weekday<TAB>name" (the weekday only matters for weekly meetings). There
 * is always at least one; without the list, the single `meetingName` / `meetingDay` of older links is used.
 */
function meetingTypes(raw) {
  const list = String(raw.meetingTypes || '').split(/\r?\n/).filter(Boolean).slice(0, 10).map((line) => {
    const tab = line.indexOf('\t');
    return { day: int(line.slice(0, Math.max(0, tab)), 1, 0, 6), name: line.slice(tab + 1).trim().slice(0, 40) };
  });
  return list.length ? list : [{ day: int(raw.meetingDay, 1, 0, 6), name: String(raw.meetingName || '').trim().slice(0, 40) }];
}

/**
 * The planner's own page margins, given in screen pixels, as points. null = automatic (also for an empty field).
 * Opposite margins together may take at most 30% of the page.
 */
function pageMarginsOf(raw, device, landscape) {
  const pt = (v) => (Number.isFinite(parseInt(v, 10)) ? (int(v, 0, 0, 5000) * 72) / device.ppi : null);
  const m = { top: pt(raw.pageMarginTop), left: pt(raw.pageMarginLeft), bottom: pt(raw.pageMarginBottom), right: pt(raw.pageMarginRight) };
  const w = landscape ? device.h : device.w, h = landscape ? device.w : device.h;
  if (m.left + m.right > w * 0.3 || m.top + m.bottom > h * 0.3) {
    const max = (side) => Math.floor((side * 0.3 * device.ppi) / 72);
    throw new InputError(`The page margins are too large. On this screen, left + right can be at most ${max(w)} px and top + bottom ${max(h)} px.`);
  }
  return m;
}

/** Side-tab groups to leave out. Only groups whose pages are selected count. */
function hiddenTabs(raw, sections) {
  const pages = (k) => (k === 'months' ? ['month', 'week', 'day'] : [k]);
  const listed = String(raw.tabHidden || '').split(',');
  return TAB_KEYS.filter((k) => listed.includes(k) && pages(k).some((s) => sections[s]));
}

/**
 * Reads the `lay_<page>_<section>_(on|size|name|pos)` fields and `lay_<page>_order`. A page is `custom` when a section
 * was added, removed, resized or moved; a page can never end up with no section at all.
 */
function layoutOf(raw) {
  const out = {};
  for (const [page, defs] of Object.entries(LAYOUT)) {
    const sections = {};
    let custom = false;
    for (const d of defs) {
      const f = `lay_${page}_${d.key}_`;
      const on = typeof raw[f + 'on'] === 'boolean' ? raw[f + 'on'] : !d.off;
      const size = int(raw[f + 'size'], d.size, d.min, 100);
      const pos = pick(raw[f + 'pos'], ZONES, d.pos);
      if (on === !!d.off || size !== d.size || pos !== d.pos) custom = true;
      sections[d.key] = { on, size, pos, auto: d.auto, name: String(raw[f + 'name'] || '').trim().slice(0, 30) };
    }
    if (defs.every((d) => !sections[d.key].on)) defs.forEach((d) => { sections[d.key].on = !d.off; });
    const keys = defs.map((d) => d.key);
    const order = ordered(raw[`lay_${page}_order`], keys);
    if (order.join() !== keys.join()) custom = true;
    out[page] = { custom, sections, order };
  }
  return out;
}

/** The known keys listed in a comma-separated string, in that order, followed by the ones it leaves out. */
function ordered(v, keys) {
  const listed = String(v || '').split(',').filter((k) => keys.includes(k));
  return [...new Set([...listed, ...keys])];
}

/**
 * Makes user text usable as a file name on every system: no path or reserved characters, no leading dots, no
 * Windows device names, at most 100 characters. The '.pdf' extension is removed (fileName() adds it).
 */
function cleanFileName(v) {
  const s = String(v || '')
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]|\p{Cs}/gu, '')
    .trim().replace(/\.pdf$/i, '').replace(/^[. ]+/, '');
  const short = Array.from(s).slice(0, 100).join('').replace(/[. ]+$/, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(short) ? '_' + short : short;
}

/**
 * Download name: the user's own name when given, otherwise `Planner_YEAR_DEVICE.pdf` for a whole calendar year
 * (e.g. Planner_2027_Boox_NoteAir.pdf) or `Planner_START_END_DEVICE.pdf`.
 */
function fileName(o) {
  if (o.fileName) return `${o.fileName}.pdf`;
  const a = o.startDate, b = o.endDate;
  const whole = a.slice(5) === '01-01' && b.slice(5) === '12-31' && a.slice(0, 4) === b.slice(0, 4);
  return whole ? `Planner_${a.slice(0, 4)}_${o.device.token}.pdf` : `Planner_${a}_${b}_${o.device.token}.pdf`;
}

/**
 * The single trust boundary of the app: validates and normalises the untrusted JSON sent by the browser.
 * Every value is checked, clamped or replaced by a default; unknown fields are ignored. Throws InputError
 * (safe to show to the user) for problems such as a missing device, bad dates or a range that is too long.
 */
function normalize(raw = {}) {
  const device = raw.device === 'custom' ? customDevice(raw) : DEVICES.find((d) => d.id === raw.device);
  if (!device)throw new InputError('Please select a device.');

  let start = parseISO(raw.startDate), end = parseISO(raw.endDate);
  if (!start || !end) {
    const year = parseInt(raw.year, 10);
    if (!Number.isFinite(year) || year < 1970 || year > 2200) throw new InputError('Please choose a valid start and end date.');
    start = new Date(Date.UTC(year, 0, 1));
    end = new Date(Date.UTC(year, 11, 31));
  }
  if (start.getUTCFullYear() < 1970 || end.getUTCFullYear() > 2200) throw new InputError('Dates must be between 1970 and 2200.');
  if (end < start) throw new InputError('The end date must be on or after the start date.');
  const days = Math.round((end - start) / 86400000) + 1;
  if (days > MAX_DAYS) throw new InputError(`The date range is too long (${days} days). The maximum is ${MAX_DAYS} days (about 3 years).`);

  const sections = {};
  SECTION_KEYS.forEach((k) => { sections[k] = !!(raw.sections && raw.sections[k]); });
  if (!SECTION_KEYS.some((k) => k !== 'contents' && sections[k])) throw new InputError('Select at least one section.');

  let startHour = int(raw.startHour, 6, 0, 23);
  let endHour = int(raw.endHour, 21, 0, 23);
  if (endHour <= startHour) { startHour = 6; endHour = 21; }

  // a section left out of the side tabs must stay reachable: the contents page and its tab become mandatory
  let tabHidden = hiddenTabs(raw, sections);
  if (tabHidden.some((k) => k !== 'contents')) {
    sections.contents = true;
    tabHidden = tabHidden.filter((k) => k !== 'contents');
  }
  const landscape = device.id === 'custom' ? device.landscape : raw.orientation === 'landscape';
  const spacing = int(raw.paperSpacing, 0, 0, 600);

  return {
    device, sections, tabHidden,
    margins: marginsOf(raw, device, landscape),
    pageMargins: pageMarginsOf(raw, device, landscape),
    // 0 keeps the automatic spacing; very fine grids are limited to 5 points
    paperSpacing: spacing ? Math.max(5, (spacing * 72) / device.ppi) : 0,
    startDate: iso(start), endDate: iso(end), days,
    // a custom screen is used exactly as entered, so its shape decides the orientation
    orientation: landscape ? 'landscape' : 'portrait',
    weekends: raw.highlightWeekends !== false,
    layout: layoutOf(raw),
    tabOrder: ordered(raw.tabOrder, TAB_KEYS),
    marker: raw.marker === 'square' ? 'square' : 'circle',
    fileName: cleanFileName(raw.fileName),
    weekStart: raw.weekStart === 'sunday' ? 0 : 1,
    timeFormat: pick(raw.timeFormat, ['12', '24', 'none'], '12'),
    slot: raw.slot === '30' || raw.slot === 30 ? 30 : 60,
    country: pick(raw.country, COUNTRIES.map((c) => c.id), 'none'),
    lang: raw.lang === 'es' ? 'es' : 'en',
    style: pick(raw.style, STYLES, 'simple'),
    startHour, endHour,
    habits: lines(raw.habits, 10, 40),
    todoNames: lines(raw.todoNames, 10, 40),
    todoPages: int(raw.todoPages, 10, 1, 100),
    meetingPages: int(raw.meetingPages, 30, 1, 200),
    meetingMode: raw.meetingMode === 'weekly' ? 'weekly' : 'numbered',
    meetings: meetingTypes(raw),
    notesPages: int(raw.notesPages, 20, 1, 200),
    braindumpPages: int(raw.braindumpPages, 3, 1, 50),
    goalsPages: int(raw.goalsPages, 1, 1, 20),
    goalsPerPage: int(raw.goalsPerPage, 5, 1, 10),
    notesPaper: pick(raw.notesPaper, PAPERS, 'lined'),
    tabSide: raw.tabSide === 'left' ? 'left' : 'right',
    cover: !!raw.cover,
    coverButton: raw.coverButton !== false,
    coverTitle: String(raw.coverTitle || '').trim().slice(0, 40),
    coverSubtitle: String(raw.coverSubtitle || '').trim().slice(0, 60),
  };
}

module.exports = { normalize, fileName, STYLES, PAPERS };
