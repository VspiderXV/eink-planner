'use strict';
/**
 * Text shown on the generated planner pages (not on the website: that lives in public/i18n.js).
 * To add a planner language, add it to every table here and to the language switch in public/index.html.
 */

/** Month names by planner language (0-based index). */
const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  es: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
};
const MONTHS_SHORT = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  es: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
};
/** Weekday names; index 0 = Sunday. */
const WEEKDAYS = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  es: ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'],
};
const WEEKDAYS_SHORT = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  es: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
};
/** One-letter weekday initials for mini calendars; index 0 = Sunday. */
const INITIALS = {
  en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
  es: ['D', 'L', 'M', 'M', 'J', 'V', 'S'],
};

/**
 * Text printed on the planner pages, per language. English and Spanish must keep the same keys.
 */
const STR = {
  en: {
    contents: 'Contents', weeks: 'Weeks', tabWeek: 'Weeks', tabContents: 'Index',
    home: 'Home', year: 'Year', month: 'Month', week: 'Week', day: 'Day',
    wk: 'Wk', todo: 'To-do list', habits: 'Habits', meetings: 'Meetings', notes: 'Notes',
    tabTodo: 'To-do', tabHabits: 'Habits', tabMeet: 'Meet', tabNotes: 'Notes',
    schedule: 'Schedule', tasks: 'To-do', holidays: 'Holidays', holiday: 'Holiday', observance: 'Observance',
    task: 'Task', due: 'Due', index: 'Index', meetingNotes: 'Meeting notes', meeting: 'Meeting',
    title: 'Title', date: 'Date', time: 'Time', attendees: 'Attendees', agenda: 'Agenda',
    actions: 'Action items', page: 'Page', of: 'of', yearOverview: 'Year overview', habitTracker: 'Habit tracker',
    weekOf: 'Week', goals: 'Notes', today: 'Today',
    am: 'AM', pm: 'PM', prev: 'Prev', next: 'Next',
    cover: 'Cover', open: 'Open planner', plannerWord: 'Planner',
    overview: 'Overview', tabQuarter: 'Qtr', quarter: 'Quarter', qShort: 'Q', goals: 'Goals', tabGoals: 'Goals', goal: 'Goal', steps: 'Steps',
    budget: 'Budget', tabBudget: 'Budget', income: 'Income', expenses: 'Expenses', amount: 'Amount', desc: 'Description', total: 'Total', balance: 'Balance',
    top3: 'Top 3 priorities',
    foodLog: 'Food log', tabFood: 'Food', breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', extra: 'Extra',
    brainDump: 'Brain dump', tabDump: 'Dump', dumpFree: 'Everything on your mind', dumpSort: 'Sort it', doNow: 'Do now', dSchedule: 'Schedule', delegate: 'Delegate', drop: 'Drop',
  },
  es: {
    contents: 'Contenido', weeks: 'Semanas', tabWeek: 'Semanas', tabContents: 'Índice',
    home: 'Inicio', year: 'Año', month: 'Mes', week: 'Semana', day: 'Día',
    wk: 'Sem', todo: 'Lista de tareas', habits: 'Hábitos', meetings: 'Reuniones', notes: 'Notas',
    tabTodo: 'Tareas', tabHabits: 'Hábitos', tabMeet: 'Reun.', tabNotes: 'Notas',
    schedule: 'Agenda', tasks: 'Tareas', holidays: 'Festivos', holiday: 'Festivo', observance: 'Celebración',
    task: 'Tarea', due: 'Fecha', index: 'Índice', meetingNotes: 'Notas de reunión', meeting: 'Reunión',
    title: 'Título', date: 'Fecha', time: 'Hora', attendees: 'Asistentes', agenda: 'Temas',
    actions: 'Acuerdos / acciones', page: 'Página', of: 'de', yearOverview: 'Resumen del año', habitTracker: 'Seguimiento de hábitos',
    weekOf: 'Semana', goals: 'Notas', today: 'Hoy',
    am: 'AM', pm: 'PM', prev: 'Ant.', next: 'Sig.',
    cover: 'Portada', open: 'Abrir planificador', plannerWord: 'Planificador',
    overview: 'Resumen', tabQuarter: 'Trim.', quarter: 'Trimestre', qShort: 'T', goals: 'Metas', tabGoals: 'Metas', goal: 'Meta', steps: 'Pasos',
    budget: 'Presupuesto', tabBudget: 'Presup.', income: 'Ingresos', expenses: 'Gastos', amount: 'Monto', desc: 'Descripción', total: 'Total', balance: 'Balance',
    top3: 'Top 3 prioridades',
    foodLog: 'Registro de comidas', tabFood: 'Comidas', breakfast: 'Desayuno', lunch: 'Comida', dinner: 'Cena', extra: 'Extra',
    brainDump: 'Descarga mental', tabDump: 'Ideas', dumpFree: 'Todo lo que tienes en mente', dumpSort: 'Clasifícalo', doNow: 'Hacer ya', dSchedule: 'Agendar', delegate: 'Delegar', drop: 'Descartar',
  },
};

/** Upper-cases the first letter. */
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Full date in the planner language, e.g. 'January 4, 2027' / '4 de enero de 2027'. */
function longDate(lang, y, m, d) {
  if (lang === 'es') return `${d} de ${MONTHS.es[m].toLowerCase()} de ${y}`;
  return `${MONTHS.en[m]} ${d}, ${y}`;
}
/** Short date without the year, e.g. 'Jan 4' / '4 Ene'. */
function shortDate(lang, m, d) {
  return lang === 'es' ? `${d} ${MONTHS_SHORT.es[m]}` : `${MONTHS_SHORT.en[m]} ${d}`;
}
/**
 * Label for a schedule row: '6 AM' / '06:00' (12 or 24 hour clock), ':30' rows without AM/PM, or '' when times are hidden.
 */
function hourLabel(h, fmt, min = 0) {
  if (fmt === 'none') return '';
  const mm = String(min).padStart(2, '0');
  if (fmt === '24') return String(h).padStart(2, '0') + ':' + mm;
  const hh = h % 12 === 0 ? 12 : h % 12;
  return min ? `${hh}:${mm}` : `${hh} ${h < 12 ? 'AM' : 'PM'}`;
}
/** 'Apr 1 - Jun 30, 2027' (adds the year to both ends when the range spans two years). */
function rangeText(lang, s, e) {
  const a = { y: s.getUTCFullYear(), m: s.getUTCMonth(), d: s.getUTCDate() };
  const b = { y: e.getUTCFullYear(), m: e.getUTCMonth(), d: e.getUTCDate() };
  if (a.y === b.y) return `${shortDate(lang, a.m, a.d)} - ${shortDate(lang, b.m, b.d)}, ${a.y}`;
  return `${shortDate(lang, a.m, a.d)}, ${a.y} - ${shortDate(lang, b.m, b.d)}, ${b.y}`;
}

module.exports = { rangeText, MONTHS, MONTHS_SHORT, WEEKDAYS, WEEKDAYS_SHORT, INITIALS, STR, cap, longDate, shortDate, hourLabel };
