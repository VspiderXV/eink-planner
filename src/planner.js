'use strict';
/**
 * Planner engine: turns validated settings (see options.js) into a hyperlinked PDF using pdf-lib.
 *
 * How it works
 *  1. Planner.buildModel() decides WHICH pages exist (cover, year, quarters, months, weeks, days, habits,
 *     food log, budget, goals, brain dump, to-do, meetings, notes) and remembers every page's index in
 *     `this.idx`, so any page can link to any other page.
 *  2. Planner.render() first creates all blank PDF pages (so link targets exist), then calls one draw method
 *     per page (pCover, pYear, pMonth, pDay, ...). Hyperlinks are added while drawing.
 *  3. Canvas is a thin wrapper around pdf-lib in which y is measured from the TOP of the page.
 *
 * Conventions
 *  - Lengths are PDF points (1/72 inch) multiplied by `this.s`, a scale factor derived from the page size,
 *    so the layouts look the same on small and large screens.
 *  - Greys are numbers from 0 (black) to 1 (white); e-ink screens only need greyscale.
 *  - Months are 0-based (like JS Date). `mkey(y, m)` turns a month into one sortable integer.
 *  - Dates are handled in UTC so daylight-saving changes can never move a day.
 *  - Preview mode (`o.preview`) draws only one sample page per page type for the live preview.
 *  - Only the standard PDF fonts are used, so nothing is embedded and the files stay small.
 */
const { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFHexString, LineCapStyle } = require('pdf-lib');
const I = require('./i18n');
const { holidaysFor } = require('./holidays');
const { InputError } = require('./errors');

const DAY_MS = 86400000;
/** Hard cap on pages per planner; protects the local machine from runaway settings. */
const MAX_PAGES = 4000;
/** Average cost in a saved file of a page itself and of one link, used by the size estimate. */
const PAGE_BYTES = 150;
const LINK_BYTES = 30;
/** Small UTC date helpers (UTC everywhere keeps daylight-saving changes from shifting days). */
const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
const addDays = (dt, n) => new Date(dt.getTime() + n * DAY_MS);
const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/**
 * Month key: one sortable integer per (year, 0-based month), used to index and compare months.
 */
const mkey = (y, m) => y * 12 + m;
/** Key of a day page in `idx.day`, e.g. '2027-0-15' (the month is 0-based). */
const dkey = (y, m, d) => `${y}-${m}-${d}`;
/** Parses 'YYYY-MM-DD' (already validated in options.js) into a UTC Date. */
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return utc(y, m - 1, d); };

/**
 * Visual styles. `fonts` = [regular, bold, italic] standard PDF fonts; `radius` = corner rounding (scaled);
 * `grid` / `faint` = grey levels for strong and light lines; `lw` = line width; `shade` = weekend fill;
 * `dark` = fill used for headers and active tabs.
 */
const THEMES = {
  simple:  { fonts: ['Helvetica', 'HelveticaBold', 'HelveticaOblique'],   radius: 0, grid: 0.45, faint: 0.8,  lw: 0.6, shade: 0.93, dark: 0.0 },
  elegant: { fonts: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic'], radius: 0, grid: 0.4,  faint: 0.76, lw: 0.5, shade: 0.94, dark: 0.1 },
  modern:  { fonts: ['Helvetica', 'HelveticaBold', 'HelveticaOblique'],   radius: 4, grid: 0.5,  faint: 0.82, lw: 0.8, shade: 0.91, dark: 0.12 },
};

/**
 * Removes characters the standard PDF fonts cannot encode (they only support Latin-1 / WinAnsi), so user text
 * such as emoji can never make PDF creation fail.
 */
function safe(str) {
  return String(str == null ? '' : str).replace(/[^\x20-\x7E -ÿ–—‘’“”•…]/g, '');
}

/* ------------------------------------------------------------------ */
/* Low-level drawing helper. All y values are measured from the TOP.   */
/* ------------------------------------------------------------------ */
class Canvas {
  constructor(P, page) { this.P = P; this.page = page; this.H = P.H; }
  /** Greyscale pdf-lib colour from a 0 (black) .. 1 (white) level. */
  col(v) { return rgb(v, v, v); }

  /** Width in points of `str` set in font `fk` ('r' regular, 'b' bold, 'i' italic) at `size`. */
  width(str, fk, size) { return this.P.font(fk).widthOfTextAtSize(safe(str), size); }

  /** Shortens `str` with '...' until it fits in `maxW` points. */
  clip(str, fk, size, maxW) {
    str = safe(str);
    const f = this.P.font(fk);
    if (f.widthOfTextAtSize(str, size) <= maxW) return str;
    while (str.length > 1 && f.widthOfTextAtSize(str + '...', size) > maxW) str = str.slice(0, -1);
    return str + '...';
  }

  /**
   * Word-wraps `str` into at most `maxLines` lines no wider than `maxW`; the last line ends with '...' when text
   * had to be cut. Used instead of shrinking the font, so long names stay readable.
   */
  wrap(str, fk, size, maxW, maxLines) {
    const f = this.P.font(fk);
    const words = safe(str).split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (!cur || f.widthOfTextAtSize(t, size) <= maxW) cur = t;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines.length = maxLines;
      lines[maxLines - 1] += '...';
    }
    return lines.map((l) => this.clip(l, fk, size, maxW));
  }

  /**
   * Draws one line of text with its baseline at `y`.
   * Options: font ('r' | 'b' | 'i'), size, color (grey), align ('left' | 'center' | 'right'), and maxW, which
   * shrinks the text (down to `minSize`) and finally clips it with '...' so it can never overflow.
   */
  text(str, x, y, o = {}) {
    str = safe(str);
    if (!str) return 0;
    const fk = o.font || 'r';
    let size = o.size || 9;
    const f = this.P.font(fk);
    if (o.maxW) {
      while (size > (o.minSize || size * 0.7) && f.widthOfTextAtSize(str, size) > o.maxW) size -= 0.25;
      str = this.clip(str, fk, size, o.maxW);
    }
    const w = f.widthOfTextAtSize(str, size);
    let px = x;
    if (o.align === 'center') px = x - w / 2;
    else if (o.align === 'right') px = x - w;
    this.page.drawText(str, { x: px, y: this.H - y, size, font: f, color: this.col(o.color == null ? 0 : o.color) });
    return w;
  }

  /**
   * Text rotated 90 degrees (reads bottom-to-top); used for the navigation tabs and habit column titles.
   * Centred on (cx, cy), or starting at the bottom when `o.start` is set.
   */
  vtext(str, cx, cy, o = {}) {
    str = safe(str);
    if (!str) return;
    const fk = o.font || 'r';
    let size = o.size || 7;
    const f = this.P.font(fk);
    if (o.maxW) {
      while (size > 4 && f.widthOfTextAtSize(str, size) > o.maxW) size -= 0.25;
      str = this.clip(str, fk, size, o.maxW);
    }
    const w = f.widthOfTextAtSize(str, size);
    const bx = cx + size * 0.35;
    const by = o.start ? this.H - cy : this.H - cy - w / 2;
    this.page.drawText(str, { x: bx, y: by, size, font: f, color: this.col(o.color == null ? 0 : o.color), rotate: degrees(90) });
  }

  /**
   * Straight line. Options: lw (width), color (grey), dash (dash pattern), cap (line-cap style).
   */
  line(x1, y1, x2, y2, o = {}) {
    const opt = {
      start: { x: x1, y: this.H - y1 }, end: { x: x2, y: this.H - y2 },
      thickness: o.lw == null ? 0.6 : o.lw, color: this.col(o.color == null ? 0.5 : o.color),
    };
    if (o.dash) opt.dashArray = o.dash;
    if (o.cap) opt.lineCap = o.cap;
    this.page.drawLine(opt);
  }

  /**
   * Rectangle with optional fill / stroke (grey levels) and rounded corners (`r`). Draws nothing without fill or stroke.
   */
  rect(x, y, w, h, o = {}) {
    const { fill, stroke, lw = 0.6, r = 0, dash } = o;
    if (fill === undefined && stroke === undefined) return;
    if (r > 0) {
      const k = r * 0.5523;
      const p = `M ${r} 0 L ${w - r} 0 C ${w - r + k} 0 ${w} ${r - k} ${w} ${r} L ${w} ${h - r} ` +
        `C ${w} ${h - r + k} ${w - r + k} ${h} ${w - r} ${h} L ${r} ${h} C ${r - k} ${h} 0 ${h - r + k} 0 ${h - r} ` +
        `L 0 ${r} C 0 ${r - k} ${r - k} 0 ${r} 0 Z`;
      const opt = { x, y: this.H - y };
      if (fill !== undefined) opt.color = this.col(fill);
      if (stroke !== undefined) { opt.borderColor = this.col(stroke); opt.borderWidth = lw; if (dash) opt.borderDashArray = dash; }
      this.page.drawSvgPath(p, opt);
    } else {
      const opt = { x, y: this.H - y - h, width: w, height: h };
      if (fill !== undefined) opt.color = this.col(fill);
      if (stroke !== undefined) { opt.borderColor = this.col(stroke); opt.borderWidth = lw; if (dash) opt.borderDashArray = dash; }
      this.page.drawRectangle(opt);
    }
  }

  /** Circle centred on (cx, cy) with optional fill and/or stroke (grey levels). */
  circle(cx, cy, r, o = {}) {
    const { fill, stroke, lw = 0.6 } = o;
    if (fill === undefined && stroke === undefined) return;
    const opt = { x: cx, y: this.H - cy, size: r };
    if (fill !== undefined) opt.color = this.col(fill);
    if (stroke !== undefined) { opt.borderColor = this.col(stroke); opt.borderWidth = lw; }
    this.page.drawCircle(opt);
  }

  /** Marker of a special day: a circle or, if the user prefers, a square of about the same size. */
  mark(cx, cy, r, o = {}) {
    if (this.P.o.marker === 'square') this.rect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8, o);
    else this.circle(cx, cy, r, o);
  }

  /**
   * Stroked (unfilled) SVG path written in the same top-based coordinates as everything else; used for the smiley mouths.
   */
  path(d, o = {}) {
    this.page.drawSvgPath(d, { x: 0, y: this.H, borderColor: this.col(o.color == null ? 0.3 : o.color), borderWidth: o.lw || 0.7 });
  }

  /** Filled polygon from [[x, y], ...] points (small ornaments). */
  poly(points, fill) {
    const p = points.map((q, i) => `${i ? 'L' : 'M'} ${q[0]} ${q[1]}`).join(' ') + ' Z';
    this.page.drawSvgPath(p, { x: 0, y: this.H, color: this.col(fill) });
  }

  /**
   * Adds an invisible clickable area that jumps to page index `target` (an index into Planner.pages).
   * Uses a plain page destination ('Fit') that every supported reader understands. Does nothing for a missing
   * target, so callers never need to check whether a page exists.
   */
  link(x, y, w, h, target) {
    if (target == null || target < 0) return;
    const P = this.P;
    const ctx = P.doc.context;
    const ref = ctx.register(ctx.obj({
      Type: 'Annot', Subtype: 'Link',
      Rect: [x, this.H - y - h, x + w, this.H - y],
      Border: [0, 0, 0],
      Dest: [P.pageRefs[target], 'Fit'],
    }));
    this.page.node.addAnnot(ref);
  }
}

/* ------------------------------------------------------------------ */
/* Planner                                                             */
/* ------------------------------------------------------------------ */
class Planner {
  /** Builds a planner from validated options `o` and resolves to `{ bytes, samples }`. */
  static async build(o) {
    const P = new Planner(o);
    await P.init();
    return P.render();
  }

  /**
   * Derives the page size (swapped for landscape), the scale factor `s` and the parsed date range. Nothing is drawn here.
   */
  constructor(o) {
    this.o = o;
    this.lang = o.lang;
    this.L = I.STR[o.lang];
    this.T = THEMES[o.style];
    this.land = o.orientation === 'landscape';
    // W x H is the area the planner is laid out in: the screen minus the blank strips kept for a toolbar
    this.pageW = this.land ? o.device.h : o.device.w;
    this.pageH = this.land ? o.device.w : o.device.h;
    this.W = this.pageW - o.margins.left - o.margins.right;
    this.H = this.pageH - o.margins.top - o.margins.bottom;
    this.s = clamp(Math.min(this.W, this.H) / 447, 0.75, 1.3);
    // page margins: the user's or the automatic ones; a toolbar strip already provides white space on its side, so
    // its size is taken off that margin (down to a hairline gap)
    const auto = { top: 22, left: 22, bottom: 18, right: 22 };
    this.pm = {};
    Object.keys(auto).forEach((side) => {
      const v = o.pageMargins[side] ?? auto[side] * this.s;
      const bar = o.margins[side];
      this.pm[side] = bar ? Math.max(Math.min(v, 4 * this.s), v - bar) : v;
    });
    this.mt = this.pm.top;
    this.mb = this.pm.bottom;
    this.S = o.sections;
    this.weekStart = o.weekStart; // 0 Sunday, 1 Monday
    this.start = parseISO(o.startDate);
    this.end = parseISO(o.endDate);
    this.holCache = {};
  }

  /**
   * Creates the PDF document, embeds the three fonts of the chosen style and builds the page model.
   */
  async init() {
    this.doc = await PDFDocument.create();
    this.fonts = {};
    const [r, b, i] = this.T.fonts;
    this.fonts.r = await this.doc.embedFont(StandardFonts[r]);
    this.fonts.b = await this.doc.embedFont(StandardFonts[b]);
    this.fonts.i = await this.doc.embedFont(StandardFonts[i]);
    this.buildModel();
  }

  /** Heading of a page section: the user's own name, otherwise `fallback`. */
  sectName(page, key, fallback) { return this.o.layout[page].sections[key].name || fallback; }

  /**
   * Fraction of the page for every section of `page` that is switched on and passes `has`; the fractions add up
   * to 1. When nothing is left, `fallback` gets the whole page.
   */
  shares(page, has, fallback) {
    const list = Object.entries(this.o.layout[page].sections).filter(([k, v]) => v.on && (!has || has(k)));
    const sum = list.reduce((a, [, v]) => a + v.size, 0);
    if (!sum) return { [fallback]: 1 };
    return Object.fromEntries(list.map(([k, v]) => [k, v.size / sum]));
  }

