/**
 * Browser-side logic of the page (no framework, no external requests).
 *
 * Data flow:  form controls -> getState() -> payload() -> POST /api/preview | /api/generate on THIS computer.
 * Settings are saved only in the address bar (share link) and localStorage (last used + named profiles);
 * nothing is sent anywhere else.
 * Sections: dates, state, form helpers, list editors, profiles, device frame and scale, preview, generate, init.
 */
import * as pdfjsLib from '/vendor/pdfjs/pdf.min.mjs';
import { t, setLang, getLang, applyI18n, DAYS, MONTHS } from './i18n.js';
pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';

const form = document.getElementById('form');
const $ = (id) => document.getElementById(id);
/**
 * Page-type chips. Each is a checkbox named `sec_<name>`; must match SECTION_KEYS in src/options.js.
 */
const SECTIONS = ['contents', 'year', 'quarter', 'month', 'week', 'day', 'meetings', 'todo', 'habits', 'goals', 'budget', 'braindump', 'food', 'notes'];
/** Longest allowed range in days (mirrors the server limit). */
const MAX_DAYS = 1100;
/** Habits offered the first time the page opens. */
const DEFAULT_HABITS = 'Water\nExercise\nRead\nSleep 8h\nMeditate';
/** Maximum number of entries in the habit and to-do-list-name editors. */
const LIST_MAX = 10;
/** Device list from /api/options: id, brand, name, file-name token and page size in points. */
let devices = [];
/**
 * Optional device photos from /devices/frames.json (see README); empty means CSS frames are used.
 */
let frames = {};
/** Photo frame currently in use (null when the CSS frame is shown). */
let curFrame = null;
/** Size in points of the page currently shown in the preview. */
let pagePt = null;
let countries = [];
/** Page-section definitions from /api/options (see src/layout.js). */
let layout = {};
/** Section zones and side-tab groups from /api/options. */
let zones = [], tabKeys = [];
/** Toolbar size presets from /api/options (see src/devices.js). */
let toolbars = [];
/** Preview only: true scales the page by the device's physical size, false fills the preview area. */
let scaleByDevice = localStorage.getItem('planner-scale') !== 'fit';
/** Form state right after start-up; used by the Reset button. */
let defaults = {};

/* ------------------------------ dates -------------------------- */
/** Zero-pads a number to two digits. */
const pad = (n) => String(n).padStart(2, '0');
/** Builds 'YYYY-MM-DD' from a year, a 0-based month and a day. */
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;          // m is 0-based
/** Number of days in a month (m is 0-based). */
const dim = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
/** 'YYYY-MM-DD' to { y, m (0-based), d }, or null. */
function parse(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null;
}
const toMs = (p) => Date.UTC(p.y, p.m, p.d);
/** Writes the start and end date inputs. */
function setRange(y1, m1, d1, y2, m2, d2) {
  form.elements.startDate.value = iso(y1, m1, d1);
  form.elements.endDate.value = iso(y2, m2, d2);
}
/**
 * Fills the dates for a preset button: 'year', 'q0'..'q3' (quarters) or 'm0'..'m11' (months) of the Year field.
 */
function applyPreset(kind) {
  const y = +form.elements.year.value || new Date().getFullYear();
  form.elements.periodMode.value = kind === 'year' ? 'year' : 'custom';
  if (kind === 'year') setRange(y, 0, 1, y, 11, 31);
  else if (/^q\d$/.test(kind)) { const q = +kind[1]; setRange(y, q * 3, 1, y, q * 3 + 2, dim(y, q * 3 + 2)); }
  else if (/^m\d+$/.test(kind)) { const m = +kind.slice(1); setRange(y, m, 1, y, m, dim(y, m)); }
}
/**
 * When the Year field changes, moves both dates to that year while keeping their month and day.
 */
function shiftYear() {
  const ny = +form.elements.year.value;
  const a = parse(form.elements.startDate.value), b = parse(form.elements.endDate.value);
  if (!a || !b || !(ny >= 1970 && ny <= 2200)) return;
  const delta = ny - a.y;
  const sh = (p) => { const y = p.y + delta; return [y, p.m, Math.min(p.d, dim(y, p.m))]; };
  setRange(...sh(a), ...sh(b));
}
/** Number of days from start to end, inclusive; NaN when a date is missing. */
function rangeDays() {
  const a = parse(form.elements.startDate.value), b = parse(form.elements.endDate.value);
  if (!a || !b) return NaN;
  return Math.round((toMs(b) - toMs(a)) / 86400000) + 1;
}
/** Shows the length of the chosen range under the date inputs. */
function updatePeriodInfo() {
  const n = rangeDays();
  const el = $('periodInfo');
  if (!Number.isFinite(n) || n < 1) { el.textContent = '—'; return; }
  el.textContent = n === 1 ? t('day_one') : t('days', { n });
}

/** True when both dates cover exactly one calendar year. */
function wholeYear(a, b) { return !!a && !!b && a.slice(5) === '01-01' && b.slice(5) === '12-31' && a.slice(0, 4) === b.slice(0, 4); }

/** Hides the date inputs in full-year mode and highlights the active period button. */
function syncPeriod() {
  const year = form.elements.periodMode.value === 'year';
  $('dateRow').hidden = year;
  const y = +form.elements.year.value;
  const a = form.elements.startDate.value, b = form.elements.endDate.value;
  const q = [0, 1, 2, 3].find((i) => a === iso(y, i * 3, 1) && b === iso(y, i * 3 + 2, dim(y, i * 3 + 2)));
  const active = year ? 'year' : (q === undefined ? 'custom' : 'q' + q);
  document.querySelectorAll('#presets .pill').forEach((p) => p.classList.toggle('on', p.dataset.preset === active));
}

/* ------------------------ page sections ------------------------ */
/** Field name of one property ('on' | 'size' | 'name') of a page section. */
const layField = (page, key, prop) => `lay_${page}_${key}_${prop}`;

/** A pair of up / down buttons that calls `move(-1 | 1)`. */
function moveButtons(move) {
  const box = Object.assign(document.createElement('span'), { className: 'moves' });
  [[-1, '\u2191', 'move_up'], [1, '\u2193', 'move_down']].forEach(([delta, arrow, key]) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'iconbtn', textContent: arrow });
    b.dataset.i18nTitle = key;
    b.dataset.delta = delta;
    b.onclick = () => move(delta);
    box.appendChild(b);
  });
  return box;
}

/** The comma-separated order kept in the hidden field `field`, completed with any key of `keys` it leaves out. */
function orderOf(field, keys) {
  const listed = form.elements[field].value.split(',').filter((k) => keys.includes(k));
  return [...new Set([...listed, ...keys])];
}

