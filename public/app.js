/**
 * Browser-side logic of the page (no framework, no external requests).
 *
 * Data flow:  form controls -> getState() -> payload() -> POST /api/preview | /api/generate on THIS computer.
 * Settings are saved only in the address bar (share link) and localStorage; nothing is sent anywhere else.
 * Sections: dates, state, form helpers, list editors, device frame and scale, preview, generate, init.
 */
import * as pdfjsLib from '/vendor/pdfjs/pdf.min.mjs';
import { t, setLang, getLang, applyI18n, DAYS, MONTHS } from './i18n.js';
pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';

const form = document.getElementById('form');
const $ = (id) => document.getElementById(id);
/**
 * Page-type chips. Each is a checkbox named `sec_<name>`; must match SECTION_KEYS in src/options.js.
 */
const SECTIONS = ['year', 'quarter', 'month', 'week', 'day', 'meetings', 'todo', 'habits', 'goals', 'budget', 'braindump', 'food', 'notes'];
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
  history.replaceState(null, '', '#c=' + b64.enc(st));
  const { year, startDate, endDate, ...rest } = st; // dates are recomputed on the next visit unless a link is used
  localStorage.setItem('planner-prefs-v3', JSON.stringify(rest));
}

/** Reads saved settings: the URL hash first (a share link), then localStorage. */
function load() {
  const m = /[#&]c=([^&]+)/.exec(location.hash);
  if (m) { try { return b64.dec(m[1]); } catch (_) { /* fall through */ } }
  try { return JSON.parse(localStorage.getItem('planner-prefs-v3') || 'null'); } catch (_) { return null; }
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
  fillSelect(form.elements.meetingDay, [1, 2, 3, 4, 5, 6, 0].map((d) => [d, DAYS[l][d]]), true);
  fillSelect($('monthPreset'), [['', t('month_pick')], ...MONTHS[l].map((m, i) => ['m' + i, m])], false);
  fillSelect(form.elements.country, countries.map((c) => [c.id, c.id === 'none' ? t('none') : c.name]), true);
}

/** Lists the device models of the selected brand. */
function fillModels() {
  const brand = getState().brand;
  const sel = form.elements.device;
  const prev = sel.value;
  sel.innerHTML = '';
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
function renderLists() { ['habits', 'todoNames'].forEach(renderList); }

/**
 * Shows each option only when the page type it belongs to is selected (elements carry data-requires="goals habits ...").
 */
function syncVisibility() {
  document.querySelectorAll('[data-requires]').forEach((el) => {
    const on = el.dataset.requires.split(' ').some((k) => form.elements['sec_' + k] && form.elements['sec_' + k].checked);
    el.hidden = !on;
  });
}

/**
 * Applies the rules that depend on other controls: option visibility, cover panel, weekly-meeting fields.
 */
function syncDisabled() {
  syncVisibility();
  const cover = form.elements.cover.checked;
  $('coverOpts').hidden = !cover;
  const ct = form.elements.coverTitle.value.trim() || t('planner');
  const cs = form.elements.coverSubtitle.value.trim();
  $('coverPeek').textContent = cs ? `${ct} \u00b7 ${cs}` : ct;
  const weekly = form.elements.meetingMode.value === 'weekly';
  form.elements.meetingName.disabled = !weekly;
  form.elements.meetingDay.disabled = !weekly;
  form.elements.meetingPages.disabled = weekly;
}

/** The device row selected in the form. */
function currentDevice() { return devices.find((d) => d.id === form.elements.device.value); }

/** File name the download will get; same rule as fileName() in src/options.js. */
function filename() {
  const d = currentDevice();
  const a = form.elements.startDate.value, b = form.elements.endDate.value;
  if (!d || !parse(a) || !parse(b)) return '';
  const whole = a.slice(5) === '01-01' && b.slice(5) === '12-31' && a.slice(0, 4) === b.slice(0, 4);
  return whole ? `Planner_${a.slice(0, 4)}_${d.token}.pdf` : `Planner_${a}_${b}_${d.token}.pdf`;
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
  const land = form.elements.orientation.value === 'landscape';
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

/** Sizes the preview canvas from the device's physical size so small screens look small. */
function applyScale() {
  if (!pagePt) return;
  const stage = document.querySelector('.stage');
  const bz = $('bezel');
  const REF = 593;
  const availW = stage.clientWidth - 44 - 50;
  const availH = Math.max(320, window.innerHeight - 250 - 50);
  const k0 = Math.min(availW, availH) / REF;                           // px per pt for a 10.3" page
  const k = Math.min(k0, availW / pagePt.w, availH / pagePt.h);        // never overflow the preview area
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

/**
 * Asks the local server for the sample pages and shows them with pdf.js. `reqId` makes sure a slow, outdated
 * response can never overwrite a newer one.
 */
async function refreshPreview() {
  const id = ++reqId;
  const problem = validate();
  if (problem) { setStatus(problem, true); $('busy').classList.remove('on'); return; }
  setStatus('');
  $('busy').classList.add('on');
  try {
    const res = await fetch('/api/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload()) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || t('m_prev_fail'));
    const map = {};
    (res.headers.get('X-Preview-Pages') || '').split(',').filter(Boolean).forEach((p) => { const [k, n] = p.split(':'); map[k] = +n; });
    const data = new Uint8Array(await res.arrayBuffer());
    if (id !== reqId) return;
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
    setStatus(e.message, true);
    $('busy').classList.remove('on');
  }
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
    b.onclick = () => { activeKey = k; buildTabs(); drawPage(reqId); };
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
  $('devInfo').textContent = d ? `${d.brand} · ${Math.round(base.width)}×${Math.round(base.height)} pt` : '';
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
    const m = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '');
    const name = m ? m[1] : filename();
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
  if (name === 'year') { if (String(form.elements.year.value).length === 4) shiftYear(); }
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
  $('filename').textContent = filename() ? `${t('file')}: ${filename()}` : '';
  persist();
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
  updatePeriodInfo();
  $('filename').textContent = filename() ? `${t('file')}: ${filename()}` : '';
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

  localStorage.removeItem('planner-ui-lang');
  setLang('en');   // the website always opens in English
  applyI18n();
  fillDynamic();
  form.elements.startHour.value = 6;
  form.elements.endHour.value = 21;
  form.elements.meetingDay.value = 1;
  form.elements.country.value = 'US';
  form.elements.habits.value = DEFAULT_HABITS;
  form.elements.year.value = defaultYear();
  applyPreset('year');
  fillModels();
  defaults = getState();

  let saved = load();
  if (saved) {
    if (saved.year && !saved.startDate) { saved.startDate = `${saved.year}-01-01`; saved.endDate = `${saved.year}-12-31`; }
    setState({ ...defaults, ...saved });
    const a = parse(form.elements.startDate.value);
    if (a) form.elements.year.value = a.y;
  } else setState(defaults);

  for (const r of document.querySelectorAll('input[name=uiLang]')) r.checked = r.value === getLang();
  document.querySelectorAll('input[name=uiLang]').forEach((r) => r.addEventListener('change', () => applyUiLang(r.value)));

  // the page always opens with every section collapsed except section 1
  localStorage.removeItem('planner-closed');
  document.querySelectorAll('details.sect').forEach((el, i) => { el.open = i === 0; });
  window.addEventListener('resize', applyScale);

  form.addEventListener('input', changed);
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
  $('reset').onclick = () => { localStorage.removeItem('planner-prefs-v3'); setState(defaults); changed(); toast(t('m_reset')); };

  updatePeriodInfo();
  $('filename').textContent = filename() ? `${t('file')}: ${filename()}` : '';
  persist();
  refreshPreview();
}

init().catch((e) => setStatus('Could not start: ' + e.message, true));