  /**
   * Rectangles of the sections of a customised page inside the box (x, y, w, h), laid out from top to bottom in the
   * user's order. A full-width section is a row of its own; consecutive left / right sections share a row of two
   * columns (one column takes the whole width when the other side is empty). Sizes follow the sections' shares,
   * with a floor so none vanishes.
   */
  place(page, x, y, w, h, has, fallback) {
    const { sections, order } = this.o.layout[page];
    const parts = this.shares(page, has, fallback);
    const rows = [];
    order.filter((k) => parts[k]).forEach((k) => {
      const v = sections[k];
      const side = v.pos === 'auto' ? v.auto[this.land ? 1 : 0] : v.pos;
      if (side === 'full') { rows.push({ full: k }); return; }
      let row = rows[rows.length - 1];
      if (!row || row.full) rows.push(row = { left: [], right: [] });
      row[side].push(k);
    });
    const { s } = this;
    const gx = 12 * s, gy = 8 * s;
    const weight = (keys) => keys.reduce((a, k) => a + parts[k], 0);
    // lengths proportional to the weights, none shorter than `min` (or an equal share, if that is smaller)
    const split = (total, weights, gap, min) => {
      const free = total - (weights.length - 1) * gap;
      const m = Math.min(min, free / weights.length);
      const small = new Set();
      for (;;) {
        const rest = weights.reduce((a, v, i) => a + (small.has(i) ? 0 : v), 0);
        const len = weights.map((v, i) => (small.has(i) ? m : ((free - small.size * m) * v) / rest));
        const more = len.findIndex((l) => l < m - 0.01);
        if (more < 0) return len;
        small.add(more);
      }
    };
    const out = [];
    const stack = (keys, bx, by, bw, bh) => {
      const len = split(bh, keys.map((k) => parts[k]), gy, 30 * s);
      keys.forEach((k, i) => { out.push({ key: k, x: bx, y: by, w: bw, h: len[i] }); by += len[i] + gy; });
    };
    const columnsOf = (row) => [row.left, row.right].filter((col) => col.length);
    const keysOf = (row) => (row.full ? [row.full] : columnsOf(row).flat());
    const heights = split(h, rows.map((row) => weight(keysOf(row))), gy, 40 * s);
    let by = y;
    rows.forEach((row, i) => {
      if (row.full) stack([row.full], x, by, w, heights[i]);
      else {
        const columns = columnsOf(row);
        const widths = split(w, columns.map(weight), gx, w * 0.2);
        let bx = x;
        columns.forEach((col, j) => { stack(col, bx, by, widths[j], heights[i]); bx += widths[j] + gx; });
      }
      by += heights[i] + gy;
    });
    return out;
  }

  /** Draws a customised page: each placed section with its function from `draw`. */
  arrange(page, draw, x, y, w, h, has, fallback) {
    this.place(page, x, y, w, h, has, fallback).forEach((r) => draw[r.key](r.x, r.y, r.w, r.h));
  }

  /** Embedded pdf-lib font for a font key ('r' | 'b' | 'i'). */
  font(k) { return this.fonts[k]; }
  /**
   * Holiday on a date as `{ name, type }` (type 'h' = official holiday, 'o' = observance) or null. Tables are computed once per year and cached.
   */
  hol(y, m, d) {
    if (!this.holCache[y]) this.holCache[y] = holidaysFor(this.o.country, y, this.lang);
    return this.holCache[y][`${m}-${d}`] || null;
  }
  /**
   * True when the date is inside the user's start/end dates (days outside are greyed out and not linked).
   */
  inRange(y, m, d) { const t = Date.UTC(y, m, d); return t >= this.start.getTime() && t <= this.end.getTime(); }
  /** Splits a UTC Date into { y, m (0-based), d, w (weekday, 0 = Sunday) }. */
  isoParts(dt) { return { y: dt.getUTCFullYear(), m: dt.getUTCMonth(), d: dt.getUTCDate(), w: dt.getUTCDay() }; }

  /* ----------------------------- model ---------------------------- */
  /**
   * Decides which pages exist and in which order - nothing is drawn here.
   *  - works out the months, years, quarters and weeks touched by the date range
   *  - appends one descriptor per page to `this.pages` and stores each page's index in `this.idx`
   *  - builds the navigation tab list, the page margins, the "home" page and the live-preview sample pages
   * All pages are planned before any is drawn because links need the index of their target page.
   */
  buildModel() {
    const { S, o, start, end } = this;
    this.pages = [];
    const idx = this.idx = { year: {}, yearList: [], quarter: {}, quarterList: [], month: {}, week: [], day: {}, habit: {}, food: {}, foodDay: {}, weekOv: {}, habitOv: {}, foodOv: {}, budgetOv: {}, listOv: { goals: [], dump: [], todo: [], notes: [] }, foodList: [], budget: {}, goals: [], dump: [], todo: [], notes: [] };
    const add = (p) => { this.pages.push(p); return this.pages.length - 1; };

    // months / years / quarters touched by the range
    const sp = this.isoParts(start), ep = this.isoParts(end);
    this.months = [];
    for (let y = sp.y, m = sp.m; mkey(y, m) <= mkey(ep.y, ep.m);) {
      this.months.push({ y, m, key: mkey(y, m) });
      if (++m > 11) { m = 0; y++; }
    }
    this.firstKey = this.months[0].key;
    this.lastKey = this.months[this.months.length - 1].key;
    this.years = [...new Set(this.months.map((x) => x.y))];
    const qs = new Map();
    this.months.forEach((x) => { const q = Math.floor(x.m / 3); qs.set(`${x.y}-${q}`, { y: x.y, q }); });
    this.quarters = [...qs.values()];
    this.partial = !(sp.m === 0 && sp.d === 1 && ep.m === 11 && ep.d === 31);

    // weeks (week 1 = the week containing the start date)
    this.firstWeekStart = addDays(start, -((start.getUTCDay() - this.weekStart + 7) % 7));
    this.weeks = [];
    for (let ws = this.firstWeekStart; ws.getTime() <= end.getTime(); ws = addDays(ws, 7)) this.weeks.push(ws);

    // meeting types; weekly ones get a page for every such weekday in the range (numbered if there is none)
    this.meetTypes = (S.meetings ? o.meetings : []).map((m, g) => {
      const dates = [];
      if (o.meetingMode === 'weekly') {
        for (let dt = start; dt.getTime() <= end.getTime() && dates.length < 200; dt = addDays(dt, 1)) {
          if (dt.getUTCDay() === m.day) dates.push(dt);
        }
      }
      return { g, name: m.name, dates, weekly: dates.length > 0, count: dates.length || o.meetingPages, ov: {}, idxPages: [], pages: [] };
    });
    this.todoCount = o.todoNames.length ? o.todoNames.length : o.todoPages;

    if (o.cover) idx.cover = add({ t: 'cover' });
    if (S.contents) idx.contents = add({ t: 'contents' });
    // one "year at a glance" page per year in front of each section that has dated pages
    const overviews = (map, kind, g) => this.years.forEach((y) => { map[y] = add({ t: 'overview', kind, y, g }); });

    if (S.year) this.years.forEach((y) => { idx.year[y] = add({ t: 'year', y }); idx.yearList.push(idx.year[y]); });
    if (S.quarter) this.quarters.forEach((q) => { const p = add({ t: 'quarter', ...q }); idx.quarter[`${q.y}-${q.q}`] = p; idx.quarterList.push(p); });
    if (S.month) this.months.forEach((mo) => { idx.month[mo.key] = add({ t: 'month', ...mo }); });
    if (S.week) overviews(idx.weekOv, 'week');
    if (S.week) this.weeks.forEach((w, i) => { idx.week[i] = add({ t: 'week', i }); });
    if (S.day) {
      for (let dt = start; dt.getTime() <= end.getTime(); dt = addDays(dt, 1)) {
        const p = this.isoParts(dt);
        idx.day[dkey(p.y, p.m, p.d)] = add({ t: 'day', y: p.y, m: p.m, d: p.d });
      }
    }
    if (S.habits) overviews(idx.habitOv, 'habits');
    if (S.habits) this.months.forEach((mo) => { idx.habit[mo.key] = add({ t: 'habit', ...mo }); });
    if (S.food) {
      overviews(idx.foodOv, 'food');
      // each day is a block of 4 one-line rows (breakfast / lunch / dinner / extra)
      const fs = this.s;
      const est = this.H - this.mt - 70 * fs - this.mb - 6 * fs;
      this.foodCols = this.land ? 2 : 1;
      this.foodPerCol = Math.max(2, Math.floor(est / (4 * 15 * fs)));
      const perPage = this.foodCols * this.foodPerCol;
      this.months.forEach((mo) => {
        const n = daysIn(mo.y, mo.m);
        const pages = Math.ceil(n / perPage);
        let d = 1;
        for (let k = 0; k < pages; k++) {
          const len = Math.floor(n / pages) + (k < n % pages ? 1 : 0);
          const p = add({ t: 'food', ...mo, k, d0: d, d1: d + len - 1 });
          idx.food[`${mo.key}-${k}`] = p; idx.foodList.push(p);
          for (let j = 0; j < len; j++) idx.foodDay[dkey(mo.y, mo.m, d + j)] = p;
          d += len;
        }
      });
    }
    if (S.budget) overviews(idx.budgetOv, 'budget');
    if (S.budget) this.months.forEach((mo) => { idx.budget[mo.key] = add({ t: 'budget', ...mo }); });
    // sections made of numbered pages get overview pages in front, one button per page (pointless for one page)
    this.listPer = {};
    const listOverview = (kind, count, named, extra) => {
      if (count < 2) return;
      const cols = named ? (this.land ? 3 : 2) : (this.land ? 6 : 4);
      const rows = Math.max(3, Math.floor((this.H - 100 * this.s) / (62 * this.s)));
      const per = cols * rows;
      this.listPer[kind] = { cols, rows, per, count };
      for (let k = 0; k < Math.ceil(count / per); k++) idx.listOv[kind].push(add({ t: 'list', kind, k, ...extra }));
    };

    if (S.goals) listOverview('goals', o.goalsPages);
    if (S.goals) for (let i = 0; i < o.goalsPages; i++) idx.goals[i] = add({ t: 'goals', i });
    if (S.braindump) listOverview('dump', o.braindumpPages);
    if (S.braindump) for (let i = 0; i < o.braindumpPages; i++) idx.dump[i] = add({ t: 'dump', i });
    if (S.todo) listOverview('todo', this.todoCount, o.todoNames.length > 0);
    if (S.todo) for (let i = 0; i < this.todoCount; i++) idx.todo[i] = add({ t: 'todo', i });
    this.meetByDay = {};
    if (S.meetings) {
      // several types: a menu page in front leads to each of them
      if (this.meetTypes.length > 1) idx.meetMenu = add({ t: 'meetMenu' });
      this.meetRowsPer = Math.max(8, Math.floor((this.H - 120 * this.s) / (20 * this.s)));
      this.meetTypes.forEach((mt) => {
        const { g } = mt;
        idx.listOv[`meet${g}`] = [];
        if (mt.weekly) overviews(mt.ov, 'meet', g);
        else listOverview(`meet${g}`, mt.count, false, { base: 'meet', g });
        for (let k = 0; k < Math.ceil(mt.count / this.meetRowsPer); k++) mt.idxPages.push(add({ t: 'meetIdx', g, k }));
        for (let i = 0; i < mt.count; i++) mt.pages.push(add({ t: 'meet', g, i }));
        mt.dates.forEach((dt, i) => {
          const p = this.isoParts(dt);
          (this.meetByDay[dkey(p.y, p.m, p.d)] ||= []).push(mt.pages[i]);
        });
      });
    }
    if (S.notes) listOverview('notes', o.notesPages);
    if (S.notes) for (let i = 0; i < o.notesPages; i++) idx.notes[i] = add({ t: 'notes', i });
    if (this.pages.length > MAX_PAGES) throw new InputError(`These settings would create ${this.pages.length} pages. The maximum is ${MAX_PAGES}; shorten the date range or reduce the page counts.`);

    // navigation tabs
    const Ls = this.L;
    // one entry per section; the side tabs and the contents page both follow the user's order
    const found = {};
    const first = (kind, page) => (idx.listOv[kind].length ? idx.listOv[kind][0] : page);
    const group = (k, key, label, name, target) => { if (target != null) found[k] = [{ key, label, name, target }]; };
    const y0 = this.years[0];
    group('contents', 'contents', Ls.tabContents, Ls.contents, idx.contents);
    group('year', 'year', this.partial ? Ls.overview : Ls.year, this.partial ? Ls.overview : Ls.year, idx.yearList[0]);
    group('quarter', 'quarter', Ls.tabQuarter, Ls.quarter, idx.quarterList[0]);
    const monthTabs = [];
    if (this.months.length <= 12) {
      this.months.forEach((mo) => { const t = this.monthTarget(mo.key); if (t != null) monthTabs.push({ key: 'm' + mo.key, label: I.MONTHS_SHORT[this.lang][mo.m], target: t }); });
    } else {
      this.years.forEach((y) => {
        const first = this.months.find((x) => x.y === y);
        const t = this.monthTarget(first.key);
        if (t != null) monthTabs.push({ key: 'y' + y, label: String(y), target: t });
      });
    }
    if (monthTabs.length) found.months = monthTabs;
    group('week', 'week', Ls.tabWeek, Ls.weeks, idx.weekOv[y0]);
    group('todo', 'todo', Ls.tabTodo, Ls.todo, first('todo', idx.todo[0]));
    group('habits', 'habits', Ls.tabHabits, Ls.habits, idx.habitOv[y0]);
    group('food', 'food', Ls.tabFood, Ls.foodLog, idx.foodOv[y0]);
    group('budget', 'budget', Ls.tabBudget, Ls.budget, idx.budgetOv[y0]);
    group('goals', 'goals', Ls.tabGoals, Ls.goals, first('goals', idx.goals[0]));
    group('braindump', 'dump', Ls.tabDump, Ls.brainDump, first('dump', idx.dump[0]));
    group('meetings', 'meet', Ls.tabMeet, Ls.meetings, idx.meetMenu != null ? idx.meetMenu : this.meetHome(this.meetTypes[0]));
    group('notes', 'notes', Ls.tabNotes, Ls.notes, first('notes', idx.notes[0]));
    const tabs = o.tabOrder.filter((k) => !o.tabHidden.includes(k)).flatMap((k) => found[k] || []);
    // contents buttons: the months collapse into one, and the day pages get their own button
    const fp = this.isoParts(start);
    this.contents = o.tabOrder.flatMap((k) => {
      if (k === 'contents') return [];
      if (k !== 'months') return found[k] || [];
      const list = [];
      if (S.month) list.push({ name: Ls.month, target: idx.month[this.firstKey] });
      if (S.day) list.push({ name: Ls.day, target: idx.day[dkey(fp.y, fp.m, fp.d)] });
      return list;
    });
    this.tabs = tabs;

    // page margins
    const s = this.s;
    this.tabW = tabs.length ? 17 * s : 0;
    const left = o.tabSide === 'left' && tabs.length > 0;
    // on the side with the tabs, the margin is the gap between the tabs and the content
    this.xL = left ? this.tabW + (o.pageMargins.left ?? 10 * s) : this.pm.left;
    this.xR = tabs.length && !left ? this.W - this.tabW - (o.pageMargins.right ?? 10 * s) : this.W - this.pm.right;
    this.bottom = this.H - this.mb;

    const mt0 = this.monthTarget(this.firstKey);
    this.home = idx.contents != null ? idx.contents : (idx.yearList.length ? idx.yearList[0] : (mt0 != null ? mt0 : 0));
    if (idx.cover != null && this.home === idx.cover && this.pages.length > 1) this.home = 1;

    // sample pages used by the live preview
    const fd = this.isoParts(start);
    const mt0t = this.meetTypes[0];
    const fq = `${this.quarters[0].y}-${this.quarters[0].q}`;
    const sm = [['cover', idx.cover], ['contents', idx.contents], ['weekov', idx.weekOv[this.years[0]]], ['habitsov', idx.habitOv[this.years[0]]],
      ['foodov', idx.foodOv[this.years[0]]], ['budgetov', idx.budgetOv[this.years[0]]], ['meetmenu', idx.meetMenu], ['meetov', mt0t && (mt0t.weekly ? mt0t.ov[this.years[0]] : idx.listOv.meet0[0])],
      ['goalsov', idx.listOv.goals[0]], ['dumpov', idx.listOv.dump[0]], ['todoov', idx.listOv.todo[0]], ['notesov', idx.listOv.notes[0]], ['year', idx.yearList[0]], ['quarter', idx.quarter[fq]], ['month', idx.month[this.firstKey]],
      ['week', idx.week[0]], ['day', idx.day[dkey(fd.y, fd.m, fd.d)]], ['habits', idx.habit[this.firstKey]], ['food', idx.foodList[0]], ['budget', idx.budget[this.firstKey]],
      ['todo', idx.todo[0]], ['goals', idx.goals[0]], ['braindump', idx.dump[0]], ['meetings', mt0t && mt0t.idxPages[0]], ['meeting', mt0t && mt0t.pages[0]], ['notes', idx.notes[0]]];
    this.samples = sm.filter((x) => x[1] != null).map(([key, page]) => ({ key, page }));
  }