/** Swaps `key` with its neighbour among the `visible` keys and saves the new order. */
function moveKey(field, keys, visible, key, delta) {
  const other = visible[visible.indexOf(key) + delta];
  if (!other) return;
  const order = orderOf(field, keys);
  const a = order.indexOf(key), b = order.indexOf(other);
  [order[a], order[b]] = [order[b], order[a]];
  form.elements[field].value = order.join(',');
  changed();
}

/** Puts the rows of `keys` in that order before `end`, moving nothing when they already are (keeps the focus). */
function arrangeRows(box, keys, end) {
  const rows = keys.map((k) => box.querySelector(`[data-key="${k}"]`));
  const now = [...box.querySelectorAll('[data-key]')];
  if (rows.some((r, i) => r !== now[i])) rows.forEach((r) => box.insertBefore(r, end));
}

/* ------------------------ side tab order ----------------------- */
/** Text key and page types of each side-tab group. */
const TAB_INFO = { months: ['tab_months', ['month', 'week', 'day']] };
const tabInfo = (k) => TAB_INFO[k] || [`c_${k}`, [k]];

function buildTabOrder() {
  const rows = $('tabOrderBox').querySelector('.rows');
  form.elements.tabOrder.value = form.elements.tabOrder.defaultValue = tabKeys.join(',');
  for (const k of tabKeys) {
    const row = Object.assign(document.createElement('div'), { className: 'order-row' });
    row.dataset.key = k;
    const label = document.createElement('label');
    const show = Object.assign(document.createElement('input'), { type: 'checkbox' });
    show.dataset.i18nTitle = 'show_tab';
    show.addEventListener('input', () => {
      const hidden = hiddenTabs();
      if (show.checked) hidden.delete(k); else hidden.add(k);
      form.elements.tabHidden.value = tabKeys.filter((x) => hidden.has(x)).join(',');
    });
    const text = document.createElement('span');
    text.dataset.i18n = tabInfo(k)[0];
    label.append(show, text);
    row.append(label, moveButtons((delta) => moveKey('tabOrder', tabKeys, visibleTabs(), k, delta)));
    rows.appendChild(row);
  }
  $('tabReset').onclick = () => { form.elements.tabOrder.value = tabKeys.join(','); form.elements.tabHidden.value = ''; changed(); };
}

/** Side-tab groups the user removed. */
const hiddenTabs = () => new Set(form.elements.tabHidden.value.split(',').filter(Boolean));

/** While a selected section is missing from the side tabs, the Contents page (and its tab) cannot be switched off. */
function syncContents() {
  const hidden = hiddenTabs();
  const required = visibleTabs().some((k) => k !== 'contents' && hidden.has(k));
  const chip = form.elements.sec_contents;
  if (required) chip.checked = true;
  chip.disabled = required;
  document.querySelectorAll('.js-contents-note').forEach((el) => { el.hidden = !required; });
}

/** Tab groups that the selected pages will produce, in the user's order. */
function visibleTabs() {
  return orderOf('tabOrder', tabKeys).filter((k) => tabInfo(k)[1].some((s) => form.elements['sec_' + s].checked));
}

function syncTabOrder() {
  const box = $('tabOrderBox');
  const rows = box.querySelector('.rows');
  const visible = visibleTabs();
  const hidden = hiddenTabs();
  const required = form.elements.sec_contents.disabled;
  arrangeRows(rows, orderOf('tabOrder', tabKeys), null);
  for (const row of rows.children) {
    const i = visible.indexOf(row.dataset.key);
    row.hidden = i < 0;
    const show = row.querySelector('input');
    const locked = required && row.dataset.key === 'contents';
    show.checked = locked || !hidden.has(row.dataset.key);
    show.disabled = locked;
    row.classList.toggle('off', !show.checked);
    row.querySelector('[data-delta="-1"]').disabled = i <= 0;
    row.querySelector('[data-delta="1"]').disabled = i === visible.length - 1;
  }
  box.querySelector('.peek').textContent = visible.filter((k) => !hidden.has(k) || (required && k === 'contents')).map((k) => t(tabInfo(k)[0])).join(' \u00b7 ');
}

/* ------------------------ section editors ---------------------- */
/** Text key of a section's title ('calendar' means something else on the day page). */
const sectionKey = (page, key) => (page === 'day' && key === 'calendar' ? 'sn_calendar_day' : 'sn_' + key);

/** Where a section sits horizontally: 'left', 'right' or 'full' (some defaults depend on the orientation). */
function sideOf(page, d) {
  const v = form.elements[layField(page, d.key, 'pos')].value;
  return v === 'auto' ? d.auto[isLandscape() ? 1 : 0] : v;
}

/**
 * The page order after moving section `key` one step up (-1) or down (+1), or null when it cannot move that way.
 * A left / right section passes the next one in its own column (or a full-width one); a full-width section passes
 * a whole two-column row. This way every press changes the page.
 */
function movedOrder(page, key, delta) {
  const order = orderOf(`lay_${page}_order`, layout[page].map((d) => d.key));
  const active = activeSections(page);
  const side = (k) => { const d = active.find((x) => x.key === k); return d && sideOf(page, d); };
  const shown = order.filter(side);
  const mine = side(key);
  if (!mine) return null;
  let i = shown.indexOf(key) + delta;
  if (mine !== 'full') while (shown[i] && side(shown[i]) !== mine && side(shown[i]) !== 'full') i += delta;
  else if (shown[i] && side(shown[i]) !== 'full') while (shown[i + delta] && side(shown[i + delta]) !== 'full') i += delta;
  if (!shown[i]) return null;
  const rest = order.filter((k) => k !== key);
  rest.splice(rest.indexOf(shown[i]) + (delta > 0 ? 1 : 0), 0, key);
  return rest;
}

