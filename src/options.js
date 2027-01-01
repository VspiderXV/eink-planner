'use strict';
/**
 * Validation of user settings. Everything that arrives from the browser goes through normalize() before the
 * planner engine sees it, so the engine can trust its input.
 */
const { DEVICES } = require('./devices');
const { COUNTRIES } = require('./holidays');
const { InputError } = require('./errors');

/** Visual styles the planner engine knows (see THEMES in planner.js). */
const STYLES = ['simple', 'elegant', 'modern'];
/** Paper types for note pages. */
const PAPERS = ['lined', 'dotted', 'grid', 'blank'];
/**
 * Page types the user can switch on or off; must match the `sec_*` chips in public/index.html and SECTIONS in public/app.js.
 */
const SECTION_KEYS = ['year', 'quarter', 'month', 'week', 'day', 'todo', 'habits', 'meetings', 'notes', 'goals', 'budget', 'braindump', 'food'];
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

/**
 * Download name: `Planner_YEAR_DEVICE.pdf` for a whole calendar year (e.g. Planner_2027_Boox_NoteAir.pdf),
 * otherwise `Planner_START_END_DEVICE.pdf`. Built only from validated dates and a fixed device token, so user
 * text can never end up in the file name.
 */
function fileName(o) {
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
  const device = DEVICES.find((d) => d.id === raw.device);
  if (!device) throw new InputError('Please select a device.');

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
  if (!SECTION_KEYS.some((k) => sections[k])) throw new InputError('Select at least one section.');

  let startHour = int(raw.startHour, 6, 0, 23);
  let endHour = int(raw.endHour, 21, 0, 23);
  if (endHour <= startHour) { startHour = 6; endHour = 21; }

  return {
    device, sections,
    startDate: iso(start), endDate: iso(end), days,
    orientation: raw.orientation === 'landscape' ? 'landscape' : 'portrait',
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
    meetingName: String(raw.meetingName || '').trim().slice(0, 40),
    meetingDay: int(raw.meetingDay, 1, 0, 6),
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