  /**
   * Index of the planner week containing `dt` (week 1 = the week that contains the start date).
   */
  weekIdxOf(dt) { return Math.floor((dt.getTime() - this.firstWeekStart.getTime()) / (7 * DAY_MS)); }

  /** First day of month `mo` that lies inside the date range, as a Date. */
  firstDayIn(mo) {
    const first = utc(mo.y, mo.m, 1);
    return first.getTime() < this.start.getTime() ? this.start : first;
  }

  /**
   * Page a month tab/button should open: the month page if it exists, otherwise the first week page, otherwise
   * the first day page of that month (null when none of those pages were selected).
   */
  monthTarget(key) {
    const idx = this.idx;
    if (idx.month[key] != null) return idx.month[key];
    const mo = this.months.find((x) => x.key === key);
    if (!mo) return null;
    const fd = this.firstDayIn(mo);
    const wi = this.weekIdxOf(fd);
    if (idx.week[wi] != null) return idx.week[wi];
    const p = this.isoParts(fd);
    return idx.day[dkey(p.y, p.m, p.d)] != null ? idx.day[dkey(p.y, p.m, p.d)] : null;
  }

  /**
   * Key of the tab to highlight for a date: 'm<monthKey>' per month, or 'y<year>' when the range spans more than 12 months.
   */
  tabKeyFor(y, m) {
    const k = clamp(mkey(y, m), this.firstKey, this.lastKey);
    if (this.months.length <= 12) return 'm' + k;
    return 'y' + Math.floor(k / 12);
  }

  /** Start - end dates as readable text in the planner language. */
  rangeText() { return I.rangeText(this.lang, this.start, this.end); }

  /* ---------------------------- rendering ------------------------- */
  /**
   * Creates every blank page first (so links can point anywhere), draws each page with its p* method, adds the
   * PDF outline and returns the bytes. In preview mode only the sample pages are drawn.
   */
  async render() {
    const { doc } = this;
    doc.setTitle(`Planner ${this.o.startDate} - ${this.o.endDate}`);
    doc.setCreator('E-Ink Planner Generator');
    doc.setProducer('E-Ink Planner Generator (pdf-lib)');
    const pdfPages = this.pages.map(() => doc.addPage([this.pageW, this.pageH]));
    // moving the page origin shifts everything drawn (links included) clear of the blank strips
    const { left, bottom } = this.o.margins;
    pdfPages.forEach((p) => p.setMediaBox(-left, -bottom, this.pageW, this.pageH));
    this.pageRefs = pdfPages.map((p) => p.ref);

    const only = this.o.preview ? new Set(this.samples.map((x) => x.page)) : null;
    this.pages.forEach((pg, i) => {
      if (only && !only.has(i)) return;
      const c = new Canvas(this, pdfPages[i]);
      this.self = i;
      switch (pg.t) {
        case 'cover': this.pCover(c); break;
        case 'contents': this.pContents(c); break;
        case 'overview': this.pOverview(c, pg); break;
        case 'list': this.pList(c, pg); break;
        case 'year': this.pYear(c, pg); break;
        case 'quarter': this.pQuarter(c, pg); break;
        case 'month': this.pMonth(c, pg); break;
        case 'week': this.pWeek(c, pg); break;
        case 'day': this.pDay(c, pg); break;
        case 'habit': this.pHabit(c, pg); break;
        case 'food': this.pFood(c, pg); break;
        case 'budget': this.pBudget(c, pg); break;
        case 'goals': this.pGoals(c, pg); break;
        case 'dump': this.pDump(c, pg); break;
        case 'todo': this.pTodo(c, pg); break;
        case 'meetIdx': this.pMeetIndex(c, pg); break;
        case 'meet': this.pMeeting(c, pg); break;
        case 'meetMenu': this.pMeetMenu(c); break;
        case 'notes': this.pNotes(c, pg); break;
      }
    });
    if (!this.o.preview) this.outline();
    const estimate = this.o.preview ? this.estimate(pdfPages) : null;
    return { bytes: await doc.save(), samples: this.samples, estimate };
  }

  /**
   * Page count of the full planner and its approximate size, worked out from the drawn sample pages: each page is
   * assumed to weigh as much as the sample of its type (compressed drawing plus a fixed cost per link).
   */
  estimate(pdfPages) {
    const typeOf = (pg) => pg.t + (pg.base || pg.kind || '');
    const weight = {};
    this.samples.forEach(({ page }) => {
      const node = pdfPages[page].node;
      const contents = node.Contents();
      let bytes = 0;
      for (let i = 0; contents && i < contents.size(); i++) bytes += contents.lookup(i).getContentsSize();
      const annots = node.Annots();
      weight[typeOf(this.pages[page])] = PAGE_BYTES + bytes + (annots ? annots.size() * LINK_BYTES : 0);
    });
    const known = Object.values(weight);
    const average = known.reduce((a, b) => a + b, 0) / (known.length || 1);
    const size = this.pages.reduce((a, pg) => a + (weight[typeOf(pg)] || average), 3000);
    return { pages: this.pages.length, bytes: Math.round(size) };
  }

  /** Adds the PDF bookmarks (outline) that e-ink readers show as a table of contents. */
  outline() {
    const { doc, idx, L } = this;
    const items = [];
    if (idx.cover != null) items.push([L.cover, idx.cover]);
    if (idx.contents != null) items.push([L.contents, idx.contents]);
    this.years.forEach((y) => { if (idx.year[y] != null) items.push([(this.partial ? L.overview : L.year) + ' ' + y, idx.year[y]]); });
    idx.quarterList.forEach((p, i) => { items.push([`${L.qShort}${this.quarters[i].q + 1} ${this.quarters[i].y}`, p]); });
    this.months.forEach((mo) => { const t = this.monthTarget(mo.key); if (t != null) items.push([`${I.MONTHS[this.lang][mo.m]} ${mo.y}`, t]); });
    if (idx.week.length) items.push([L.weeks, idx.weekOv[this.years[0]]]);
    const first = (kind, page) => (idx.listOv[kind].length ? idx.listOv[kind][0] : page);
    if (idx.todo.length) items.push([L.todo, first('todo', idx.todo[0])]);
    if (this.S.habits) items.push([L.habits, idx.habitOv[this.years[0]]]);
    if (idx.foodList.length) items.push([L.foodLog, idx.foodOv[this.years[0]]]);
    if (this.S.budget) items.push([L.budget, idx.budgetOv[this.years[0]]]);
    if (idx.goals.length) items.push([L.goals, first('goals', idx.goals[0])]);
    if (idx.dump.length) items.push([L.brainDump, first('dump', idx.dump[0])]);
    if (idx.meetMenu != null) {
      items.push([L.meetings, idx.meetMenu]);
      this.meetTypes.forEach((mt) => items.push([this.meetTitle(mt), this.meetHome(mt)]));
    } else if (this.meetTypes.length) items.push([L.meetings, this.meetTypes[0].idxPages[0]]);
    if (idx.notes.length) items.push([L.notes, first('notes', idx.notes[0])]);
    if (!items.length) return;
    const ctx = doc.context;
    const root = ctx.nextRef();
    const refs = items.map(() => ctx.nextRef());
    items.forEach(([title, page], i) => {
      const d = { Title: PDFHexString.fromText(title), Parent: root, Dest: [this.pageRefs[page], 'Fit'] };
      if (i > 0) d.Prev = refs[i - 1];
      if (i < items.length - 1) d.Next = refs[i + 1];
      ctx.assign(refs[i], ctx.obj(d));
    });
    ctx.assign(root, ctx.obj({ Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: items.length }));
    doc.catalog.set(PDFName.of('Outlines'), root);
  }

  /* ------------------------ shared components --------------------- */
  /**
   * Draws the page title area in the chosen style plus the navigation tabs. Returns the y where page content can start.
   */
  header(c, title, sub, activeKey) {
    const { s, T, xL, xR, mt } = this;
    const style = this.o.style;
    const cw = xR - xL;
    title = I.cap(title);
    let y;
    if (style === 'simple') {
      const sw = sub ? c.width(sub, 'r', 9 * s) : 0;
      c.text(title, xL, mt + 16 * s, { font: 'b', size: 19 * s, maxW: cw - sw - 12 * s });
      c.text(sub, xR, mt + 16 * s, { size: 9 * s, align: 'right', color: 0.35 });
      c.line(xL, mt + 23 * s, xR, mt + 23 * s, { lw: 1.1, color: 0 });
      y = mt + 30 * s;
    } else if (style === 'elegant') {
      const cx = (xL + xR) / 2;
      c.text(title, cx, mt + 18 * s, { size: 23 * s, align: 'center', maxW: cw });
      c.text(sub, cx, mt + 30 * s, { font: 'i', size: 10 * s, align: 'center', color: 0.3, maxW: cw });
      const ry = mt + 40 * s;
      c.line(xL, ry, xR, ry, { lw: 0.9, color: 0.1 });
      c.line(xL, ry + 2.4 * s, xR, ry + 2.4 * s, { lw: 0.35, color: 0.3 });
      c.rect(cx - 9 * s, ry - 4 * s, 18 * s, 10 * s, { fill: 1 });
      const dy = ry + 1.2 * s, r = 3.6 * s;
      c.poly([[cx, dy - r], [cx + r, dy], [cx, dy + r], [cx - r, dy]], 0.1);
      y = mt + 50 * s;
    } else {
      c.rect(xL, mt, cw, 30 * s, { fill: T.dark, r: T.radius * s });
      const sw = sub ? c.width(sub, 'r', 9 * s) : 0;
      c.text(title, xL + 10 * s, mt + 20 * s, { font: 'b', size: 16 * s, color: 1, maxW: cw - sw - 30 * s });
      c.text(sub, xR - 10 * s, mt + 19.5 * s, { size: 9 * s, align: 'right', color: 0.85 });
      y = mt + 38 * s;
    }
    this.drawTabs(c, activeKey);
    return y;
  }

  /**
   * Draws the tab strip on the left or right edge. Every tab links to its section; the tab for the current page (`activeKey`) is highlighted.
   */
  drawTabs(c, activeKey) {
    const { tabs, s, T, W, H } = this;
    if (!tabs.length) return;
    const tw = this.tabW;
    const y0 = this.mt * 0.7, y1 = H - this.mb * 0.7;
    const th = (y1 - y0) / tabs.length;
    const left = this.o.tabSide === 'left';
    const x = left ? -2 : W - tw;
    tabs.forEach((t, i) => {
      const y = y0 + i * th;
      const active = t.key === activeKey;
      c.rect(x, y + 0.6 * s, tw + 2, th - 1.2 * s, { fill: active ? T.dark : 0.95, stroke: active ? T.dark : 0.45, lw: 0.5, r: T.radius ? 3 * s : 0 });
      c.vtext(t.label, left ? tw / 2 : x + tw / 2, y + th / 2, { size: 6.6 * s, font: active ? 'b' : 'r', color: active ? 1 : 0.1, maxW: th - 5 * s });
      c.link(x, y, tw, th, t.target);
    });
  }