/** Builds the section editors (one row per section) inside the [data-layout] containers. */
function buildLayout() {
  document.querySelectorAll('[data-layout]').forEach((box) => {
    const page = box.dataset.layout;
    const keys = layout[page].map((d) => d.key);
    const order = box.appendChild(Object.assign(document.createElement('input'), { type: 'hidden', name: `lay_${page}_order` }));
    order.value = order.defaultValue = keys.join(',');
    for (const d of layout[page]) {
      const row = document.createElement('div');
      row.className = 'lay-row';
      row.dataset.key = d.key;
      const add = (tag, props) => row.appendChild(Object.assign(document.createElement(tag), props));
      const on = add('input', { type: 'checkbox', name: layField(page, d.key, 'on'), checked: !d.off });
      on.defaultChecked = !d.off;
      on.dataset.i18nTitle = 'lay_include';
      add('b', {}).dataset.i18n = sectionKey(page, d.key);
      const name = d.names
        ? add('input', { type: 'text', name: layField(page, d.key, 'name'), maxLength: 30 })
        : add('span', {});
      if (d.names) name.dataset.i18nTitle = 'lay_name';
      add('span', {});
      row.appendChild(moveButtons((delta) => {
        const next = movedOrder(page, d.key, delta);
        if (next) { form.elements[`lay_${page}_order`].value = next.join(','); changed(); }
      }));
      // like the slider: the hidden field is the saved value, the list shows where the section ends up
      const pos = add('input', { type: 'hidden', name: layField(page, d.key, 'pos') });
      pos.value = pos.defaultValue = d.pos;
      const side = add('select', {});
      for (const z of zones) side.appendChild(new Option(z, z)).dataset.i18n = 'z_' + z;
      side.dataset.i18nTitle = 'lay_pos';
      // choosing the default placement again keeps the page's original layout
      side.addEventListener('input', () => { pos.value = d.auto && side.value === d.auto[isLandscape() ? 1 : 0] ? 'auto' : side.value; });
      // the stored weight is the named field; the slider shows it as a share of the sections that are on
      const size = add('input', { type: 'hidden', name: layField(page, d.key, 'size') });
      size.value = d.size; size.defaultValue = d.size;
      const slider = add('input', { type: 'range', min: d.min, max: 100 });
      slider.dataset.i18nTitle = 'lay_size';
      slider.addEventListener('input', () => resizeSection(page, d.key, +slider.value));
      add('output', {});
      if (d.needs) add('small', { className: 'need' }).dataset.i18n = 'lay_need_' + d.needs;
      box.appendChild(row);
    }
    const reset = Object.assign(document.createElement('button'), { type: 'button', className: 'pill lay-reset' });
    reset.dataset.i18n = 'lay_reset';
    reset.onclick = () => {
      for (const d of layout[page]) {
        setField(layField(page, d.key, 'on'), !d.off);
        setField(layField(page, d.key, 'pos'), d.pos);
        setField(layField(page, d.key, 'size'), d.size);
        if (d.names) setField(layField(page, d.key, 'name'), '');
      }
      setField(`lay_${page}_order`, keys.join(','));
      changed();
    };
    box.appendChild(reset);
  });
}

/** Sections of `page` that will actually appear on it. */
function activeSections(page) {
  return layout[page].filter((d) => form.elements[layField(page, d.key, 'on')].checked && (!d.needs || form.elements['sec_' + d.needs].checked));
}

/** Gives section `key` the share `pct` and splits the rest between the others, respecting their minimums. */
function resizeSection(page, key, pct) {
  const active = activeSections(page);
  const me = active.find((d) => d.key === key);
  const others = active.filter((d) => d !== me);
  if (!me || !others.length) return;
  const weight = (d) => +form.elements[layField(page, d.key, 'size')].value;
  const minSum = others.reduce((a, d) => a + d.min, 0);
  const mine = Math.min(100 - minSum, Math.max(me.min, pct));
  const spare = 100 - mine - minSum;
  const over = others.map((d) => Math.max(0, weight(d) - d.min));
  const overSum = over.reduce((a, b) => a + b, 0);
  others.forEach((d, i) => { setField(layField(page, d.key, 'size'), Math.round(d.min + spare * (overSum ? over[i] / overSum : 1 / others.length))); });
  setField(layField(page, key, 'size'), mine);
}

/** Refreshes the rows: shares, disabled states (the last section cannot be removed), placeholders and summaries. */
function syncLayout() {
  const lang = form.elements.lang.value;
  document.querySelectorAll('[data-layout]').forEach((box) => {
    const page = box.dataset.layout;
    const active = activeSections(page);
    const sum = active.reduce((a, d) => a + +form.elements[layField(page, d.key, 'size')].value, 0);
    const peek = [];
    const keys = layout[page].map((d) => d.key);
    const order = orderOf(`lay_${page}_order`, keys);
    arrangeRows(box, order, box.querySelector('.lay-reset'));
    for (const d of order.map((k) => layout[page].find((x) => x.key === k))) {
      const row = box.querySelector(`[data-key="${d.key}"]`);
      const on = form.elements[layField(page, d.key, 'on')];
      const available = !d.needs || form.elements['sec_' + d.needs].checked;
      const shown = active.includes(d);
      const share = shown ? Math.round((+form.elements[layField(page, d.key, 'size')].value / sum) * 100) : 0;
      const slider = row.querySelector('input[type=range]');
      row.classList.toggle('off', !shown);
      on.disabled = !available || (shown && active.length === 1);
      slider.disabled = !shown || active.length === 1;
      slider.value = share;
      const pos = form.elements[layField(page, d.key, 'pos')];
      if (pos.value !== d.pos && !zones.includes(pos.value)) pos.value = d.pos; // saved by an earlier version
      const side = row.querySelector('select');
      side.value = sideOf(page, d);
      side.disabled = !shown;
      row.querySelector('[data-delta="-1"]').disabled = !movedOrder(page, d.key, -1);
      row.querySelector('[data-delta="1"]').disabled = !movedOrder(page, d.key, 1);
      row.querySelector('output').textContent = share + '%';
      const need = row.querySelector('.need');
      if (need) need.hidden = available;
      let label = t(sectionKey(page, d.key));
      if (d.names) {
        const name = form.elements[layField(page, d.key, 'name')];
        name.placeholder = d.names[lang];
        label = name.value.trim() || label;
      }
      if (shown) peek.push(`${label} ${share}%`);
    }
    box.querySelector('.peek').textContent = peek.join(' \u00b7 ');
  });
}

/* ---------------------------- state ---------------------------- */
/**
 * Reads every named form control into a plain object. This object is what gets saved, shared and sent to the server.
 */
function getState() {
  const st = {};
  for (const el of form.elements) {
    if (!el.name || el.name === 'uiLang') continue;
    if (el.type === 'radio') { if (el.checked) st[el.name] = el.value; }
    else if (el.type === 'checkbox') st[el.name] = el.checked;
    else st[el.name] = el.value;
  }
  return st;
}

/** Writes one value into a form control (radio group, checkbox or input). */
function setField(name, v) {
  const els = form.elements[name];
  if (!els) return;
  if (els instanceof RadioNodeList) { for (const r of els) if (r.type === 'radio') r.checked = r.value === String(v); }
  else if (els.type === 'checkbox') els.checked = !!v;
  else els.value = v;
}

/** Restores a saved or shared state object into the form. */
function setState(st) {
  if (st.brand) setField('brand', st.brand);
  fillModels();
  for (const [k, v] of Object.entries(st)) if (k !== 'brand') setField(k, v);
  renderLists();
  syncDisabled();
}

/** The state plus a `sections` object: the shape the server expects. */
function payload() {
  const st = getState();
  const sections = {};
  SECTIONS.forEach((s) => { sections[s] = !!st['sec_' + s]; });
  return { ...st, sections };
}

/** URL-safe Base64 of JSON, used to put the settings into the share link. */
const b64 = {
  enc: (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))),
};

