'use strict';
/**
 * Sections of the pages that the user can remove, resize, move and (when they have a printed heading) rename.
 * Single source of truth: options.js validates against it and the web page builds its controls from it
 * (via /api/options).
 *
 *   size  default share of the page in percent. While a page has every setting at its default, planner.js keeps
 *         its original hand-tuned layout.
 *   min   smallest share the user can choose, so a section stays usable.
 *   pos   default horizontal placement: 'left' | 'right' | 'full' (the whole width), or 'auto' with
 *         `auto` = [portrait, landscape]. Vertical placement is the order of the sections.
 *   off   true: the section is not shown unless the user switches it on.
 *   str   key of the default heading in i18n.js (absent: the section has no heading to rename).
 *   needs page type that must be selected for the section to have anything to show.
 */
const LAYOUT = {
  day: [
    { key: 'schedule', size: 55, min: 20, pos: 'left', str: 'schedule' },
    { key: 'todo', size: 18, min: 8, pos: 'right', str: 'tasks' },
    { key: 'habits', size: 12, min: 8, pos: 'right', str: 'habits', needs: 'habits' },
    { key: 'notes', size: 15, min: 8, pos: 'right', str: 'notes' },
    { key: 'calendar', size: 20, min: 15, pos: 'right', off: true },
  ],
  week: [
    { key: 'days', size: 88, min: 20, pos: 'full' },
    { key: 'priorities', size: 6, min: 5, pos: 'left', str: 'top3' },
    { key: 'notes', size: 6, min: 5, pos: 'right', str: 'notes' },
  ],
  month: [
    { key: 'calendar', size: 73, min: 30, pos: 'full' },
    { key: 'holidays', size: 12, min: 8, pos: 'left', str: 'holidays' },
    { key: 'notes', size: 15, min: 8, pos: 'right', str: 'notes' },
  ],
  quarter: [
    { key: 'calendars', size: 55, min: 25, pos: 'auto', auto: ['left', 'full'] },
    { key: 'goals', size: 45, min: 15, pos: 'auto', auto: ['right', 'full'], str: 'goals' },
  ],
  budget: [
    { key: 'income', size: 26, min: 15, pos: 'auto', auto: ['full', 'left'], str: 'income' },
    { key: 'expenses', size: 62, min: 20, pos: 'auto', auto: ['full', 'right'], str: 'expenses' },
    { key: 'summary', size: 12, min: 8, pos: 'full' },
  ],
  braindump: [
    { key: 'free', size: 70, min: 20, pos: 'full', str: 'dumpFree' },
    { key: 'sort', size: 30, min: 15, pos: 'full', str: 'dumpSort' },
  ],
  meeting: [
    { key: 'details', size: 16, min: 12, pos: 'full' },
    { key: 'agenda', size: 21, min: 8, pos: 'full', str: 'agenda' },
    { key: 'notes', size: 38, min: 10, pos: 'full', str: 'notes' },
    { key: 'actions', size: 25, min: 8, pos: 'full', str: 'actions' },
  ],
};

/** Horizontal placements a section can have. */
const ZONES = ['left', 'right', 'full'];
/** Groups of side tabs, in their default order ('months' is the whole run of month tabs). */
const TAB_KEYS = ['contents', 'year', 'quarter', 'months', 'week', 'todo', 'habits', 'food', 'budget', 'goals', 'braindump', 'meetings', 'notes'];

module.exports = { LAYOUT, ZONES, TAB_KEYS };