  /**
   * Row of small link buttons (previous/next, Month, Home, ...) aligned right, with optional text on the left
   * (e.g. the holiday name). Buttons without a target, or pointing at the current page, are skipped.
   * Returns the y below the row.
   */
  nav(c, y, items, leftText, leftKind) {
    const { s, T, xL, xR } = this;
    const h = 12.5 * s, size = 7 * s;
    items = items.filter((it) => it && it.target != null && it.target !== this.self);
    let x = xR;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      const w = Math.max(h * 1.2, c.width(it.label, 'b', size) + 10 * s);
      x -= w;
      c.rect(x, y, w, h, { fill: this.o.style === 'modern' ? 0.93 : 1, stroke: T.grid, lw: 0.6, r: T.radius * 0.6 * s });
      c.text(it.label, x + w / 2, y + h / 2 + size * 0.35, { font: 'b', size, align: 'center' });
      c.link(x, y, w, h, it.target);
      x -= 4 * s;
    }
    if (leftText) {
      let tx = xL;
      if (leftKind) {
        c.mark(xL + 3 * s, y + h / 2, 3 * s, leftKind === 'h' ? { fill: 0.1 } : { stroke: 0.1, lw: 0.8 });
        tx += 9 * s;
      }
      c.text(leftText, tx, y + h / 2 + 3 * s, { font: 'i', size: 8 * s, color: 0.15, maxW: x - tx - 4 * s, minSize: 5 * s });
    }
    return y + h + 7 * s;
  }

  /**
   * Section caption with a rule, drawn in the current style (upper-case, italic or pill). Returns the y below it.
   */
  label(c, text, x, y, w) {
    const { s, T } = this;
    const style = this.o.style;
    // headings can be user-defined, so they are clipped to the section width
    if (style === 'simple') {
      c.text(c.clip(text.toUpperCase(), 'b', 7.2 * s, w), x, y + 8 * s, { font: 'b', size: 7.2 * s, color: 0.1 });
      c.line(x, y + 11 * s, x + w, y + 11 * s, { lw: 0.7, color: 0.3 });
      return y + 14 * s;
    }
    if (style === 'elegant') {
      c.text(c.clip(text, 'i', 10 * s, w), x, y + 9 * s, { font: 'i', size: 10 * s, color: 0.1 });
      c.line(x, y + 12 * s, x + w, y + 12 * s, { lw: 0.5, color: 0.3 });
      return y + 15 * s;
    }
    text = c.clip(text, 'b', 7 * s, w - 12 * s);
    const tw = c.width(text, 'b', 7 * s) + 12 * s;
    c.rect(x, y, tw, 11 * s, { fill: T.dark, r: 5.5 * s });
    c.text(text, x + 6 * s, y + 8 * s, { font: 'b', size: 7 * s, color: 1 });
    c.line(x + tw + 3 * s, y + 5.5 * s, x + w, y + 5.5 * s, { lw: 0.6, color: T.faint - 0.1 });
    return y + 15 * s;
  }

  /** Rectangle in the current style (corner radius and line width). */
  box(c, x, y, w, h, o = {}) {
    const { T, s } = this;
    c.rect(x, y, w, h, { fill: o.fill, stroke: o.stroke == null ? T.grid : o.stroke, lw: T.lw, r: T.radius * s });
  }

  /** Horizontal writing lines every `gap` points between yTop and yBottom. */
  ruled(c, x0, x1, yTop, yBottom, gap) {
    for (let y = yTop + gap; y <= yBottom + 0.1; y += gap) c.line(x0, y, x1, y, { lw: 0.5, color: this.T.faint });
  }

  /** Rows with a checkbox and a write-in line; `due` reserves a right-hand column for a date. */
  checkRows(c, x0, x1, yTop, yBottom, gap, due) {
    const { s, T } = this;
    const bs = 7 * s;
    for (let y = yTop + gap; y <= yBottom + 0.1; y += gap) {
      c.rect(x0, y - bs - 1 * s, bs, bs, { stroke: T.grid, lw: 0.7, r: T.radius ? 1.5 * s : 0 });
      c.line(x0 + bs + 4 * s, y, x1 - (due || 0), y, { lw: 0.5, color: T.faint });
      if (due) c.line(x1 - due + 6 * s, y, x1, y, { lw: 0.5, color: T.faint });
    }
  }

  /**
   * Day number centred on cx: official holidays get a filled circle with white text, observances an outlined circle.
   */
  dayNum(c, num, cx, by, size, kind, fk) {
    const r = size * 0.82;
    if (kind === 'h') {
      c.mark(cx, by - size * 0.35, r, { fill: 0.1 });
      c.text(String(num), cx, by, { font: fk || 'b', size, align: 'center', color: 1 });
    } else {
      if (kind === 'o') c.mark(cx, by - size * 0.35, r, { stroke: 0.15, lw: 0.9 });
      c.text(String(num), cx, by, { font: fk || 'r', size, align: 'center' });
    }
  }

  /**
   * Small key that explains the holiday / observance circles (only when a holiday country is selected).
   */
  legend(c, x, y) {
    if (this.o.country === 'none') return;
    const { s } = this;
    const L = this.L;
    const size = 7 * s;
    c.mark(x + 4 * s, y + 0.2 * s, size * 0.55, { fill: 0.1 });
    c.text(L.holiday, x + 11 * s, y + 3 * s, { size, color: 0.2 });
    const x2 = x + 14 * s + c.width(L.holiday, 'r', size) + 8 * s;
    c.mark(x2 + 4 * s, y + 0.2 * s, size * 0.55, { stroke: 0.15, lw: 0.9 });
    c.text(L.observance, x2 + 11 * s, y + 3 * s, { size, color: 0.2 });
  }

  /** Background for note pages: 'lined', 'dotted', 'grid' or 'blank'. */
  paper(c, type, x0, y0, x1, y1) {
    const { s, T } = this;
    const own = this.o.paperSpacing;
    if (type === 'lined') this.ruled(c, x0, x1, y0, y1, own || 15 * s);
    else if (type === 'grid') {
      const g = own || 13 * s;
      for (let y = y0; y <= y1 + 0.1; y += g) c.line(x0, y, x1, y, { lw: 0.4, color: T.faint });
      for (let x = x0; x <= x1 + 0.1; x += g) c.line(x, y0, x, y1, { lw: 0.4, color: T.faint });
    } else if (type === 'dotted') {
      const g = own || 13 * s;
      for (let y = y0; y <= y1 + 0.1; y += g) {
        c.line(x0, y, x1, y, { lw: 1.1, color: 0.55, dash: [0.01, g - 0.01], cap: LineCapStyle.Round });
      }
    }
  }

  /**
   * Compact month calendar inside the given box. Day numbers link to day pages; days outside the date range are greyed.
   */
  miniMonth(c, x, y, w, h, yy, mm, maxSize, o = {}) {
    const dayTarget = o.dayTarget || ((d) => this.idx.day[dkey(yy, mm, d)]);
    const { s, T, lang } = this;
    const titleH = 13 * s, wdH = 9 * s;
    const rowH = (h - titleH - wdH) / 6;
    const colW = w / 7;
    const size = Math.min(maxSize || 7.6 * s, rowH * 0.66, colW * 0.62);
    c.text(I.MONTHS[lang][mm], x + 1 * s, y + 9 * s, { font: 'b', size: 9 * s });
    c.line(x, y + 11.5 * s, x + w, y + 11.5 * s, { lw: 0.6, color: T.grid });
    c.link(x, y, w, 12 * s, o.titleTarget !== undefined ? o.titleTarget : this.monthTarget(mkey(yy, mm)));
    for (let k = 0; k < 7; k++) {
      const wd = (this.weekStart + k) % 7;
      c.text(I.INITIALS[lang][wd], x + k * colW + colW / 2, y + titleH + wdH - 2 * s, { size: size * 0.85, align: 'center', color: 0.4, font: 'b' });
    }
    const off = (utc(yy, mm, 1).getUTCDay() - this.weekStart + 7) % 7;
    const n = daysIn(yy, mm);
    if (this.o.weekends) {
      for (let k = 0; k < 7; k++) {
        const wd = (this.weekStart + k) % 7;
        if (wd === 0 || wd === 6) c.rect(x + k * colW, y + titleH + wdH, colW, Math.ceil((off + n) / 7) * rowH, { fill: T.shade });
      }
    }
    for (let d = 1; d <= n; d++) {
      const p = off + d - 1;
      const col = p % 7, row = Math.floor(p / 7);
      const nx = x + col * colW + colW / 2;
      const ty = y + titleH + wdH + row * rowH;
      const base = ty + rowH / 2 + size * 0.35;
      if (this.inRange(yy, mm, d)) {
        const hl = this.hol(yy, mm, d);
        this.dayNum(c, d, nx, base, size, hl && hl.type);
        c.link(x + col * colW, ty, colW, rowH, dayTarget(d));
        if (d === o.current) c.rect(x + col * colW, ty, colW, rowH, { stroke: 0, lw: 1.4 });
      } else {
        c.text(String(d), nx, base, { size, align: 'center', color: 0.68 });
      }
    }
  }

  /* ------------------------------ pages --------------------------- */
  /** Cover page (layout depends on the style) with the optional 'Open planner' link. */
  pCover(c) {
    const { s, W, H, T, L } = this;
    const o = this.o, style = o.style;
    const m = 22 * s * 1.3; // the cover keeps its own, fixed margins
    const title = I.cap(o.coverTitle || L.plannerWord);
    const sub = o.coverSubtitle;
    const cw = W - 2 * m;
    const sy = this.start.getUTCFullYear(), ey = this.end.getUTCFullYear();
    const big = sy === ey ? String(sy) : `${sy}-${ey}`;
    const range = this.partial ? this.rangeText() : '';
    const bigSize = (sy === ey ? 100 : 72) * s;
    if (style === 'simple') {
      const y = H * 0.44;
      c.text(big, m, y, { font: 'b', size: bigSize, maxW: cw });
      c.line(m, y + 16 * s, W - m, y + 16 * s, { lw: 4, color: 0 });
      c.text(title, m, y + 50 * s, { size: 24 * s, maxW: cw });
      c.text(sub, m, y + 72 * s, { size: 12 * s, color: 0.35, maxW: cw });
      c.text(range, m, y + 90 * s, { size: 9 * s, color: 0.45, maxW: cw });
    } else if (style === 'elegant') {
      c.rect(m * 0.6, m * 0.6, W - 1.2 * m, H - 1.2 * m, { stroke: 0.1, lw: 1.6 });
      c.rect(m * 0.6 + 5 * s, m * 0.6 + 5 * s, W - 1.2 * m - 10 * s, H - 1.2 * m - 10 * s, { stroke: 0.3, lw: 0.5 });
      const cx = W / 2, y = H * 0.44;
      c.text(big, cx, y, { size: bigSize * 0.86, align: 'center', maxW: cw - 20 * s });
      c.line(cx - 70 * s, y + 20 * s, cx + 70 * s, y + 20 * s, { lw: 0.8, color: 0.1 });
      const r = 4.5 * s;
      c.rect(cx - 10 * s, y + 13 * s, 20 * s, 14 * s, { fill: 1 });
      c.poly([[cx, y + 20 * s - r], [cx + r, y + 20 * s], [cx, y + 20 * s + r], [cx - r, y + 20 * s]], 0.1);
      c.text(title, cx, y + 56 * s, { font: 'i', size: 24 * s, align: 'center', maxW: cw - 20 * s });
      c.text(sub, cx, y + 78 * s, { size: 12 * s, align: 'center', color: 0.3, maxW: cw - 20 * s });
      c.text(range, cx, y + 96 * s, { font: 'i', size: 9 * s, align: 'center', color: 0.4, maxW: cw - 20 * s });
    } else {
      const bh = H * 0.56;
      c.rect(m * 0.7, m * 0.7, W - 1.4 * m, bh, { fill: T.dark, r: 14 * s });
      c.text(big, m * 0.7 + 18 * s, m * 0.7 + bh - 22 * s, { font: 'b', size: bigSize * 0.88, color: 1, maxW: W - 1.4 * m - 30 * s });
      c.text(title, m * 0.7 + 4 * s, m * 0.7 + bh + 40 * s, { font: 'b', size: 26 * s, maxW: cw });
      c.text(sub, m * 0.7 + 4 * s, m * 0.7 + bh + 60 * s, { size: 12 * s, color: 0.4, maxW: cw });
      c.text(range, m * 0.7 + 4 * s, m * 0.7 + bh + 76 * s, { size: 9 * s, color: 0.5, maxW: cw });
    }
    if (o.coverButton && this.home !== this.self) {
      const label = L.open, size = 9 * s;
      const w = c.width(label, 'b', size) + 28 * s, h = 20 * s, x = (W - w) / 2, y = H - m - h;
      c.rect(x, y, w, h, { fill: style === 'modern' ? T.dark : 1, stroke: style === 'modern' ? T.dark : 0.1, lw: 1, r: style === 'modern' ? h / 2 : 0 });
      c.text(label, W / 2, y + h / 2 + size * 0.35, { font: 'b', size, align: 'center', color: style === 'modern' ? 1 : 0 });
      c.link(x, y, w, h, this.home);
    }
  }

  /**
   * Year page (an 'overview' for partial ranges): a grid of mini calendars, 3x4 in portrait and 4x3 in landscape.
   */
  pYear(c, pg) {
    const { s, L, xL, xR, idx } = this;
    const ms = this.months.filter((x) => x.y === pg.y);
    const sub = this.partial ? this.rangeText() : L.yearOverview;
    const y = this.header(c, String(pg.y), sub, 'year');
    const i0 = idx.yearList.indexOf(this.self);
    const y2 = this.nav(c, y, [
      { label: '<', target: idx.yearList[i0 - 1] },
      { label: '>', target: idx.yearList[i0 + 1] },
    ]);
    const cw = xR - xL;
    const { used, availH, legendH } = this.yearGrid(c, ms, y2);
    if (availH - used > 70 * s) {
      const ny = y2 + used + 4 * s;
      const ly = this.label(c, L.notes, xL, ny, cw);
      this.ruled(c, xL, xR, ly - 6 * s, this.bottom - legendH, 15 * s);
    }
    this.legend(c, xL, this.bottom - 2 * s);
  }

  /** Mini calendars of the months `ms` from `y2` down; `opts(month)` can redirect their links. */
  yearGrid(c, ms, y2, opts) {
    const { s, xL, xR } = this;
    const cw = xR - xL;
    const legendH = this.o.country !== 'none' ? 14 * s : 0;
    const gapX = 10 * s, gapY = 6 * s;
    const cols = this.land ? 4 : 3;
    const fullRows = Math.ceil(12 / cols);
    const rows = Math.ceil(ms.length / cols);
    const cellW = (cw - (cols - 1) * gapX) / cols;
    const availH = this.bottom - y2 - legendH;
    const cellH = Math.min((availH - (rows - 1) * gapY) / rows, ((availH - (fullRows - 1) * gapY) / fullRows) * 1.5);
    ms.forEach((mo, i) => {
      const cx = xL + (i % cols) * (cellW + gapX);
      const cy = y2 + Math.floor(i / cols) * (cellH + gapY);
      this.miniMonth(c, cx, cy, cellW, cellH, mo.y, mo.m, undefined, opts && opts(mo));
    });
    return { used: rows * (cellH + gapY), availH, legendH };
  }

  /** Big buttons for every section, right after the cover. */
  pContents(c) {
    const { s, T, L, xL, xR } = this;
    const y = this.header(c, L.contents, this.rangeText(), 'contents') + 6 * s;
    const list = this.contents;
    const gap = 10 * s;
    const cols = this.land ? 3 : (list.length > 4 ? 2 : 1);
    const rows = Math.ceil(list.length / cols);
    const bw = (xR - xL - (cols - 1) * gap) / cols;
    const bh = Math.min(90 * s, (this.bottom - y - (rows - 1) * gap) / rows);
    list.forEach((it, i) => {
      const bx = xL + (i % cols) * (bw + gap), by = y + Math.floor(i / cols) * (bh + gap);
      this.box(c, bx, by, bw, bh);
      c.text(it.name, bx + bw / 2, by + bh / 2 + 5 * s, { font: 'b', size: 15 * s, align: 'center', maxW: bw - 16 * s, minSize: 7 * s, color: T.dark });
      c.link(bx, by, bw, bh, it.target);
    });
  }

  /**
   * "Year at a glance" page of one section. Its detail matches the section's pages: days (food log), weeks (week
   * pages, weekly meetings) or months (habits, budget). Everything shown links to the page that covers it.
   */
  pOverview(c, pg) {
    const { s, T, L, xL, xR, lang, idx } = this;
    const { kind, y: year } = pg;
    const mt = kind === 'meet' ? this.meetTypes[pg.g] : null;
    const maps = { week: idx.weekOv, habits: idx.habitOv, food: idx.foodOv, budget: idx.budgetOv, meet: mt && mt.ov };
    const titles = { week: L.weeks, habits: L.habits, food: L.foodLog, budget: L.budget, meet: L.meetings };
    let y = this.header(c, mt ? this.meetTitle(mt) : titles[kind], `${year} - ${L.yearOverview}`, kind);
    y = this.nav(c, y, [
      { label: '<', target: maps[kind][year - 1] },
      { label: '>', target: maps[kind][year + 1] },
      mt && { label: L.index, target: mt.idxPages[0] },
      mt && { label: L.meetings, target: idx.meetMenu },
      { label: L.home, target: this.home },
    ]);
    const ms = this.months.filter((x) => x.y === year);

    if (kind === 'food') {
      this.yearGrid(c, ms, y, (mo) => ({ titleTarget: idx.food[`${mo.key}-0`], dayTarget: (d) => idx.foodDay[dkey(mo.y, mo.m, d)] }));
      this.legend(c, xL, this.bottom - 2 * s);
      return;
    }

    // one box per month
    const gap = 8 * s;
    const cols = this.land ? 4 : 3;
    const rows = Math.ceil(12 / cols);
    const bw = (xR - xL - (cols - 1) * gap) / cols;
    const bh = (this.bottom - y - (rows - 1) * gap) / rows;
    // the month a week or meeting is listed under: that of its middle day, kept inside the planned months
    const monthOf = (dt) => { const p = this.isoParts(dt); return clamp(mkey(p.y, p.m), this.firstKey, this.lastKey); };
    const entries = kind === 'week' ? this.weeks.map((ws, i) => ({ key: monthOf(addDays(ws, 3)), ws, i }))
      : mt ? mt.dates.map((dt, i) => ({ key: monthOf(dt), ws: dt, i })) : [];
    ms.forEach((mo, n) => {
      const bx = xL + (n % cols) * (bw + gap), by = y + Math.floor(n / cols) * (bh + gap);
      this.box(c, bx, by, bw, bh);
      if (kind === 'habits') { // one tracker page per month, so one button per month
        c.text(I.MONTHS[lang][mo.m], bx + bw / 2, by + bh / 2 + 4 * s, { font: 'b', size: 12 * s, align: 'center', maxW: bw - 12 * s });
        c.link(bx, by, bw, bh, idx.habit[mo.key]);
        return;
      }
      c.text(I.MONTHS[lang][mo.m], bx + 6 * s, by + 12 * s, { font: 'b', size: 9 * s, maxW: bw - 12 * s });
      if (kind === 'budget') {
        c.text(`${L.balance}:`, bx + 6 * s, by + bh - 9 * s, { size: 7 * s, color: 0.35 });
        c.line(bx + 40 * s, by + bh - 8 * s, bx + bw - 6 * s, by + bh - 8 * s, { lw: 0.5, color: T.faint });
        c.link(bx, by, bw, bh, idx.budget[mo.key]);
        return;
      }
      c.link(bx, by, bw, 15 * s, this.monthTarget(mo.key));
      const list = entries.filter((e) => e.key === mo.key);
      const rowH = Math.min(20 * s, (bh - 20 * s) / Math.max(5, list.length));
      list.forEach((e, k) => {
        const ry = by + 17 * s + k * rowH;
        const p = this.isoParts(e.ws);
        const target = kind === 'week' ? idx.week[e.i] : mt.pages[e.i];
        c.rect(bx + 4 * s, ry + 1 * s, bw - 8 * s, rowH - 2 * s, { stroke: T.faint, lw: 0.6, r: T.radius * 0.5 * s });
        const text = kind === 'week' ? `${L.wk} ${e.i + 1}  ${I.shortDate(lang, p.m, p.d)}` : `#${e.i + 1}  ${I.shortDate(lang, p.m, p.d)}`;
        c.text(text, bx + bw / 2, ry + rowH / 2 + 2.5 * s, { size: Math.min(7.5 * s, rowH * 0.6), align: 'center', maxW: bw - 12 * s });
        c.link(bx + 4 * s, ry, bw - 8 * s, rowH, target);
      });
    });
  }

  /** The list overview page that holds the button of page `i` of a numbered section (null when there is none). */
  listPage(kind, i) {
    const p = this.listPer[kind];
    return p ? this.idx.listOv[kind][Math.floor(i / p.per)] : null;
  }

  /** Overview of a numbered section: a button for each of its pages, carrying the list name or the page number. */
  pList(c, pg) {
    const { s, T, L, xL, xR, idx } = this;
    const { kind: key, k } = pg;
    const kind = pg.base || key;
    const mt = kind === 'meet' ? this.meetTypes[pg.g] : null;
    const { cols, rows, per, count } = this.listPer[key];
    const title = mt ? this.meetTitle(mt) : { goals: L.goals, dump: L.brainDump, todo: L.todo, notes: L.notes }[kind];
    const pagesOf = idx.listOv[key];
    let y = this.header(c, title, `${L.overview}${pagesOf.length > 1 ? ` ${k + 1}/${pagesOf.length}` : ''}`, kind);
    y = this.nav(c, y, [
      { label: '<', target: pagesOf[k - 1] },
      { label: '>', target: pagesOf[k + 1] },
      mt && { label: L.index, target: mt.idxPages[0] },
      mt && { label: L.meetings, target: idx.meetMenu },
      { label: L.home, target: this.home },
    ]);
    const targets = mt ? mt.pages : { goals: idx.goals, dump: idx.dump, todo: idx.todo, notes: idx.notes }[kind];
    const gap = 8 * s;
    const bw = (xR - xL - (cols - 1) * gap) / cols;
    const bh = Math.min(80 * s, (this.bottom - y - (rows - 1) * gap) / rows);
    for (let n = 0; n < per && k * per + n < count; n++) {
      const i = k * per + n;
      const bx = xL + (n % cols) * (bw + gap), by = y + Math.floor(n / cols) * (bh + gap);
      this.box(c, bx, by, bw, bh);
      const name = (kind === 'todo' && this.o.todoNames[i]) || String(i + 1);
      c.text(name, bx + bw / 2, by + bh / 2 + 5 * s, { font: 'b', size: 14 * s, align: 'center', maxW: bw - 10 * s, minSize: 6 * s, color: T.dark });
      c.link(bx, by, bw, bh, targets[i]);
    }
  }

  /** Quarter page: three month calendars next to space for goals and notes. */
  pQuarter(c, pg) {
    const { s, L, xL, xR, idx } = this;
    const { y: yr, q } = pg;
    let y = this.header(c, `${L.qShort}${q + 1}`, `${L.quarter} ${q + 1} - ${yr}`, 'quarter');
    const qi = idx.quarterList.indexOf(this.self);
    y = this.nav(c, y, [
      { label: '<', target: idx.quarterList[qi - 1] },
      { label: '>', target: idx.quarterList[qi + 1] },
      { label: L.home, target: this.home },
    ]);
    const cw = xR - xL, gap = 12 * s;
    const avail = this.bottom - y;
    if (this.o.layout.quarter.custom) { this.quarterCustom(c, yr, q, y); return; }
    const parts = this.shares('quarter');
    const cal = parts.calendars || 0, goals = parts.goals || 0;
    const title = this.sectName('quarter', 'goals', L.goals);
    const daySize = (goals ? 9 : 13) * s;
    if (!this.land) {
      const bh = (avail - 2 * gap) / 3;
      const mw = goals ? (cw - gap) * cal : cw;
      for (let i = 0; i < 3; i++) {
        const by = y + i * (bh + gap);
        if (cal) this.miniMonth(c, xL, by, mw, bh, yr, q * 3 + i, daySize);
        if (!goals) continue;
        const nx = cal ? xL + mw + gap : xL;
        const ly = this.label(c, title, nx, by, xR - nx);
        this.ruled(c, nx, xR, ly - 6 * s, by + bh, 15 * s);
      }
    } else {
      const bw = (cw - 2 * gap) / 3;
      const mh = goals ? (avail - 8 * s) * cal : avail;
      for (let i = 0; i < 3; i++) {
        const bx = xL + i * (bw + gap);
        if (cal) this.miniMonth(c, bx, y, bw, mh, yr, q * 3 + i, daySize);
        if (!goals) continue;
        const ly = this.label(c, title, bx, cal ? y + mh + 8 * s : y, bw);
        this.ruled(c, bx, bx + bw, ly - 6 * s, this.bottom, 15 * s);
      }
    }
  }

  /** Quarter page with sections placed by the user: three calendars and three goal boxes. */
  quarterCustom(c, yr, q, y) {
    const { s, L, xL, xR } = this;
    const title = this.sectName('quarter', 'goals', L.goals);
    const three = (x, top, w, h, draw) => {
      const across = w > h;
      const gap = 10 * s;
      const len = ((across ? w : h) - 2 * gap) / 3;
      for (let i = 0; i < 3; i++) {
        if (across) draw(i, x + i * (len + gap), top, len, h);
        else draw(i, x, top + i * (len + gap), w, len);
      }
    };
    this.arrange('quarter', {
      calendars: (x, top, w, h) => three(x, top, w, h, (i, bx, by, bw, bh) => this.miniMonth(c, bx, by, bw, bh, yr, q * 3 + i, 12 * s)),
      goals: (x, top, w, h) => three(x, top, w, h, (i, bx, by, bw, bh) => {
        const ly = this.label(c, title, bx, by, bw);
        this.ruled(c, bx, bx + bw, ly - 6 * s, by + bh, 15 * s);
      }),
    }, xL, y, xR - xL, this.bottom - y);
  }

  /**
   * Month grid: week numbers link to weeks, day numbers to days; shows holiday names, a holiday list and notes.
   */
  pMonth(c, pg) {
    const { s, L, xL, xR, lang, idx } = this;
    const { y: year, m, key } = pg;
    let y = this.header(c, I.MONTHS[lang][m], String(year), this.tabKeyFor(year, m));
    y = this.nav(c, y, [
      { label: '<', target: idx.month[key - 1] },
      { label: '>', target: idx.month[key + 1] },
      { label: `${L.qShort}${Math.floor(m / 3) + 1}`, target: idx.quarter[`${year}-${Math.floor(m / 3)}`] },
      { label: L.home, target: this.home },
    ]);
    const avail = this.bottom - y;
    const holList = [];
    for (let d = 1; d <= daysIn(year, m); d++) {
      const h = this.inRange(year, m, d) && this.hol(year, m, d);
      if (h) holList.push([d, h]);
    }
    const holName = this.sectName('month', 'holidays', L.holidays);
    const noteName = this.sectName('month', 'notes', L.notes);
    const holidays = (x, top, w, bottom) => {
      const hy = this.label(c, holName, x, top, w);
      const lineH = 9 * s;
      const maxN = Math.floor((bottom - hy) / lineH);
      holList.slice(0, Math.max(maxN, 0)).forEach(([d, h], i) => {
        const wd = utc(year, m, d).getUTCDay();
        const str = `${d} ${I.WEEKDAYS_SHORT[lang][wd]} - ${h.name}`;
        c.mark(x + 2.5 * s, hy + i * lineH + 5.2 * s, 1.8 * s, h.type === 'h' ? { fill: 0.1 } : { stroke: 0.15, lw: 0.7 });
        c.text(str, x + 8 * s, hy + i * lineH + 7.5 * s, { size: 6.6 * s, maxW: w - 8 * s, minSize: 5 * s });
      });
    };
    const notes = (x, top, w, bottom) => {
      const ly = this.label(c, noteName, x, top, w);
      this.ruled(c, x, x + w, ly - 6 * s, bottom, 15 * s);
    };
    const bw = xR - xL;

    if (!this.o.layout.month.custom) {
      const notesH = Math.max(this.land ? 62 * s : 88 * s, avail * (this.land ? 0.2 : 0.27));
      const gridBottom = this.monthGrid(c, year, m, xL, y, bw, avail - notesH - 8 * s);
      const ny = gridBottom + 8 * s;
      if (holList.length) {
        const hw = bw * 0.44;
        holidays(xL, ny, hw, this.bottom);
        const nx = xL + hw + 12 * s;
        notes(nx, ny, xR - nx, this.bottom);
      } else notes(xL, ny, bw, this.bottom);
      return;
    }

    this.arrange('month', {
      calendar: (x, top, w, h) => this.monthGrid(c, year, m, x, top, w, h),
      holidays: (x, top, w, h) => holidays(x, top, w, top + h),
      notes: (x, top, w, h) => notes(x, top, w, top + h),
    }, xL, y, bw, avail, (k) => k !== 'holidays' || holList.length > 0, 'holidays');
  }

  /** The month calendar in the box (xL, y, width, height). Returns the y of its bottom edge. */
  monthGrid(c, year, m, xL, y, width, height) {
    const { s, T, L, lang, idx } = this;
    const xR = xL + width;
    const wkW = idx.week.length ? 17 * s : 0;
    const gx = xL + wkW;
    const colW = (xR - gx) / 7;
    const headH = 13 * s;
    const off = (utc(year, m, 1).getUTCDay() - this.weekStart + 7) % 7;
    const n = daysIn(year, m);
    const rows = Math.ceil((off + n) / 7);
    const gridTop = y + headH;
    const rowH = (height - headH) / rows;
    const gridBottom = gridTop + rowH * rows;
    const numSize = Math.min(9 * s, rowH * 0.55);
    const numY = Math.min(11 * s, rowH * 0.75);

    for (let k = 0; k < 7; k++) {
      const wd = (this.weekStart + k) % 7;
      c.text(I.WEEKDAYS_SHORT[lang][wd], gx + k * colW + colW / 2, y + 9 * s, { font: 'b', size: 8 * s, align: 'center' });
    }
    if (wkW) c.text(L.wk, xL + wkW / 2 - 1 * s, y + 9 * s, { size: 6 * s, align: 'center', color: 0.4 });
    for (let k = 0; k < 7; k++) {
      const wd = (this.weekStart + k) % 7;
      if (this.o.weekends && (wd === 0 || wd === 6)) c.rect(gx + k * colW, gridTop, colW, gridBottom - gridTop, { fill: T.shade });
    }
    for (let d = 1; d <= n; d++) {
      if (this.inRange(year, m, d)) continue;
      const p = off + d - 1;
      c.rect(gx + (p % 7) * colW, gridTop + Math.floor(p / 7) * rowH, colW, rowH, { fill: 0.985 });
    }
    for (let r = 0; r <= rows; r++) c.line(xL, gridTop + r * rowH, xR, gridTop + r * rowH, { lw: T.lw, color: T.grid });
    for (let k = 0; k <= 7; k++) c.line(gx + k * colW, gridTop, gx + k * colW, gridBottom, { lw: T.lw, color: T.grid });
    if (wkW) c.line(xL, gridTop, xL, gridBottom, { lw: T.lw, color: T.grid });

    if (wkW) {
      for (let r = 0; r < rows; r++) {
        const first = utc(year, m, Math.max(1, r * 7 - off + 1));
        const wi = this.weekIdxOf(first);
        if (wi < 0 || wi >= this.weeks.length) continue;
        c.text(String(wi + 1), xL + wkW / 2, gridTop + r * rowH + Math.min(10 * s, rowH * 0.75),{ font: 'b', size: 7.5 * s, align: 'center', color: 0.25 });
        c.link(xL, gridTop + r * rowH, wkW, rowH, idx.week[wi]);
      }
    }
    for (let d = 1; d <= n; d++) {
      const p = off + d - 1;
      const col = p % 7, row = Math.floor(p / 7);
      const cx = gx + col * colW, cy = gridTop + row * rowH;
      const inR = this.inRange(year, m, d);
      const h = this.hol(year, m, d);
      if (!inR) { c.text(String(d), cx + 8 * s, cy + numY, { font: 'b', size: numSize, align: 'center', color: 0.72 }); continue; }
      this.dayNum(c, d, cx + 8 * s, cy + numY, numSize, h && h.type, 'b');
      c.link(cx, cy, 17 * s, Math.min(14 * s, rowH), idx.day[dkey(year, m, d)]);
      if (h) {
        const maxLines = Math.floor((rowH - 16 * s) / (6.4 * s));
        if (maxLines > 0) {
          c.wrap(h.name, 'i', 5.6 * s, colW - 4 * s, maxLines).forEach((ln, i) => {
            c.text(ln, cx + 2.5 * s, cy + 20 * s + i * 6.4 * s, { font: 'i', size: 5.6 * s, color: 0.15 });
          });
        }
      }
    }
    return gridBottom;
  }

  /**
   * Week page: seven day boxes (linking to the day pages) plus a 'Top 3 priorities / Notes' box.
   */
  pWeek(c, pg) {
    const { s, T, L, xL, xR, lang, idx } = this;
    const ws = this.weeks[pg.i];
    const we = addDays(ws, 6);
    const mid = addDays(ws, 3);
    const mp = this.isoParts(mid);
    const midKey = clamp(mkey(mp.y, mp.m), this.firstKey, this.lastKey);
    const sp = this.isoParts(ws), ep = this.isoParts(we);
    const sub = `${I.shortDate(lang, sp.m, sp.d)} - ${I.shortDate(lang, ep.m, ep.d)}, ${ep.y}`;
    let y = this.header(c, `${L.week} ${pg.i + 1}`, sub, this.tabKeyFor(mp.y, mp.m));
    y = this.nav(c, y, [
      { label: '<', target: idx.week[pg.i - 1] },
      { label: '>', target: idx.week[pg.i + 1] },
      { label: L.month, target: this.monthTarget(midKey) },
      { label: L.overview, target: idx.weekOv[Math.floor(midKey / 12)] },
      { label: L.home, target: this.home },
    ]);
    const gap = 8 * s;
    const top3 = this.sectName('week', 'priorities', L.top3);
    const noteName = this.sectName('week', 'notes', L.notes);

    if (!this.o.layout.week.custom) {
      // seven days plus one box holding the priorities and notes
      const cols = this.land ? 4 : 2, rows = this.land ? 2 : 4;
      const bw = (xR - xL - (cols - 1) * gap) / cols;
      const bh = (this.bottom - y - (rows - 1) * gap) / rows;
      for (let i = 0; i < 8; i++) {
        const col = this.land ? i % 4 : (i < 4 ? 0 : 1);
        const row = this.land ? Math.floor(i / 4) : (i < 4 ? i : i - 4);
        const bx = xL + col * (bw + gap), by = y + row * (bh + gap);
        if (i < 7) { this.weekDay(c, addDays(ws, i), bx, by, bw, bh); continue; }
        this.box(c, bx, by, bw, bh);
        c.text(top3, bx + 6 * s, by + 11 * s, { font: 'b', size: 8.5 * s, maxW: bw - 12 * s });
        let ty = by + 14 * s;
        for (let k = 1; k <= 3; k++) {
          ty += 13 * s;
          c.text(`${k}.`, bx + 6 * s, ty - 2 * s, { font: 'b', size: 7.5 * s, color: 0.35 });
          c.line(bx + 15 * s, ty, bx + bw - 5 * s, ty, { lw: 0.5, color: T.faint });
        }
        if (by + bh - ty > 34 * s) {
          c.text(noteName, bx + 6 * s, ty + 15 * s, { font: 'b', size: 8.5 * s, maxW: bw - 12 * s });
          this.ruled(c, bx + 5 * s, bx + bw - 5 * s, ty + 17 * s, by + bh - 3 * s, 13 * s);
        }
      }
      return;
    }

    const boxed = (key, title) => (x, by, w, h) => {
      this.box(c, x, by, w, h);
      c.text(title, x + 6 * s, by + Math.min(11 * s, h - 2 * s), { font: 'b', size: 8.5 * s, maxW: w - 12 * s });
      if (key === 'notes') { this.ruled(c, x + 5 * s, x + w - 5 * s, by + 14 * s, by + h - 3 * s, 13 * s); return; }
      const g = Math.min(22 * s, (h - 16 * s) / 3);
      for (let n = 1; n <= 3 && g >= 7 * s; n++) {
        const ly = by + 14 * s + n * g;
        c.text(`${n}.`, x + 6 * s, ly - 2 * s, { font: 'b', size: 7.5 * s, color: 0.35 });
        c.line(x + 15 * s, ly, x + w - 5 * s, ly, { lw: 0.5, color: T.faint });
      }
    };
    const days = (x, top, w, h) => {
      // narrow boxes list the days, short ones set them in one row; the last row stretches so no cell is empty
      let cols = w < 230 * s ? 1 : h < 170 * s ? 7 : (this.land && w > 400 * s ? 4 : 2);
      if (cols === 1 && h < 170 * s) cols = 2;
      const rows = Math.ceil(7 / cols);
      const rg = Math.min(gap, h / 40);
      const bh = (h - (rows - 1) * rg) / rows;
      for (let i = 0; i < 7; i++) {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, 7 - row * cols);
        const g = cols === 7 ? 3 * s : gap;
        const bw = (w - (inRow - 1) * g) / inRow;
        this.weekDay(c, addDays(ws, i), x + (i % cols) * (bw + g), top + row * (bh + rg), bw, bh);
      }
    };
    this.arrange('week', { days, priorities: boxed('priorities', top3), notes: boxed('notes', noteName) }, xL, y, xR - xL, this.bottom - y);
  }

  /** One day box of the week page. Narrow boxes put the weekday under the number and leave out the month. */
  weekDay(c, dt, bx, by, bw, bh) {
    const { s, T, lang, idx } = this;
    const p = this.isoParts(dt);
    const inR = this.inRange(p.y, p.m, p.d);
    const h = this.hol(p.y, p.m, p.d);
    const wkend = this.o.weekends && (p.w === 0 || p.w === 6);
    const narrow = bw < 90 * s;
    this.box(c, bx, by, bw, bh, { fill: inR ? (wkend ? T.shade : undefined) : 0.975 });
    const tcol = inR ? 0 : 0.5;
    const num = (narrow ? 11 : 13) * s;
    const pad = (narrow ? 3 : 6) * s;
    c.text(`${p.d}`, bx + pad, by + 12 * s, { font: 'b', size: num, color: tcol });
    const nW = c.width(`${p.d}`, 'b', num);
    let ty = by + 17 * s;
    if (narrow) {
      c.text(I.WEEKDAYS_SHORT[lang][p.w], bx + pad, by + 21 * s, { size: 6.5 * s, color: inR ? 0.15 : 0.5 });
      ty = by + 26 * s;
    } else {
      c.text(I.WEEKDAYS[lang][p.w], bx + 10 * s + nW, by + 12 * s, { size: 8 * s, color: inR ? 0.15 : 0.5, maxW: bw - nW - 40 * s, minSize: 5.5 * s });
      c.text(I.MONTHS_SHORT[lang][p.m], bx + bw - 5 * s, by + 10 * s, { size: 6.5 * s, color: 0.45, align: 'right' });
    }
    c.link(bx, by, narrow ? bw : bw * 0.6, Math.min(16 * s, bh), inR ? idx.day[dkey(p.y, p.m, p.d)] : null);
    if (h && !narrow && bh > 26 * s) {
      c.mark(bx + 8 * s, ty + 1.5 * s, 2 * s, h.type === 'h' ? { fill: 0.1 } : { stroke: 0.15, lw: 0.7 });
      c.text(h.name, bx + 13 * s, ty + 4 * s, { font: 'i', size: 6.6 * s, maxW: bw - 18 * s, minSize: 5 * s, color: 0.15 });
      ty += 7 * s;
    } else if (h && narrow) {
      c.mark(bx + bw - 5 * s, by + 7 * s, 2 * s, h.type === 'h' ? { fill: 0.1 } : { stroke: 0.15, lw: 0.7 });
    }
    this.ruled(c, bx + (narrow ? 3 : 5) * s, bx + bw - (narrow ? 3 : 5) * s, ty - 3 * s + 1, by + bh - 2 * s, 13 * s);
  }

  /**
   * Day page: hourly (or 30-minute) schedule, to-do checkboxes, habits and notes, with buttons to the previous /
   * next day, the week, the month and - when one exists - that day's weekly meeting page.
   */
  pDay(c, pg) {
    const { s, T, L, xL, xR, lang, idx } = this;
    const { y: year, m, d } = pg;
    const dt = utc(year, m, d);
    const wd = dt.getUTCDay();
    const h = this.hol(year, m, d);
    let y = this.header(c, I.WEEKDAYS[lang][wd], I.longDate(lang, year, m, d), this.tabKeyFor(year, m));
    const di = (t) => { const p = this.isoParts(t); return idx.day[dkey(p.y, p.m, p.d)]; };
    const wi = this.weekIdxOf(dt);
    y = this.nav(c, y, [
      { label: '<', target: di(addDays(dt, -1)) },
      { label: '>', target: di(addDays(dt, 1)) },
      { label: L.meeting, target: this.meetTargetOn(dkey(year, m, d)) },
      { label: `${L.week} ${wi + 1}`, target: idx.week[wi] },
      { label: L.month, target: this.monthTarget(mkey(year, m)) },
      { label: L.home, target: this.home },
    ], h && h.name, h && h.type);

    const cw = xR - xL, gap = 12 * s;
    const bottom = this.bottom;
    const names = this.o.habits;
    const hasHab = this.S.habits && names.length > 0;
    const name = (key, fallback) => this.sectName('day', key, fallback);

    const schedule = (x, y, w, bottom) => {
      const startH = this.o.startHour, endH = this.o.endHour;
      const fmt = this.o.timeFormat;
      const per = this.o.slot === 30 ? 2 : 1;
      const sy = this.label(c, name('schedule', L.schedule), x, y, w);
      const n = (endH - startH + 1) * per;
      const rowH = (bottom - sy) / n;
      const tcw = Math.min(fmt === 'none' ? 8 * s : 30 * s, w * 0.4);
      const every = Math.max(1, Math.ceil((7 * s) / rowH)); // skip labels when the rows are very thin
      for (let i = 0; i <= n; i++) {
        const hourLine = i % per === 0;
        c.line(x, sy + i * rowH, x + w, sy + i * rowH, { lw: 0.6, color: i === 0 || i === n ? T.grid : (hourLine ? T.faint - 0.05 : 0.9) });
      }
      for (let i = 0; i < n; i++) {
        const hr = startH + Math.floor(i / per), mn = (i % per) * 30;
        const lab = I.hourLabel(hr, fmt, mn);
        if (lab && i % every === 0) c.text(lab, x + 1 * s, sy + i * rowH + Math.min(8 * s, rowH - 1.5 * s), { size: (mn ? 5.8 : 6.8) * s, color: mn ? 0.5 : 0.25 });
        if (per === 1) c.line(x + tcw, sy + i * rowH + rowH / 2, x + w, sy + i * rowH + rowH / 2, { lw: 0.4, color: 0.88, dash: [2, 2] });
      }
      c.line(x + tcw, sy, x + tcw, bottom, { lw: 0.6, color: T.faint - 0.05 });
    };
    const todo = (x, top, w, end) => {
      const ty = this.label(c, name('todo', L.tasks), x, top, w);
      this.checkRows(c, x, x + w, ty - 3 * s, end, 17 * s);
    };
    // habit names wrapped into `w` at text size `size`, with the height each one takes
    const wrapHabits = (list, size, w) => list.map((nm) => {
      const ls = c.wrap(nm, 'r', size, w - 14 * s, 3);
      return { ls, h: Math.max(1, ls.length) * size * 1.15 + 4 * s };
    });
    const habit = (item, x, top, size) => {
      c.circle(x + 4 * s, top + 4 * s, 3.3 * s, { stroke: T.grid, lw: 0.8 });
      item.ls.forEach((ln, k) => c.text(ln, x + 12 * s, top + 6.5 * s + k * size * 1.15, { size }));
    };
    const notes = (x, top, w, end) => {
      const ly = this.label(c, name('notes', L.notes), x, top, w);
      this.ruled(c, x, x + w, ly - 6 * s, end, 15 * s);
    };

    if (!this.o.layout.day.custom) {
      const lw = Math.round(cw * 0.55);
      const x2 = xL + lw + gap, w2 = cw - lw - gap;
      schedule(xL, y, lw, bottom);
      const hSize = 7.4 * s;
      const items = hasHab ? wrapHabits(names.slice(0, this.land ? 4 : 6), hSize, w2) : [];
      const habH = hasHab ? 17 * s + items.reduce((a, it) => a + it.h, 0) + 6 * s : 0;
      const todoH = (bottom - y - habH) * (hasHab ? 0.5 : 0.52);
      todo(x2, y, w2, y + todoH);
      let ny = y + todoH + 8 * s;
      if (hasHab) {
        let hyy = this.label(c, name('habits', L.habits), x2, ny, w2);
        items.forEach((it) => { habit(it, x2, hyy, hSize); hyy += it.h; });
        ny = hyy + 6 * s;
      }
      notes(x2, ny, w2, bottom);
      return;
    }

    // habits shrink, then use more columns, until every one of them fits the space given
    const habits = (x, top, w, end) => {
      const hy = this.label(c, name('habits', L.habits), x, top, w);
      let size = 7.4 * s, cols = Math.max(1, Math.floor(w / (170 * s))), colW, items, perCol;
      for (;;) {
        colW = w / cols;
        items = wrapHabits(names, size, colW);
        perCol = Math.ceil(items.length / cols);
        const tallest = Math.max(...Array.from({ length: cols }, (_, i) => items.slice(i * perCol, (i + 1) * perCol).reduce((a, it) => a + it.h, 0)));
        if (hy + tallest <= end + 2 * s) break;
        if (size > 5.4 * s) size -= 0.5 * s;
        else if (cols < names.length && colW > 100 * s) cols++;
        else break;
      }
      for (let i = 0; i < cols; i++) {
        let hyy = hy;
        items.slice(i * perCol, (i + 1) * perCol).forEach((it) => {
          if (hyy + it.h <= end + 4 * s) habit(it, x + i * colW, hyy, size);
          hyy += it.h;
        });
      }
    };
    this.arrange('day', {
      schedule: (x, top, w, h) => schedule(x, top, w, top + h),
      todo: (x, top, w, h) => todo(x, top, w, top + h),
      habits: (x, top, w, h) => habits(x, top, w, top + h),
      notes: (x, top, w, h) => notes(x, top, w, top + h),
      calendar: (x, top, w, h) => this.miniMonth(c, x, top, w, h, year, m, 10 * s, { current: d }),
    }, xL, y, cw, bottom - y, (k) => k !== 'habits' || hasHab, 'notes');
  }

  /**
   * Monthly habit tracker. Portrait: days down the side, habits across. Landscape: transposed. Long habit names wrap instead of shrinking.
   */
  pHabit(c, pg) {
    const { s, T, L, xL, xR, lang, idx } = this;
    const { y: year, m, key } = pg;
    let y = this.header(c, L.habits, `${I.MONTHS[lang][m]} ${year}`, 'habits');
    y = this.nav(c, y, [
      { label: '<', target: idx.habit[key - 1] },
      { label: '>', target: idx.habit[key + 1] },
      { label: L.overview, target: idx.habitOv[year] },
      { label: L.month, target: idx.month[key] },
      { label: L.home, target: this.home },
    ]);
    const names = this.o.habits;
    const count = clamp(Math.max(6, names.length), 1, 10);
    const n = daysIn(year, m);

    if (this.land) {
      // days across the top, habits down the side
      const labW = 96 * s, headH = 30 * s;
      const colW = (xR - xL - labW) / n;
      const top = y + headH;
      const rowH = Math.min(26 * s, (this.bottom - top) / count);
      const bot = top + rowH * count;
      for (let d = 1; d <= n; d++) {
        const cx = xL + labW + (d - 1) * colW;
        const wd = utc(year, m, d).getUTCDay();
        if (this.o.weekends && (wd === 0 || wd === 6)) c.rect(cx, y, colW, bot - y, { fill: T.shade });
        const hl = this.hol(year, m, d);
        c.text(String(d), cx + colW / 2, y + 12 * s, { font: 'b', size: 7.4 * s, align: 'center', color: hl && hl.type === 'h' ? 0 : 0.1 });
        c.text(I.INITIALS[lang][wd], cx + colW / 2, y + 22 * s, { size: 6.2 * s, align: 'center', color: 0.4 });
        c.link(cx, y, colW, headH, idx.day[dkey(year, m, d)]);
      }
      for (let r = 0; r <= count; r++) c.line(xL, top + r * rowH, xR, top + r * rowH, { lw: r === 0 || r === count ? T.lw : 0.4, color: r === 0 || r === count ? T.grid : T.faint });
      for (let d = 0; d <= n; d++) c.line(xL + labW + d * colW, y, xL + labW + d * colW, bot, { lw: d === 0 || d === n ? T.lw : 0.4, color: d === 0 || d === n ? T.grid : T.faint });
      c.line(xL, y, xR, y, { lw: T.lw, color: T.grid });
      c.line(xL, y, xL, bot, { lw: T.lw, color: T.grid });
      const nsz = 8 * s, ngap = nsz * 1.15;
      const nMax = Math.max(1, Math.floor(rowH / ngap));
      for (let r = 0; r < count; r++) {
        const ls = c.wrap(names[r] || '', 'b', nsz, labW - 9 * s, nMax);
        const y0 = top + r * rowH + rowH / 2 - ((ls.length - 1) * ngap) / 2 + nsz * 0.35;
        ls.forEach((ln, k) => c.text(ln, xL + 5 * s, y0 + k * ngap, { font: 'b', size: nsz }));
      }
      const rr = Math.min(colW, rowH) * 0.3;
      for (let r = 0; r < count; r++) for (let d = 0; d < n; d++) c.circle(xL + labW + d * colW + colW / 2, top + r * rowH + rowH / 2, rr, { stroke: 0.7, lw: 0.6 });
      return;
    }

    const labW = 36 * s;
    const colW = (xR - xL - labW) / count;
    const nameSize = 7.6 * s;
    const longest = Math.max(0, ...names.slice(0, count).map((nm) => c.width(nm, 'b', nameSize)));
    const headH = clamp(longest + 10 * s, 62 * s, 88 * s);
    const top = y + headH;
    const rowH = Math.min(17 * s, (this.bottom - top) / 31);
    const bot = top + rowH * n;
    for (let d = 1; d <= n; d++) {
      const ry = top + (d - 1) * rowH;
      const wd = utc(year, m, d).getUTCDay();
      if (this.o.weekends && (wd === 0 || wd === 6)) c.rect(xL, ry, xR - xL, rowH, { fill: T.shade });
      const h = this.hol(year, m, d);
      c.text(String(d), xL + 13 * s, ry + rowH / 2 + 2.6 * s, { font: 'b', size: 7.6 * s, align: 'right', color: h && h.type === 'h' ? 0 : 0.1 });
      c.text(I.INITIALS[lang][wd], xL + 19 * s, ry + rowH / 2 + 2.4 * s, { size: 6.5 * s, color: 0.4 });
      if (h && h.type === 'h') c.mark(xL + 30 * s, ry + rowH / 2, 2 * s, { fill: 0.1 });
      c.link(xL, ry, labW, rowH, idx.day[dkey(year, m, d)]);
    }
    for (let d = 0; d <= n; d++) c.line(xL, top + d * rowH, xR, top + d * rowH, { lw: d === 0 || d === n ? T.lw : 0.4, color: d === 0 || d === n ? T.grid : T.faint });
    for (let k = 0; k <= count; k++) c.line(xL + labW + k * colW, top - headH, xL + labW + k * colW, bot, { lw: k === 0 || k === count ? T.lw : 0.5, color: k === 0 || k === count ? T.grid : T.faint });
    c.line(xL, top - headH, xR, top - headH, { lw: T.lw, color: T.grid });
    c.line(xL, top, xR, top, { lw: T.lw, color: T.grid });
    c.line(xL, top - headH, xL, bot, { lw: T.lw, color: T.grid });
    c.text(L.day, xL + labW / 2, top - 5 * s, { font: 'b', size: 7 * s, align: 'center', color: 0.3 });
    const lineGap = nameSize * 1.2;
    const maxLines = Math.max(1, Math.floor((colW - 3 * s) / lineGap));
    for (let k = 0; k < count; k++) {
      if (!names[k]) continue;
      const ls = c.wrap(names[k], 'b', nameSize, headH - 8 * s, maxLines);
      const cx0 = xL + labW + k * colW + colW / 2 - ((ls.length - 1) * lineGap) / 2;
      ls.forEach((ln, i) => c.vtext(ln, cx0 + i * lineGap, top - 4 * s, { start: true, size: nameSize, font: 'b' }));
    }
    const r = Math.min(colW, rowH) * 0.3;
    for (let d = 0; d < n; d++) for (let k = 0; k < count; k++) c.circle(xL + labW + k * colW + colW / 2, top + d * rowH + rowH / 2, r, { stroke: 0.7, lw: 0.6 });
  }

  /** Smiley for the food rating; `mood` is 'sad', 'neutral' or 'happy'. */
  face(c, cx, cy, r, mood) {
    c.circle(cx, cy, r, { stroke: 0.25, lw: 0.7 });
    const ex = r * 0.34, ey = cy - r * 0.24;
    c.circle(cx - ex, ey, Math.max(0.5, r * 0.11), { fill: 0.15 });
    c.circle(cx + ex, ey, Math.max(0.5, r * 0.11), { fill: 0.15 });
    const m = r * 0.5;
    if (mood === 'happy') c.path(`M ${cx - m} ${cy + r * 0.2} Q ${cx} ${cy + r * 0.98} ${cx + m} ${cy + r * 0.2}`, { color: 0.15, lw: 0.8 });
    else if (mood === 'sad') c.path(`M ${cx - m} ${cy + r * 0.58} Q ${cx} ${cy - r * 0.08} ${cx + m} ${cy + r * 0.58}`, { color: 0.15, lw: 0.8 });
    else c.line(cx - m, cy + r * 0.4, cx + m, cy + r * 0.4, { lw: 0.8, color: 0.15 });
  }

  /**
   * Food log: each day is a block of four one-line rows (Breakfast / Lunch / Dinner / Extra) with a
   * sad / neutral / happy rating at the end of every row. How many days fit on a page is decided in
   * buildModel() (foodCols, foodPerCol).
   */
  pFood(c, pg) {
    const { s, T, L, xL, xR, lang, idx } = this;
    const { y: year, m, key, d0, d1 } = pg;
    let y = this.header(c, L.foodLog, `${I.MONTHS[lang][m]} ${year} (${d0}-${d1})`, 'food');
    const fi = idx.foodList.indexOf(this.self);
    y = this.nav(c, y, [
      { label: '<', target: idx.foodList[fi - 1] },
      { label: '>', target: idx.foodList[fi + 1] },
      { label: L.overview, target: idx.foodOv[year] },
      { label: L.month, target: idx.month[key] },
      { label: L.home, target: this.home },
    ]);
    const len = d1 - d0 + 1;
    const cols = this.foodCols, perCol = this.foodPerCol;
    const gap = 14 * s;
    const colW = (xR - xL - (cols - 1) * gap) / cols;
    const rowH = Math.min(22 * s, (this.bottom - y) / (perCol * 4));
    const dayH = rowH * 4;
    const dayLabW = 28 * s, mealW = 38 * s;
    const r = clamp(rowH * 0.27, 2.6 * s, 5 * s);
    const fg = r * 0.55;
    const faceW = 6 * r + 2 * fg;
    const meals = [L.breakfast, L.lunch, L.dinner, L.extra];
    const perColUsed = Math.ceil(len / cols);

    for (let j = 0; j < len; j++) {
      const d = d0 + j;
      const ci = Math.floor(j / perColUsed), ri = j % perColUsed;
      const bx = xL + ci * (colW + gap), by = y + ri * dayH;
      const wd = utc(year, m, d).getUTCDay();
      const hl = this.hol(year, m, d);
      if (this.o.weekends && (wd === 0 || wd === 6)) c.rect(bx, by, colW, dayH, { fill: T.shade });
      // day cell
      c.text(String(d), bx + dayLabW / 2, by + dayH / 2 + 1 * s, { font: 'b', size: 11 * s, align: 'center' });
      c.text(I.WEEKDAYS_SHORT[lang][wd], bx + dayLabW / 2, by + dayH / 2 + 10 * s, { size: 6.4 * s, align: 'center', color: 0.4 });
      if (hl && hl.type === 'h') c.mark(bx + dayLabW - 5 * s, by + 6 * s, 2 * s, { fill: 0.1 });
      c.link(bx, by, dayLabW, dayH, idx.day[dkey(year, m, d)]);
      // meal rows
      const fx = bx + colW - faceW - 4 * s;
      meals.forEach((ml, k) => {
        const ry = by + k * rowH;
        c.text(ml, bx + dayLabW + 4 * s, ry + rowH / 2 + 2.4 * s, { size: 6.8 * s, color: 0.3, maxW: mealW - 5 * s, minSize: 5 * s });
        c.line(bx + dayLabW + mealW, ry + rowH - 4 * s, fx - 4 * s, ry + rowH - 4 * s, { lw: 0.45, color: T.faint - 0.04 });
        ['sad', 'neutral', 'happy'].forEach((mood, i) => this.face(c, fx + r + i * (2 * r + fg), ry + rowH / 2, r, mood));
        if (k > 0) c.line(bx + dayLabW, ry, bx + colW, ry, { lw: 0.35, color: 0.88 });
      });
      // block frame
      c.line(bx, by, bx + colW, by, { lw: T.lw, color: T.grid });
      c.line(bx + dayLabW, by, bx + dayLabW, by + dayH, { lw: 0.5, color: T.faint - 0.05 });
      c.line(bx, by + dayH, bx + colW, by + dayH, { lw: T.lw, color: T.grid });
      c.line(bx, by, bx, by + dayH, { lw: T.lw, color: T.grid });
      c.line(bx + colW, by, bx + colW, by + dayH, { lw: T.lw, color: T.grid });
    }
  }

  /**
   * Ruled table (Date | Description | Amount) with a total box; used twice on the budget page.
   */
  ledger(c, x, y, w, h, title) {
    const { s, T, L } = this;
    const yy = this.label(c, title, x, y, w);
    const hh = 11 * s, dateW = Math.min(34 * s, w * 0.22), amtW = Math.min(56 * s, w * 0.32), rowH = 14 * s, totalH = 16 * s;
    c.text(L.date, x + 2 * s, yy + 8 * s, { font: 'b', size: 6.8 * s, color: 0.35 });
    c.text(L.desc, x + dateW + 3 * s, yy + 8 * s, { font: 'b', size: 6.8 * s, color: 0.35 });
    c.text(L.amount, x + w - amtW / 2, yy + 8 * s, { font: 'b', size: 6.8 * s, color: 0.35, align: 'center' });
    const top = yy + hh;
    const rows = Math.max(1, Math.floor((y + h - top - totalH) / rowH));
    const bot = top + rows * rowH;
    for (let i = 0; i <= rows; i++) c.line(x, top + i * rowH, x + w, top + i * rowH, { lw: i === 0 ? T.lw : 0.5, color: i === 0 ? T.grid : T.faint });
    c.line(x + dateW, top - hh, x + dateW, bot, { lw: 0.5, color: T.faint });
    c.line(x + w - amtW, top - hh, x + w - amtW, bot + totalH - 2 * s, { lw: 0.5, color: T.faint });
    c.text(`${L.total}:`, x + w - amtW - 5 * s, bot + 11 * s, { font: 'b', size: 7.5 * s, align: 'right' });
    this.box(c, x + w - amtW, bot + 2 * s, amtW, 12 * s);
  }

  /** Monthly budget page: income and expense tables plus a summary row. */
  pBudget(c, pg) {
    const { s, T, L, xL, xR, lang, idx } = this;
    const { y: year, m, key } = pg;
    let y = this.header(c, L.budget, `${I.MONTHS[lang][m]} ${year}`, 'budget');
    y = this.nav(c, y, [
      { label: '<', target: idx.budget[key - 1] },
      { label: '>', target: idx.budget[key + 1] },
      { label: L.overview, target: idx.budgetOv[year] },
      { label: L.month, target: idx.month[key] },
      { label: L.home, target: this.home },
    ]);
    const income = this.sectName('budget', 'income', L.income);
    const expenses = this.sectName('budget', 'expenses', L.expenses);
    const summaryBox = (title, bx, by, bw, bh) => {
      this.box(c, bx, by, bw, bh);
      c.text(title, bx + 6 * s, by + Math.min(11 * s, bh - 2 * s), { font: 'b', size: 7.5 * s, color: 0.3, maxW: bw - 12 * s });
      if (bh > 22 * s) c.line(bx + 6 * s, by + bh - 8 * s, bx + bw - 6 * s, by + bh - 8 * s, { lw: 0.5, color: T.faint });
    };
    const titles = [income, expenses, L.balance];
    const cw = xR - xL, gap = 12 * s;
    if (this.o.layout.budget.custom) {
      this.arrange('budget', {
        income: (x, top, w, h) => this.ledger(c, x, top, w, h, income),
        expenses: (x, top, w, h) => this.ledger(c, x, top, w, h, expenses),
        summary: (x, top, w, h) => {
          const across = w > 250 * s;
          const g = across ? gap : 4 * s;
          const len = ((across ? w : h) - 2 * g) / 3;
          titles.forEach((t, i) => summaryBox(t, across ? x + i * (len + g) : x, across ? top : top + i * (len + g), across ? len : w, across ? h : len));
        },
      }, xL, y, cw, this.bottom - y);
      return;
    }
    const sumH = 34 * s;
    const avail = this.bottom - y - sumH - gap;
    if (this.land) {
      const hw = (cw - gap) / 2;
      this.ledger(c, xL, y, hw, avail, income);
      this.ledger(c, xL + hw + gap, y, hw, avail, expenses);
    } else {
      const ih = avail * 0.3;
      this.ledger(c, xL, y, cw, ih, income);
      this.ledger(c, xL, y + ih + gap, cw, avail - ih - gap, expenses);
    }
    const sy = this.bottom - sumH;
    const bw = (cw - 2 * gap) / 3;
    titles.forEach((t, i) => summaryBox(t, xL + i * (bw + gap), sy, bw, sumH));
  }

  /**
   * Goals page: `goalsPerPage` boxes per page, numbered continuously across the `goalsPages` pages.
   */
  pGoals(c, pg) {
    const { s, T, L, xL, xR, idx } = this;
    const pages = this.o.goalsPages, per = this.o.goalsPerPage;
    let y = this.header(c, L.goals, pages > 1 ? `${pg.i + 1} / ${pages}` : this.rangeText(), 'goals');
    y = this.nav(c, y, [
      { label: '<', target: idx.goals[pg.i - 1] },
      { label: '>', target: idx.goals[pg.i + 1] },
      { label: L.overview, target: this.listPage('goals', pg.i) },
      { label: L.home, target: this.home },
    ]);
    const cols = this.land ? (per <= 2 ? per : Math.ceil(per / 2)) : (per > 6 ? 2 : 1);
    const rows = Math.ceil(per / cols);
    const gap = 10 * s;
    const bw = (xR - xL - (cols - 1) * gap) / cols;
    const bh = (this.bottom - y - (rows - 1) * gap) / rows;
    for (let i = 0; i < per; i++) {
      const bx = xL + (i % cols) * (bw + gap), by = y + Math.floor(i / cols) * (bh + gap);
      this.box(c, bx, by, bw, bh);
      c.circle(bx + 11 * s, by + 11 * s, 6 * s, { fill: T.dark });
      c.text(String(pg.i * per + i + 1), bx + 11 * s, by + 13.6 * s, { font: 'b', size: 7.5 * s, align: 'center', color: 1 });
      c.text(`${L.goal}:`, bx + 22 * s, by + 13 * s, { font: 'b', size: 8 * s });
      const gw = c.width(`${L.goal}:`, 'b', 8 * s);
      c.line(bx + 26 * s + gw, by + 13.5 * s, bx + bw - 6 * s, by + 13.5 * s, { lw: 0.6, color: T.grid });
      const avail = bh - 30 * s;
      const n = Math.min(3, Math.floor(avail / (11 * s)));
      if (n > 0) {
        const g = Math.min(17 * s, avail / n);
        c.text(L.steps, bx + 8 * s, by + 28 * s, { font: 'i', size: 7.5 * s, color: 0.35 });
        this.checkRows(c, bx + 8 * s, bx + bw - 8 * s, by + 25 * s, by + 25 * s + n * g, g);
      }
    }
  }

  /** Brain dump: a free-writing area plus a 'Do now / Schedule / Delegate / Drop' sorting row. */
  pDump(c, pg) {
    const { s, T, L, xL, xR } = this;
    const n = this.o.braindumpPages;
    let y = this.header(c, L.brainDump, n > 1 ? `${pg.i + 1} / ${n}` : '', 'dump');
    y = this.nav(c, y, [
      { label: '<', target: this.idx.dump[pg.i - 1] },
      { label: '>', target: this.idx.dump[pg.i + 1] },
      { label: L.overview, target: this.listPage('dump', pg.i) },
      { label: L.home, target: this.home },
    ]);
    const cw = xR - xL, gap = 8 * s;
    const avail = this.bottom - y;
    const freeTitle = this.sectName('braindump', 'free', L.dumpFree);
    const sortTitle = this.sectName('braindump', 'sort', L.dumpSort);
    const paper = this.o.notesPaper === 'blank' ? 'blank' : (this.o.notesPaper === 'lined' ? 'dotted' : this.o.notesPaper);
    const free = (x, top, w, h) => {
      const fy = this.label(c, freeTitle, x, top, w);
      this.paper(c, paper, x, fy + 2 * s, x + w, top + h);
    };
    const sort = (x, top, w, h) => {
      const ly = this.label(c, sortTitle, x, top, w);
      const cols = w > 280 * s ? 4 : 2, rows = 4 / cols;
      const bw = (w - (cols - 1) * gap) / cols, bh = (top + h - ly - (rows - 1) * gap) / rows;
      [L.doNow, L.dSchedule, L.delegate, L.drop].forEach((t, i) => {
        const bx = x + (i % cols) * (bw + gap), by = ly + Math.floor(i / cols) * (bh + gap);
        this.box(c, bx, by, bw, bh);
        c.text(t, bx + 6 * s, by + 11 * s, { font: 'b', size: 8 * s, maxW: bw - 12 * s });
        this.ruled(c, bx + 5 * s, bx + bw - 5 * s, by + 12 * s, by + bh - 2 * s, 13 * s);
      });
    };
    if (this.o.layout.braindump.custom) { this.arrange('braindump', { free, sort }, xL, y, cw, avail); return; }
    const sortH = Math.min(avail * (this.land ? 0.36 : 0.3), 150 * s);
    const freeH = avail - sortH - 10 * s;
    free(xL, y, cw, freeH);
    sort(xL, y + freeH + 10 * s, cw, sortH);
  }

  /** To-do page; titled with the user's list name when names were provided. */
  pTodo(c, pg) {
    const { s, L, xL, xR } = this;
    const n = this.todoCount;
    const named = this.o.todoNames[pg.i];
    let y = this.header(c, named || L.todo, named ? L.todo : (n > 1 ? `${pg.i + 1} / ${n}` : ''), 'todo');
    y = this.nav(c, y, [
      { label: '<', target: this.idx.todo[pg.i - 1] },
      { label: '>', target: this.idx.todo[pg.i + 1] },
      { label: L.overview, target: this.listPage('todo', pg.i) },
      { label: L.home, target: this.home },
    ]);
    const due = 52 * s;
    c.text(L.task, xL + 13 * s, y + 6 * s, { font: 'b', size: 7.5 * s, color: 0.3 });
    c.text(L.due, xR - due / 2 + 3 * s, y + 6 * s, { font: 'b', size: 7.5 * s, align: 'center', color: 0.3 });
    this.checkRows(c, xL, xR, y + 4 * s, this.bottom, 21 * s, due);
  }

  /** Heading of a meeting type: its name, or "Meetings" (numbered when there are several). */
  meetTitle(mt) { return mt.name || (this.meetTypes.length > 1 ? `${this.L.meetings} ${mt.g + 1}` : this.L.meetings); }

  /** First page of a meeting type: its overview, or the index when it has a single page. */
  meetHome(mt) {
    if (!mt) return null;
    const list = this.idx.listOv[`meet${mt.g}`];
    if (mt.weekly) return mt.ov[this.years[0]];
    return list.length ? list[0] : mt.idxPages[0];
  }

  /** Where the day page's Meeting button leads: that day's meeting, or the menu when there are several. */
  meetTargetOn(key) {
    const list = this.meetByDay[key];
    if (!list) return null;
    return list.length > 1 ? this.idx.meetMenu : list[0];
  }

  /** One large button per meeting type. */
  pMeetMenu(c) {
    const { s, T, L, xL, xR } = this;
    const y = this.header(c, L.meetings, L.index, 'meet');
    const y2 = this.nav(c, y, [{ label: L.home, target: this.home }]);
    const gap = 10 * s;
    const cols = this.land ? 3 : 2;
    const rows = Math.ceil(this.meetTypes.length / cols);
    const bw = (xR - xL - (cols - 1) * gap) / cols;
    const bh = Math.min(90 * s, (this.bottom - y2 - (rows - 1) * gap) / rows);
    this.meetTypes.forEach((mt, i) => {
      const bx = xL + (i % cols) * (bw + gap), by = y2 + Math.floor(i / cols) * (bh + gap);
      this.box(c, bx, by, bw, bh);
      c.text(this.meetTitle(mt), bx + bw / 2, by + bh / 2 + 5 * s, { font: 'b', size: 14 * s, align: 'center', maxW: bw - 14 * s, minSize: 7 * s, color: T.dark });
      c.link(bx, by, bw, bh, this.meetHome(mt));
    });
  }

  /** Formatted date of weekly meeting `i`, or '' for numbered (undated) meetings. */
  meetDateText(mt, i) {
    if (!mt.weekly) return '';
    const p = this.isoParts(mt.dates[i]);
    return `${I.shortDate(this.lang, p.m, p.d)}, ${p.y}`;
  }

  /**
   * Meeting index: every number links to its notes page (several index pages when there are many meetings).
   */
  pMeetIndex(c, pg) {
    const { s, T, L, xL, xR } = this;
    const mt = this.meetTypes[pg.g];
    const nIdx = mt.idxPages.length;
    let y = this.header(c, this.meetTitle(mt), `${L.index}${nIdx > 1 ? ` ${pg.k + 1}/${nIdx}` : ''}`, 'meet');
    y = this.nav(c, y, [
      { label: '<', target: mt.idxPages[pg.k - 1] },
      { label: '>', target: mt.idxPages[pg.k + 1] },
      { label: L.overview, target: this.meetHome(mt) },
      { label: L.meetings, target: this.idx.meetMenu },
      { label: L.home, target: this.home },
    ]);
    const per = this.meetRowsPer;
    const first = pg.k * per;
    const count = Math.min(per, mt.count - first);
    const headH = 12 * s;
    const rowH = (this.bottom - y - headH) / per;
    const numW = 30 * s, dateW = 78 * s;
    c.text('#', xL + numW / 2, y + 8 * s, { font: 'b', size: 7.5 * s, align: 'center', color: 0.3 });
    c.text(L.date, xL + numW + 4 * s, y + 8 * s, { font: 'b', size: 7.5 * s, color: 0.3 });
    c.text(L.meeting, xL + numW + dateW + 4 * s, y + 8 * s, { font: 'b', size: 7.5 * s, color: 0.3 });
    const top = y + headH;
    for (let i = 0; i < count; i++) {
      const ry = top + i * rowH;
      c.line(xL, ry + rowH, xR, ry + rowH, { lw: 0.5, color: T.faint });
      c.text(String(first + i + 1), xL + numW / 2, ry + rowH / 2 + 3 * s, { font: 'b', size: 8.5 * s, align: 'center' });
      if (mt.weekly) {
        c.text(this.meetDateText(mt, first + i), xL + numW + 4 * s, ry + rowH / 2 + 2.6 * s, { size: 7.5 * s, maxW: dateW - 6 * s });
        c.text(mt.name, xL + numW + dateW + 4 * s, ry + rowH / 2 + 2.6 * s, { size: 7.5 * s, color: 0.2, maxW: xR - xL - numW - dateW - 8 * s });
      }
      c.link(xL, ry, numW, rowH, mt.pages[first + i]);
    }
    c.line(xL, top, xR, top, { lw: T.lw, color: T.grid });
    c.line(xL + numW, y, xL + numW, top + count * rowH, { lw: 0.5, color: T.faint });
    c.line(xL + numW + dateW, y, xL + numW + dateW, top + count * rowH, { lw: 0.5, color: T.faint });
  }

  /**
   * Meeting notes page: title / date / time / attendees fields, agenda, notes and action items.
   */
  pMeeting(c, pg) {
    const { s, T, L, xL, xR } = this;
    const i = pg.i;
    const mt = this.meetTypes[pg.g];
    const sub = mt.weekly ? `#${i + 1} - ${this.meetDateText(mt, i)}` : `#${i + 1}`;
    let y = this.header(c, L.meetingNotes, sub, 'meet');
    const idxPage = mt.idxPages[Math.floor(i / this.meetRowsPer)];
    y = this.nav(c, y, [
      { label: '<', target: mt.pages[i - 1] },
      { label: '>', target: mt.pages[i + 1] },
      { label: L.index, target: idxPage },
      { label: L.overview, target: mt.weekly ? mt.ov[mt.dates[i].getUTCFullYear()] : this.listPage(`meet${mt.g}`, i) },
      { label: L.meetings, target: this.idx.meetMenu },
      { label: L.home, target: this.home },
    ]);
    const cw = xR - xL;
    const field = (label, x0, x1, yy, value) => {
      const lw = c.width(label + ':', 'b', 8 * s);
      c.text(label + ':', x0, yy, { font: 'b', size: 8 * s });
      c.line(x0 + lw + 4 * s, yy + 1.5 * s, x1, yy + 1.5 * s, { lw: 0.6, color: T.grid });
      if (value) c.text(value, x0 + lw + 7 * s, yy - 0.5 * s, { size: 8.5 * s, maxW: x1 - x0 - lw - 9 * s });
      return x0 + lw + 4 * s;
    };
    const agendaTitle = this.sectName('meeting', 'agenda', L.agenda);
    const noteTitle = this.sectName('meeting', 'notes', L.notes);
    const actionTitle = this.sectName('meeting', 'actions', L.actions);
    const f = this.o.timeFormat;
    const hint = f === '24' ? ':      (24h)' : f === '12' ? `:      ${L.am} / ${L.pm}` : '';
    const lined = (title) => (x, top, w, h) => {
      const yy = this.label(c, title, x, top, w);
      this.ruled(c, x, x + w, yy - 6 * s, top + h, 15 * s);
    };
    const actions = (x, top, w, h) => {
      const yy = this.label(c, actionTitle, x, top, w);
      this.checkRows(c, x, x + w, yy - 5 * s, top + h, 16 * s);
    };
    if (this.o.layout.meeting.custom) {
      const details = (x, top, w, h) => {
        const narrow = w < 220 * s;
        const fh = Math.min(20 * s, h / (narrow ? 4 : 3));
        let fy = top + fh * 0.8;
        field(L.title, x, x + w, fy, mt.name); fy += fh;
        field(L.date, x, narrow ? x + w : x + w * 0.5 - 6 * s, fy, this.meetDateText(mt, i));
        if (narrow) fy += fh;
        const tx = field(L.time, narrow ? x : x + w * 0.5 + 6 * s, x + w, fy);
        c.text(hint, tx + 8 * s, fy, { size: 6.8 * s, color: 0.45 });
        fy += fh;
        field(L.attendees, x, x + w, fy);
      };
      this.arrange('meeting', { details, agenda: lined(agendaTitle), notes: lined(noteTitle), actions }, xL, y, cw, this.bottom - y);
      return;
    }
    const land = this.land;
    const fh = land ? 16 * s : 20 * s;
    y += 8 * s;
    field(L.title, xL, xR, y, mt.name); y += fh;
    field(L.date, xL, xL + cw * 0.5 - 6 * s, y, this.meetDateText(mt, i));
    const tx = field(L.time, xL + cw * 0.5 + 6 * s, xR, y);
    c.text(hint, tx + 8 * s, y, { size: 6.8 * s, color: 0.45 });
    y += fh;
    field(L.attendees, xL, xR, y); y += fh - 2 * s;
    if (!land) { c.line(xL, y + 1.5 * s, xR, y + 1.5 * s, { lw: 0.6, color: T.faint }); y += 14 * s; }

    const avail = this.bottom - y;
    const actH = Math.min(avail * 0.28, 16 * s * 6 + 16 * s);
    const agH = Math.min(avail * 0.22, 16 * s * 4 + 16 * s);
    const notesH = avail - actH - agH - 16 * s;
    lined(agendaTitle)(xL, y, cw, agH);
    y += agH + 8 * s;
    lined(noteTitle)(xL, y, cw, notesH);
    y += notesH + 8 * s;
    actions(xL, y, cw, this.bottom - y);
  }

  /** Note pages on the chosen paper. */
  pNotes(c, pg) {
    const { s, L, xL, xR } = this;
    const n = this.o.notesPages;
    let y = this.header(c, L.notes, n > 1 ? `${pg.i + 1} / ${n}` : '', 'notes');
    y = this.nav(c, y, [
      { label: '<', target: this.idx.notes[pg.i - 1] },
      { label: '>', target: this.idx.notes[pg.i + 1] },
      { label: L.overview, target: this.listPage('notes', pg.i) },
      { label: L.home, target: this.home },
    ]);
    this.paper(c, this.o.notesPaper, xL, y + 2 * s, xR, this.bottom);
  }
}

/** Builds the complete planner and resolves to the PDF bytes (Uint8Array). */
async function generatePlanner(opts) {
  return (await Planner.build(opts)).bytes;
}
/**
 * Renders only one sample page per page type; resolves to `{ bytes, samples: [{ key, page (0-based) }] }`.
 */
async function generatePreview(opts) {
  return Planner.build({ ...opts, preview: true });
}

module.exports = { generatePlanner, generatePreview, Planner, THEMES };