/**
 * Saves the settings in the URL hash (the share link) and in localStorage. Both stay on this device: the hash is
 * never sent to a server. Dates are not kept in localStorage so the next visit starts on the upcoming year.
 */
function persist() {
  const st = getState();
  // untouched layout settings are left out so links stay short; loading fills them back in from the defaults
  const changedOnly = Object.fromEntries(Object.entries(st).filter(([k, v]) => !(/^(lay_|tabOrder$)/.test(k) && v === defaults[k])));
  history.replaceState(null, '', '#c=' + b64.enc(changedOnly));
  const { year, startDate, endDate, periodMode, ...rest } = changedOnly; // dates are recomputed on the next visit unless a link is used
  localStorage.setItem('planner-prefs-v3', JSON.stringify(rest));
}

/** Reads saved settings: the URL hash first (a share link), then localStorage. */
function load() {
  const m = /[#&]c=([^&]+)/.exec(location.hash);
  if (m) { try { return b64.dec(m[1]); } catch (_) { /* fall through */ } }
  try { return JSON.parse(localStorage.getItem('planner-prefs-v3') || 'null'); } catch (_) { return null; }
}

/* --------------------------- profiles -------------------------- */
/** localStorage key of the named profiles: [{ name, state }]. */
const PROFILES_KEY = 'planner-profiles';

function readProfiles() {
  try {
    const list = JSON.parse(localStorage.getItem(PROFILES_KEY) || '[]');
    return Array.isArray(list) ? list.filter((p) => p && typeof p.name === 'string' && p.state) : [];
  } catch (_) { return []; }
}

/** Stores the list; shows a message and returns false when the browser refuses (storage full or blocked). */
function writeProfiles(list) {
  try { localStorage.setItem(PROFILES_KEY, JSON.stringify(list)); return true; }
  catch (_) { toast(t('m_profile_fail')); return false; }
}

/** Fills the profile dropdown and selects `selected` when it exists. */
function renderProfiles(selected = $('profileList').value) {
  const names = readProfiles().map((p) => p.name).sort((a, b) => a.localeCompare(b));
  fillSelect($('profileList'), [['', t(names.length ? 'profile_pick' : 'profile_none')], ...names.map((n) => [n, n])], false);
  $('profileList').value = names.includes(selected) ? selected : '';
  $('profileList').disabled = !names.length;
  $('profileLoad').disabled = $('profileDelete').disabled = !$('profileList').value;
  $('profileSave').disabled = !$('profileName').value.trim();
}

/** Saves every setting, dates included, under the typed name (asks before replacing a profile). */
function saveProfile() {
  const name = $('profileName').value.trim();
  if (!name) return;
  const list = readProfiles();
  const others = list.filter((p) => p.name !== name);
  if (others.length < list.length && !confirm(t('m_profile_replace', { name }))) return;
  if (!writeProfiles([...others, { name, state: getState() }])) return;
  renderProfiles(name);
  toast(t('m_profile_saved', { name }));
}

function loadProfile() {
  const p = readProfiles().find((x) => x.name === $('profileList').value);
  if (!p) return;
  setState({ ...defaults, ...p.state });
  changed();
  toast(t('m_profile_loaded', { name: p.name }));
}

function deleteProfile() {
  const name = $('profileList').value;
  if (!name || !confirm(t('m_profile_delete', { name }))) return;
  if (!writeProfiles(readProfiles().filter((p) => p.name !== name))) return;
  $('profileName').value = '';
  renderProfiles('');
}

/** Wires up the profile controls. They sit inside the form but are not settings, so their events stop here. */
function initProfiles() {
  const box = $('profiles');
  box.addEventListener('change', (e) => e.stopPropagation());
  box.addEventListener('input', (e) => {
    e.stopPropagation();
    if (e.target.id === 'profileList') $('profileName').value = e.target.value;
    renderProfiles();
  });
  $('profileName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveProfile(); } });
  $('profileSave').onclick = saveProfile;
  $('profileLoad').onclick = loadProfile;
  $('profileDelete').onclick = deleteProfile;
  renderProfiles();
}

/* ------------------------- form helpers ------------------------ */
/**
 * Replaces a select's options with [value, label] pairs, optionally keeping the current value.
 */
function fillSelect(sel, items, keep) {
  const prev = keep ? sel.value : null;
  sel.innerHTML = '';
  items.forEach(([v, label]) => sel.add(new Option(label, v)));
  if (prev != null && items.some(([v]) => String(v) === prev)) sel.value = prev;
}

/**
 * Builds the dropdowns whose labels depend on the website language (hours, weekdays, months, countries).
 */
function fillDynamic() {
  const l = getLang();
  const hours = [...Array(24).keys()].map((h) => [h, pad(h) + ':00']);
  fillSelect(form.elements.startHour, hours, true);
  fillSelect(form.elements.endHour, hours, true);
  fillSelect($('monthPreset'), [['', t('month_pick')], ...MONTHS[l].map((m, i) => ['m' + i, m])], false);
  fillSelect(form.elements.country, countries.map((c) => [c.id, c.id === 'none' ? t('none') : c.name]), true);
}

/** Lists the device models of the selected brand. */
function fillModels() {
  const brand = getState().brand;
  const sel = form.elements.device;
  const prev = sel.value;
  sel.innerHTML = '';
  if (brand === 'Custom') sel.add(new Option(brand, 'custom'));
  for (const d of devices.filter((x) => x.brand === brand)) sel.add(new Option(d.name, d.id));
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
}

/* ---- repeatable single-line inputs (habits, to-do list names) ---- */
/** Container element of a repeatable list editor ('habits' or 'todoNames'). */
function listBox(name) { return document.querySelector(`[data-list="${name}"]`); }
/**
 * Copies the visible one-line inputs into the hidden field (one entry per line) that is part of the form state.
 */
function syncHidden(name) {
  form.elements[name].value = [...listBox(name).querySelectorAll('.rows input')].map((i) => i.value.trim()).filter(Boolean).join('\n');
}
/**
 * Updates the n/10 counter, the + button state and the collapsed-summary preview of a list editor.
 */
function updateFoot(name) {
  const box = listBox(name);
  const n = box.querySelectorAll('.rows .mrow').length;
  box.querySelector('[data-role=add]').disabled = n >= LIST_MAX;
  box.querySelector('.count').textContent = `${n}/${LIST_MAX}`;
  const vals = [...box.querySelectorAll('.rows input')].map((i) => i.value.trim()).filter(Boolean);
  box.querySelector('.peek').textContent = vals.length ? `${vals.length} \u00b7 ${vals.join(', ')}` : '\u2014';
  box.querySelectorAll('.rows [data-role=del]').forEach((b) => { b.disabled = false; });
}
/** Adds one single-line input (with its - button) to a list editor; Enter adds another row. */
function addRow(name, value, focus) {
  const box = listBox(name);
  const rows = box.querySelector('.rows');
  if (rows.children.length >= LIST_MAX) return;
  const row = document.createElement('div');
  row.className = 'mrow';
  const input = document.createElement('input');
  input.type = 'text'; input.maxLength = 40; input.value = value || '';
  input.placeholder = t(box.dataset.ph);
  const del = document.createElement('button');
  del.type = 'button'; del.className = 'iconbtn'; del.dataset.role = 'del'; del.textContent = '\u2212';
  del.title = t('remove'); del.setAttribute('aria-label', t('remove'));
  input.addEventListener('input', () => { syncHidden(name); updateFoot(name); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addRow(name, '', true); } });
  del.addEventListener('click', () => {
    if (rows.children.length > 1) row.remove(); else input.value = '';
    syncHidden(name); updateFoot(name); changed();
  });
  row.append(input, del);
  rows.appendChild(row);
  updateFoot(name);
  if (focus) input.focus();
}
/** Rebuilds a list editor from its hidden field. */
function renderList(name) {
  const box = listBox(name);
  const rows = box.querySelector('.rows');
  const vals = form.elements[name].value.split(/\r?\n/).filter((x) => x.trim());
  if (!vals.length) vals.push('');
  rows.innerHTML = '';
  vals.slice(0, LIST_MAX).forEach((v) => addRow(name, v, false));
  box.querySelector('.addlabel').textContent = t(box.dataset.add);
  updateFoot(name);
}
/** Rebuilds both list editors (after loading state or changing language). */
function renderLists() { ['habits', 'todoNames'].forEach(renderList); renderMeetings(); }

/**
 * Shows each option only when the page type it belongs to is selected (elements carry data-requires="goals habits ...").
 */
function syncVisibility() {
  document.querySelectorAll('[data-requires]').forEach((el) => {
    const on = el.dataset.requires.split(' ').some((k) => form.elements['sec_' + k] && form.elements['sec_' + k].checked);
    el.hidden = !on;
  });
}

/* ------------------------ meeting types ------------------------ */
/** Copies the meeting-type rows into the hidden field: one "weekday<TAB>name" line per type. */
function syncMeetings() {
  const rows = [...$('meetTypes').querySelectorAll('.mrow')];
  form.elements.meetingTypes.value = rows.map((r) => `${r.querySelector('select').value}\t${r.querySelector('input').value.replace(/\s+/g, ' ')}`).join('\n');
}

function addMeeting(day, name, focus) {
  const rows = $('meetTypes').querySelector('.rows');
  if (rows.children.length >= LIST_MAX) return;
  const row = Object.assign(document.createElement('div'), { className: 'mrow' });
  const input = Object.assign(document.createElement('input'), { type: 'text', maxLength: 40, value: name, placeholder: t('meet_name') });
  input.setAttribute('aria-label', t('meet_name'));
  const select = document.createElement('select');
  for (const d of [1, 2, 3, 4, 5, 6, 0]) select.add(new Option(DAYS[getLang()][d], d));
  select.value = day;
  select.setAttribute('aria-label', t('meet_day'));
  const del = Object.assign(document.createElement('button'), { type: 'button', className: 'iconbtn', textContent: '\u2212', title: t('remove') });
  del.setAttribute('aria-label', t('remove'));
  input.addEventListener('input', syncMeetings);
  select.addEventListener('input', syncMeetings);
  del.addEventListener('click', () => { row.remove(); syncMeetings(); changed(); });
  row.append(input, select, del);
  rows.appendChild(row);
  if (focus) input.focus();
}

/** Rebuilds the meeting-type rows from the hidden field. */
function renderMeetings() {
  const lines = form.elements.meetingTypes.value.split('\n').filter(Boolean);
  if (!lines.length) lines.push('1\t');
  $('meetTypes').querySelector('.rows').innerHTML = '';
  lines.slice(0, LIST_MAX).forEach((line) => { const [day, name = ''] = line.split('\t'); addMeeting(day, name, false); });
}

/** Day pickers only for weekly meetings; the last type cannot be removed. */
function syncMeetingRows() {
  const weekly = form.elements.meetingMode.value === 'weekly';
  const rows = [...$('meetTypes').querySelectorAll('.mrow')];
  rows.forEach((r) => {
    r.querySelector('select').hidden = !weekly;
    r.querySelector('button').disabled = rows.length === 1;
  });
  $('addMeet').disabled = rows.length >= LIST_MAX;
  $('meetTypes').querySelector('.count').textContent = `${rows.length}/${LIST_MAX}`;
  const pages = form.elements.meetingPages.closest('label');
  pages.hidden = pages.hidden || weekly; // weekly meetings have one page per date
}

/** Shows the automatic margins in the empty fields (see the Planner constructor) and a summary of the set ones. */
function syncMargins() {
  const custom = form.elements.device.value === 'custom';
  const c = customSize();
  const d = custom ? { w: (c.w * 72) / c.ppi, h: (c.h * 72) / c.ppi, ppi: c.ppi } : currentDevice();
  if (!d) return;
  const s = Math.min(1.3, Math.max(0.75, Math.min(d.w, d.h) / 447));
  const tabs = form.elements.tabSide.value;
  const set = [];
  [['Top', 22], ['Left', 22], ['Bottom', 18], ['Right', 22]].forEach(([side, pt]) => {
    const el = form.elements['pageMargin' + side];
    el.placeholder = Math.round(((side.toLowerCase() === tabs ? 10 : pt) * s * d.ppi) / 72);
    if (el.value !== '') set.push(`${t(side.toLowerCase())} ${el.value}`);
  });
  $('marginsBox').querySelector('.peek').textContent = set.join(' \u00b7 ') || t('automatic');
}

/** The preset that goes with the selected device ('custom' when none is known). */
function deviceToolbar() {
  const p = toolbars.find((x) => x.devices.includes(form.elements.device.value));
  return p ? p.id : 'custom';
}
function buildToolbar() {
  const sel = $('toolbarSelect');
  for (const p of toolbars) sel.add(new Option(`${p.name} (~${p.px} px)`, p.id));
  sel.appendChild(new Option('Custom', 'custom')).dataset.i18n = 'custom';
  // the hidden field stays empty while the choice is the device's own, so it follows a change of device
  sel.addEventListener('input', () => { form.elements.toolbarPreset.value = sel.value === deviceToolbar() ? '' : sel.value; });
}
function syncToolbar() {
  const value = form.elements.toolbarPreset.value || deviceToolbar();
  $('toolbarOpts').hidden = !form.elements.toolbarOn.checked;
  $('toolbarSelect').value = value;
  $('toolbarSide').hidden = value === 'custom';
  $('toolbarCustom').hidden = value !== 'custom';
}

/**
 * Applies the rules that depend on other controls: option visibility, cover panel, weekly-meeting fields.
 */
function syncDisabled() {
  syncContents();
  syncToolbar();
  syncMargins();
  syncVisibility();
  $('spacingField').hidden = form.elements.notesPaper.value === 'blank';
  syncPeriod();
  syncLayout();
  syncTabOrder();
  const custom = form.elements.device.value === 'custom';
  $('presetDevice').hidden = custom;
  $('customDevice').hidden = !custom;
  const cover = form.elements.cover.checked;
  $('coverOpts').hidden = !cover;
  const ct = form.elements.coverTitle.value.trim() || t('planner');
  const cs = form.elements.coverSubtitle.value.trim();
  $('coverPeek').textContent = cs ? `${ct} \u00b7 ${cs}` : ct;
  syncMeetingRows();
}

/** The size of the custom screen as entered, in pixels and pixels per inch. */
function customSize() {
  return { w: parseInt(form.elements.pixelWidth.value, 10) || 0, h: parseInt(form.elements.pixelHeight.value, 10) || 0, ppi: parseInt(form.elements.ppi.value, 10) || 227 };
}
/** True when the page is wider than tall. */
function isLandscape() {
  if (form.elements.device.value !== 'custom') return form.elements.orientation.value === 'landscape';
  const c = customSize();
  return c.w > c.h;
}
/** The device row selected in the form. */
function currentDevice() {
  if (form.elements.device.value !== 'custom') return devices.find((d) => d.id === form.elements.device.value);
  const c = customSize();
  return { id: 'custom', brand: t('custom'), token: `Custom_${c.w}x${c.h}` };
}

/** Default file name without '.pdf'; same rule as fileName() in src/options.js. */
function defaultName() {
  const d = currentDevice();
  const a = form.elements.startDate.value, b = form.elements.endDate.value;
  if (!d || !parse(a) || !parse(b)) return '';
  return wholeYear(a, b) ? `Planner_${a.slice(0, 4)}_${d.token}` : `Planner_${a}_${b}_${d.token}`;
}

/** Name sent by the server in Content-Disposition (which holds the sanitised version of the user's own name). */
function downloadName(header) {
  const utf = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf) return decodeURIComponent(utf[1]);
  const plain = /filename="?([^";]+)"?/.exec(header);
  return plain ? plain[1] : `${defaultName() || 'Planner'}.pdf`;
}

