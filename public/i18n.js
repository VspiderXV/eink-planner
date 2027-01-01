/**
 * Website text per language (independent from the planner's own language). Both languages must keep the same keys; missing keys fall back to English.
 */
export const UI = {
  en: {
    brand_tag: 'for e-ink', share: 'Copy share link', share_title: 'Copy a link that restores all of these settings', reset: 'Reset', generate: 'Generate PDF', ui_lang: 'Website language',
    hero_h: 'Your planner, built for your e-ink tablet.',
    hero_p: 'Hyperlinked PDF planners for Supernote, Boox and reMarkable. Pick any dates, choose the pages you need, watch the preview update, and download.',
    s_device: 'Device & orientation', model: 'Model', orientation: 'Orientation', portrait: 'Portrait', landscape: 'Landscape',
    s_period: 'Period', year: 'Year', full_year: 'Full year', month_pick: 'Month…', start_date: 'Start date', end_date: 'End date',
    period_hint: 'Any start and end date works: a quarter, a month, a school term or a custom range (up to 3 years).',
    days: '{n} days', day_one: '1 day',
    s_pages: 'Pages', c_year: 'Year', c_quarter: 'Quarter', c_month: 'Month', c_week: 'Week', c_day: 'Day', c_meetings: 'Meetings', c_todo: 'To-do',
    c_habits: 'Habits', c_notes: 'Notes', c_goals: 'Goals', c_budget: 'Budget', c_braindump: 'Brain dump', c_food: 'Food log',
    cover_settings: 'Cover settings',
    cover: 'Cover', cover_sub: 'A title page at the very start', cover_title: 'Cover title', cover_name: 'Name / subtitle', optional: 'optional', planner: 'Planner',
    cover_button: '"Open planner" button', cover_button_sub: 'A link on the cover that jumps to the first page', dump_pages: 'Brain dump pages',
    goals_pages: 'Goal pages', goals_per_page: 'Goals per page', habit_ph: 'Habit name', list_ph: 'List name', add_habit: 'Add habit', add_list: 'Add list', remove: 'Remove',
    details: 'Page details', meeting_pages: 'Meeting pages', todo_pages: 'To-do pages', notes_pages: 'Notes pages',
    day_starts: 'Day starts', day_ends: 'Day ends', slot: 'Schedule rows', slot60: 'Hourly', slot30: 'Every 30 min',
    notes_paper: 'Notes paper', lined: 'Lined', dotted: 'Dotted', grid: 'Grid', blank: 'Blank',
    habits_lbl: 'Habits', habits_hint: 'up to 10',
    todo_names: 'To-do list names', todo_names_hint: 'optional: one page per list, up to 10',
    meet_mode: 'Meeting pages', numbered: 'Numbered', weekly: 'Weekly (dated)', meet_name: 'Meeting name', meet_day: 'Meeting day',
    s_layout: 'Layout', tabs: 'Navigation tabs', left: 'Left', right: 'Right', week_start: 'Week starts on', monday: 'Monday', sunday: 'Sunday',
    time_format: 'Time format', t12: '12-hour', t24: '24-hour', tnone: 'No times',
    s_lang: 'Planner language & holidays', planner_lang: 'Planner language', holidays: 'Mark holidays for', none: 'None',
    s_style: 'Style', simple: 'Simple', simple_d: 'Clean sans-serif, thin lines', elegant: 'Elegant', elegant_d: 'Serif type, ornamental rules',
    modern: 'Modern', modern_d: 'Bold headers, rounded shapes',
    pv_cover: 'Cover', pv_year: 'Year', pv_quarter: 'Quarter', pv_month: 'Month', pv_week: 'Week', pv_day: 'Day', pv_habits: 'Habits', pv_budget: 'Budget',
    pv_todo: 'To-do', pv_goals: 'Goals', pv_braindump: 'Brain dump', pv_food: 'Food log', pv_meetings: 'Meetings', pv_meeting: 'Meeting note', pv_notes: 'Notes',
    m_updating: 'Updating…', m_generating: 'Generating PDF… this can take a few seconds.', m_done: 'Downloaded {name} ({mb} MB)',
    m_link: 'Share link copied', m_reset: 'Settings reset', m_pick: 'Select at least one page type.', m_hours: 'Day end must be after the start.',
    m_dates: 'Choose a valid start and end date (the end must not be before the start).', m_long: 'The range is longer than 3 years. Please shorten it.',
    m_copy: 'Copy this link:', m_fail: 'Generation failed.', m_prev_fail: 'Preview failed', file: 'File',
  },
  es: {
    brand_tag: 'para e-ink', share: 'Copiar enlace', share_title: 'Copia un enlace que restaura todos estos ajustes', reset: 'Restablecer', generate: 'Generar PDF', ui_lang: 'Idioma del sitio',
    hero_h: 'Tu planificador, hecho para tu tableta e-ink.',
    hero_p: 'Planificadores PDF con hipervínculos para Supernote, Boox y reMarkable. Elige cualquier fecha, las páginas que necesitas, mira la vista previa y descarga.',
    s_device: 'Dispositivo y orientación', model: 'Modelo', orientation: 'Orientación', portrait: 'Vertical', landscape: 'Horizontal',
    s_period: 'Periodo', year: 'Año', full_year: 'Año completo', month_pick: 'Mes…', start_date: 'Fecha de inicio', end_date: 'Fecha final',
    period_hint: 'Sirve cualquier fecha de inicio y fin: un trimestre, un mes, un ciclo escolar o un rango personalizado (hasta 3 años).',
    days: '{n} días', day_one: '1 día',
    s_pages: 'Páginas', c_year: 'Año', c_quarter: 'Trimestre', c_month: 'Mes', c_week: 'Semana', c_day: 'Día', c_meetings: 'Reuniones', c_todo: 'Tareas',
    c_habits: 'Hábitos', c_notes: 'Notas', c_goals: 'Metas', c_budget: 'Presupuesto', c_braindump: 'Descarga mental', c_food: 'Registro de comidas',
    cover_settings: 'Ajustes de portada',
    cover: 'Portada', cover_sub: 'Una página de título al inicio', cover_title: 'Título de portada', cover_name: 'Nombre / subtítulo', optional: 'opcional', planner: 'Planificador',
    cover_button: 'Botón "Abrir planificador"', cover_button_sub: 'Un enlace en la portada que salta a la primera página', dump_pages: 'Páginas de descarga mental',
    goals_pages: 'Páginas de metas', goals_per_page: 'Metas por página', habit_ph: 'Nombre del hábito', list_ph: 'Nombre de la lista', add_habit: 'Agregar hábito', add_list: 'Agregar lista', remove: 'Quitar',
    details: 'Detalles de páginas', meeting_pages: 'Páginas de reunión', todo_pages: 'Páginas de tareas', notes_pages: 'Páginas de notas',
    day_starts: 'El día empieza', day_ends: 'El día termina', slot: 'Filas de la agenda', slot60: 'Cada hora', slot30: 'Cada 30 min',
    notes_paper: 'Papel de notas', lined: 'Rayado', dotted: 'Punteado', grid: 'Cuadriculado', blank: 'En blanco',
    habits_lbl: 'Hábitos', habits_hint: 'hasta 10',
    todo_names: 'Nombres de listas de tareas', todo_names_hint: 'opcional: una página por lista, hasta 10',
    meet_mode: 'Páginas de reunión', numbered: 'Numeradas', weekly: 'Semanales (con fecha)', meet_name: 'Nombre de la reunión', meet_day: 'Día de la reunión',
    s_layout: 'Diseño', tabs: 'Pestañas de navegación', left: 'Izquierda', right: 'Derecha', week_start: 'La semana empieza el', monday: 'Lunes', sunday: 'Domingo',
    time_format: 'Formato de hora', t12: '12 horas', t24: '24 horas', tnone: 'Sin horas',
    s_lang: 'Idioma del planificador y festivos', planner_lang: 'Idioma del planificador', holidays: 'Marcar festivos de', none: 'Ninguno',
    s_style: 'Estilo', simple: 'Simple', simple_d: 'Sans-serif limpio, líneas finas', elegant: 'Elegante', elegant_d: 'Tipografía serif, filetes ornamentales',
    modern: 'Moderno', modern_d: 'Encabezados marcados, formas redondeadas',
    pv_cover: 'Portada', pv_year: 'Año', pv_quarter: 'Trimestre', pv_month: 'Mes', pv_week: 'Semana', pv_day: 'Día', pv_habits: 'Hábitos', pv_budget: 'Presupuesto',
    pv_todo: 'Tareas', pv_goals: 'Metas', pv_braindump: 'Descarga mental', pv_food: 'Comidas', pv_meetings: 'Reuniones', pv_meeting: 'Nota de reunión', pv_notes: 'Notas',
    m_updating: 'Actualizando…', m_generating: 'Generando PDF… puede tardar unos segundos.', m_done: 'Descargado {name} ({mb} MB)',
    m_link: 'Enlace copiado', m_reset: 'Ajustes restablecidos', m_pick: 'Selecciona al menos un tipo de página.', m_hours: 'El fin del día debe ser posterior al inicio.',
    m_dates: 'Elige fechas válidas (la final no puede ser anterior a la inicial).', m_long: 'El rango supera los 3 años. Acórtalo por favor.',
    m_copy: 'Copia este enlace:', m_fail: 'Error al generar.', m_prev_fail: 'Error en la vista previa', file: 'Archivo',
  },
};

/** Weekday names for the 'meeting day' dropdown; index 0 = Sunday. */
export const DAYS = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  es: ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'],
};
/** Month names for the month preset dropdown. */
export const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  es: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
};

let lang = 'en';
export const getLang = () => lang;
/** Switches the website language (unknown codes fall back to English). */
export function setLang(l) { lang = UI[l] ? l : 'en'; document.documentElement.lang = lang; }
/** Translates `key`; `{name}` placeholders are replaced from `vars`. */
export function t(key, vars) {
  let s = (UI[lang] && UI[lang][key]) || UI.en[key] || key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return s;
}
/**
 * Fills every element marked data-i18n (text), data-i18n-ph (placeholder) or data-i18n-title (tooltip).
 */
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
}