/** Shows a short message at the bottom of the page. */
function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2200);
}
/** Shows a status or error line under the preview. */
function setStatus(msg, err) { const s = $('status'); s.textContent = msg || ''; s.className = 'status' + (err ? ' error' : ''); }

/**
 * Client-side checks that give instant feedback; the server validates again. Returns an error message or null.
 */
function validate() {
  const p = payload();
  const n = rangeDays();
  if (!Number.isFinite(n) || n < 1) return t('m_dates');
  if (n > MAX_DAYS) return t('m_long');
  if (!SECTIONS.some((s) => p['sec_' + s])) return t('m_pick');
  if (+p.endHour <= +p.startHour) return t('m_hours');
  return null;
}

/* ------------------------- device frame ------------------------ */
/**
 * Loads the optional photo-frame definitions; a missing or invalid file simply means no photos.
 */
async function loadFrames() {
  try { frames = await (await fetch('/devices/frames.json', { cache: 'no-store' })).json(); } catch (_) { frames = {}; }
}
/**
 * Applies the per-model CSS frame (data-dev / data-orient on the bezel) or, when configured, a photo frame.
 */
function setFrame() {
  const bz = $('bezel');
  const id = form.elements.device.value;
  const land = isLandscape();
  bz.dataset.dev = id;
  bz.dataset.orient = land ? 'landscape' : 'portrait';
  curFrame = null;
  const f = frames && frames[id];
  if (!f || land || !f.image || !Array.isArray(f.screen)) { bz.classList.remove('imgmode'); return; }
  const img = new Image();
  img.onload = () => {
    bz.style.setProperty('--img', `url("${f.image}")`);
    bz.style.setProperty('--ratio', `${img.naturalWidth} / ${img.naturalHeight}`);
    ['sl', 'st', 'sw', 'sh'].forEach((k, i) => bz.style.setProperty('--' + k, f.screen[i] + '%'));
    bz.classList.add('imgmode');
    curFrame = f;
    applyScale();
  };
  img.onerror = () => bz.classList.remove('imgmode');
  img.src = f.image;
}

/**
 * Sizes the preview canvas: from the device's physical size so small screens look small, or (toggle off) as large
 * as fits. Depends only on the page size and the window, never on what the canvas currently holds.
 */
function applyScale() {
  if (!pagePt) return;
  const stage = document.querySelector('.stage');
  const bz = $('bezel');
  const REF = 593;
  const availW = stage.clientWidth - 44 - 50;
  // room for the top bar, the preview header (up to two rows of page buttons plus the toggle row) and the footer;
  // a fixed figure, so the size does not change when the number of page buttons does
  const availH = Math.max(320, window.innerHeight - 260 - 120);
  const k0 = Math.min(availW, availH) / REF;                           // px per pt for a 10.3" page
  const fit = Math.min(availW / pagePt.w, availH / pagePt.h);
  const k = scaleByDevice ? Math.min(k0, fit) : fit;                    // never overflow the preview area
  stage.style.minHeight = Math.round(REF * k0 + 60) + 'px';            // keep the layout from jumping between devices
  const cv = $('canvas');
  const cw = Math.round(pagePt.w * k), ch = Math.round(pagePt.h * k);
  bz.style.setProperty('--z', String(Math.min(1.4, Math.max(0.5, k / 1.1))));
  if (bz.classList.contains('imgmode') && curFrame) {
    cv.style.width = ''; cv.style.height = '';
    bz.style.height = Math.round(ch / (curFrame.screen[3] / 100)) + 'px';
  } else {
    bz.style.height = '';
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  }
}

/* ---------------------------- preview -------------------------- */
let pdfDoc = null, loadingTask = null, pages = {}, activeKey = null, reqId = 0, renderTask = null;

/** Size of the full planner as last reported by the server (null: unknown). */
let lastEstimate = null;
function showEstimate(e) {
  lastEstimate = e;
  const mb = e && e.bytes / 1048576;
  $('estimate').textContent = e && e.pages ? t('estimate', { pages: e.pages, mb: mb.toFixed(mb < 10 ? 1 : 0) }) : '';
}

/**
 * Asks the local server for the sample pages and shows them with pdf.js. `reqId` makes sure a slow, outdated
 * response can never overwrite a newer one.
 */
async function refreshPreview() {
  const id = ++reqId;
  const problem = validate();
  if (problem) { setStatus(problem, true); $('busy').classList.remove('on'); showEstimate(null); return; }
  setStatus('');
  $('busy').classList.add('on');
  try {
    const res = await fetch('/api/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload()) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || t('m_prev_fail'));
    const map = {};
    (res.headers.get('X-Preview-Pages') || '').split(',').filter(Boolean).forEach((p) => { const [k, n] = p.split(':'); map[k] = +n; });
    const data = new Uint8Array(await res.arrayBuffer());
    if (id !== reqId) return;
    showEstimate({ pages: +res.headers.get('X-Planner-Pages'), bytes: +res.headers.get('X-Planner-Bytes') });
    const old = loadingTask;
    loadingTask = pdfjsLib.getDocument({ data, isEvalSupported: false });
    pdfDoc = await loadingTask.promise;
    if (old) old.destroy().catch(() => {});
    if (id !== reqId) return;
    pages = map;
    if (!pages[activeKey]) activeKey = Object.keys(pages)[0];
    buildTabs();
    await drawPage(id);
  } catch (e) {
    if (id !== reqId) return;
    showEstimate(null);
    setStatus(e.message, true);
    $('busy').classList.remove('on');
  }
}

/** Settings panels that belong to each preview button (none: the page has nothing to customise). */
const PANELS = {
  cover: ['#coverOpts'], contents: ['#tabOrderBox'], quarter: ['[data-layout=quarter]'], month: ['[data-layout=month]'],
  week: ['[data-layout=week]'], weekov: ['[data-layout=week]'], day: ['[data-layout=day]', '#pageDetails'],
  habits: ['[data-list=habits]'], habitsov: ['[data-list=habits]'], budget: ['[data-layout=budget]'], budgetov: ['[data-layout=budget]'],
  todo: ['[data-list=todoNames]', '#pageDetails'], goals: ['#goalsOpts'], braindump: ['[data-layout=braindump]', '#pageDetails'],
  meetmenu: ['#pageDetails'], meetings: ['[data-layout=meeting]', '#pageDetails'], meeting: ['[data-layout=meeting]', '#pageDetails'],
  meetov: ['[data-layout=meeting]', '#pageDetails'], notes: ['#pageDetails'], notesov: ['#pageDetails'],
  todoov: ['[data-list=todoNames]', '#pageDetails'], goalsov: ['#goalsOpts'], dumpov: ['[data-layout=braindump]', '#pageDetails'],
};
/** Opens the settings for a preview page and collapses everything else. */
function showPanels(key) {
  const panels = (PANELS[key] || []).map((sel) => document.querySelector(sel));
  const target = panels[0] || $('chips');
  const card = target.closest('details.sect');
  document.querySelectorAll('details.sect').forEach((el) => { el.open = el === card; });
  document.querySelectorAll('.sect-body details').forEach((el) => { el.open = panels.includes(el); });
  // on narrow screens the preview sits above the settings, so scrolling would move it out of view
  if (window.matchMedia('(min-width: 961px)').matches) (panels[0] || card).scrollIntoView({ block: 'start' });
}

/**
 * Builds the row of preview buttons (Cover, Year, Month, ...) from the pages the server returned.
 */
function buildTabs() {
  const box = $('ptabs');
  box.innerHTML = '';
  for (const k of Object.keys(pages)) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = t('pv_' + k);
    if (k === activeKey) b.className = 'on';
    b.onclick = () => { activeKey = k; buildTabs(); drawPage(reqId); showPanels(k); };
    box.appendChild(b);
  }
}

/** Renders the selected sample page to the canvas (off-screen first, to avoid flicker). */
async function drawPage(id) {
  if (!pdfDoc || !pages[activeKey]) return;
  const page = await pdfDoc.getPage(pages[activeKey]);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(2.6, 1100 / base.width) * Math.min(window.devicePixelRatio || 1, 1.5);
  const vp = page.getViewport({ scale });
  const off = document.createElement('canvas');
  off.width = Math.floor(vp.width); off.height = Math.floor(vp.height);
  if (renderTask) renderTask.cancel();
  renderTask = page.render({ canvasContext: off.getContext('2d'), viewport: vp, canvas: off });
  try { await renderTask.promise; } catch (_) { return; }
  if (id !== reqId) return;
  const cv = $('canvas');
  cv.width = off.width; cv.height = off.height;
  cv.getContext('2d').drawImage(off, 0, 0);
  $('busy').classList.remove('on');
  setFrame();
  pagePt = { w: base.width, h: base.height };
  applyScale();
  const d = currentDevice();
  const c = customSize();
  const size = d && d.id === 'custom' ? `${c.w}×${c.h} px` : `${Math.round(base.width)}×${Math.round(base.height)} pt`;
  $('devInfo').textContent = d ? `${d.brand} · ${size}` : '';
}

/* ------------------------- full screen ------------------------- */
let viewTask = null, viewReq = 0;
/** Draws the active sample page as large as the window allows. */
async function drawViewer() {
  if (!pdfDoc || !pages[activeKey]) return;
  const id = ++viewReq;
  try {
    const page = await pdfDoc.getPage(pages[activeKey]);
    const base = page.getViewport({ scale: 1 });
    const fit = Math.min((window.innerWidth - 140) / base.width, (window.innerHeight - 70) / base.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vp = page.getViewport({ scale: fit * dpr });
    const off = document.createElement('canvas');
    off.width = Math.floor(vp.width); off.height = Math.floor(vp.height);
    if (viewTask) viewTask.cancel();
    viewTask = page.render({ canvasContext: off.getContext('2d'), viewport: vp, canvas: off });
    await viewTask.promise;
    if (id !== viewReq) return;
    const cv = $('viewCanvas');
    cv.width = off.width; cv.height = off.height;
    cv.style.width = Math.round(base.width * fit) + 'px'; cv.style.height = Math.round(base.height * fit) + 'px';
    cv.getContext('2d').drawImage(off, 0, 0);
    $('vCap').textContent = t('pv_' + activeKey);
  } catch (_) { /* cancelled, or replaced by a newer preview */ }
}
/** Moves to the previous (-1) or next (+1) sample page while the viewer is open. */
function stepViewer(delta) {
  const keys = Object.keys(pages);
  activeKey = keys[(keys.indexOf(activeKey) + delta + keys.length) % keys.length];
  buildTabs();
  drawPage(reqId);
  drawViewer();
}
function openViewer() {
  if (!pdfDoc) return;
  $('viewer').showModal();
  drawViewer();
}
/** Wires up the clickable preview and the full-screen dialog (Esc closes it natively). */
function initViewer() {
  const viewer = $('viewer');
  $('screen').addEventListener('click', openViewer);
  $('screen').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openViewer(); } });
  viewer.addEventListener('click', () => viewer.close());
  $('vPrev').addEventListener('click', (e) => { e.stopPropagation(); stepViewer(-1); });
  $('vNext').addEventListener('click', (e) => { e.stopPropagation(); stepViewer(1); });
  viewer.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') stepViewer(-1); else if (e.key === 'ArrowRight') stepViewer(1); });
  window.addEventListener('resize', () => { if (viewer.open) drawViewer(); });
}

/* ---------------------------- generate ------------------------- */
/** Requests the full PDF from the local server and triggers the browser download. */
async function generate() {
  const problem = validate();
  if (problem) { setStatus(problem, true); return; }
  const btns = document.querySelectorAll('.js-generate');
  btns.forEach((b) => { b.disabled = true; });
  setStatus(t('m_generating'));
  try {
    const res = await fetch('/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload()) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || t('m_fail'));
    const blob = await res.blob();
    const name = downloadName(res.headers.get('Content-Disposition') || '');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    setStatus(t('m_done', { name, mb: (blob.size / 1048576).toFixed(1) }));
  } catch (e) {
    setStatus(e.message, true);
  } finally {
    btns.forEach((b) => { b.disabled = false; });
  }
}

/* ------------------------------ init --------------------------- */
/** From October on, the next calendar year is proposed. */
function defaultYear() { const n = new Date(); return n.getMonth() >= 9 ? n.getFullYear() + 1 : n.getFullYear(); }

let timer;
/**
 * Runs after any form change: keeps dependent fields in sync, saves the state and refreshes the preview (debounced).
 */
function changed(e) {
  const name = e && e.target && e.target.name;
  if (name === 'year') {
    if (String(form.elements.year.value).length === 4) {
      if (form.elements.periodMode.value === 'year') applyPreset('year'); else shiftYear();
    }
  }
  else if (name === 'startDate') {
    const a = parse(form.elements.startDate.value);
    if (a) {
      form.elements.year.value = a.y;
      const b = parse(form.elements.endDate.value);
      if (!b || toMs(b) < toMs(a)) form.elements.endDate.value = form.elements.startDate.value;
    }
  }
  syncDisabled();
  updatePeriodInfo();
  form.elements.fileName.placeholder = defaultName();
  persist();
  if (name === 'fileName') return; // does not change any page
  clearTimeout(timer);
  timer = setTimeout(refreshPreview, 250);
}

/** Switches the website language (never persisted: the site always opens in English). */
function applyUiLang(l) {
  setLang(l);
  for (const r of document.querySelectorAll('input[name=uiLang]')) r.checked = r.value === l;
  applyI18n();
  fillDynamic();
  renderLists();
  renderProfiles();
  updatePeriodInfo();
  syncDisabled();
  showEstimate(lastEstimate);
  if (pdfDoc) buildTabs();
}

/**
 * Start-up: loads options, restores saved settings, wires up events and draws the first preview.
 */
async function init() {
  await loadFrames();
  const opts = await (await fetch('/api/options')).json();
  devices = opts.devices;
  countries = opts.countries;
  layout = opts.layout;
  zones = opts.zones;
  tabKeys = opts.tabKeys;
  buildLayout();
  buildTabOrder();
  toolbars = opts.toolbars;
  buildToolbar();

  localStorage.removeItem('planner-ui-lang');
  setLang('en');   // the website always opens in English
  applyI18n();
  fillDynamic();
  form.elements.startHour.value = 6;
  form.elements.endHour.value = 21;
  form.elements.country.value = 'US';
  form.elements.habits.value = DEFAULT_HABITS;
  form.elements.year.value = defaultYear();
  applyPreset('year');
  fillModels();
  defaults = getState();

  let saved = load();
  if (saved) {
    if (saved.year && !saved.startDate) { saved.startDate = `${saved.year}-01-01`; saved.endDate = `${saved.year}-12-31`; }
    // links made before the period mode existed: work it out from their dates
    if (!saved.periodMode && saved.startDate) saved.periodMode = wholeYear(saved.startDate, saved.endDate) ? 'year' : 'custom';
    // settings from before there were several meeting types
    if (!saved.meetingTypes && (saved.meetingName || saved.meetingDay)) saved.meetingTypes = `${saved.meetingDay || 1}\t${saved.meetingName || ''}`;
    setState({ ...defaults, ...saved });
    const a = parse(form.elements.startDate.value);
    if (a) form.elements.year.value = a.y;
  } else setState(defaults);

  for (const r of document.querySelectorAll('input[name=uiLang]')) r.checked = r.value === getLang();
  document.querySelectorAll('input[name=uiLang]').forEach((r) => r.addEventListener('change', () => applyUiLang(r.value)));

  // the page always opens with sections 1-3 open and the rest collapsed
  localStorage.removeItem('planner-closed');
  document.querySelectorAll('details.sect').forEach((el, i) => { el.open = i < 3; });
  window.addEventListener('resize', applyScale);
  // the preview area can change width without the window resizing (e.g. a scrollbar appearing)
  let stageW = 0;
  new ResizeObserver(([e]) => { if (e.contentRect.width !== stageW) { stageW = e.contentRect.width; applyScale(); } })
    .observe(document.querySelector('.stage'));
  const toggle = $('scaleToggle');
  toggle.setAttribute('aria-pressed', String(scaleByDevice));
  toggle.onclick = () => {
    scaleByDevice = !scaleByDevice;
    toggle.setAttribute('aria-pressed', String(scaleByDevice));
    localStorage.setItem('planner-scale', scaleByDevice ? 'device' : 'fit');
    applyScale();
  };
  initViewer();
  initProfiles();
  $('addMeet').addEventListener('click', () => { addMeeting('1', '', true); syncMeetings(); changed(); });

  form.addEventListener('input', changed);
  form.elements.fileName.addEventListener('input', changed); // lives outside the <form> element
  form.addEventListener('change', (e) => { if (e.target.name === 'brand') fillModels(); changed(e); });
  form.addEventListener('submit', (e) => e.preventDefault());
  document.querySelectorAll('.js-generate').forEach((b) => b.addEventListener('click', generate));
  document.querySelectorAll('[data-list] [data-role=add]').forEach((b) => b.addEventListener('click', () => { addRow(b.closest('[data-list]').dataset.list, '', true); }));
  document.querySelectorAll('#presets .pill').forEach((b) => b.addEventListener('click', () => { applyPreset(b.dataset.preset); changed(); }));
  $('monthPreset').addEventListener('change', (e) => { if (e.target.value) applyPreset(e.target.value); e.target.value = ''; changed(); });

  $('share').onclick = async () => {
    persist();
    try { await navigator.clipboard.writeText(location.href); toast(t('m_link')); }
    catch (_) { prompt(t('m_copy'), location.href); }
  };
  $('reset').onclick = () => { localStorage.removeItem('planner-prefs-v3'); if (!scaleByDevice) $('scaleToggle').click(); setState(defaults); changed(); toast(t('m_reset')); };

  updatePeriodInfo();
  form.elements.fileName.placeholder = defaultName();
  persist();
  refreshPreview();
}

init().catch((e) => setStatus('Could not start: ' + e.message, true));
