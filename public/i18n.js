/**
 * Website text per language (independent from the planner's own language). Both languages must keep the same keys; missing keys fall back to English.
 */
export const UI = {
  en: {
    profiles: 'Saved profiles', profile_load: 'Load', profile_delete: 'Delete', profile_save: 'Save current', profile_name: 'Profile name',
    profile_pick: 'Choose a profile…', profile_none: 'No profiles saved yet', m_profile_saved: 'Profile “{name}” saved', m_profile_loaded: 'Profile “{name}” loaded',
    m_profile_replace: 'Replace the profile “{name}”?', m_profile_delete: 'Delete the profile “{name}”?', m_profile_fail: 'The browser could not save the profile.',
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
    s_lang: 'Language & Holidays', planner_lang: 'Planner language', holidays: 'Mark holidays for', none: 'None',
    s_style: 'Style', simple: 'Simple', simple_d: 'Clean sans-serif, thin lines', elegant: 'Elegant', elegant_d: 'Serif type, ornamental rules',
    modern: 'Modern', modern_d: 'Bold headers, rounded shapes',
    pv_cover: 'Cover', pv_contents: 'Contents', pv_weekov: 'Weeks overview', pv_habitsov: 'Habits overview', pv_foodov: 'Food overview', pv_budgetov: 'Budget overview', pv_meetov: 'Meetings overview', pv_goalsov: 'Goals overview', pv_dumpov: 'Brain dump overview', pv_todoov: 'To-do overview', pv_notesov: 'Notes overview', pv_year: 'Year', pv_quarter: 'Quarter', pv_month: 'Month', pv_week: 'Week', pv_day: 'Day', pv_habits: 'Habits', pv_budget: 'Budget',
    pv_todo: 'To-do', pv_goals: 'Goals', pv_braindump: 'Brain dump', pv_food: 'Food log', pv_meetings: 'Meetings', pv_meeting: 'Meeting note', pv_notes: 'Notes',
    m_updating: 'Updating…', m_generating: 'Generating PDF… this can take a few seconds.', m_done: 'Downloaded {name} ({mb} MB)',
    m_link: 'Share link copied', m_reset: 'Settings reset', m_pick: 'Select at least one page type.', m_hours: 'Day end must be after the start.',
    m_dates: 'Choose a valid start and end date (the end must not be before the start).', m_long: 'The range is longer than 3 years. Please shorten it.',
    m_copy: 'Copy this link:', m_fail: 'Generation failed.', m_prev_fail: 'Preview failed', file: 'File',
    custom: 'Custom', px_width: 'Width (px)', px_height: 'Height (px)', ppi: 'Density (PPI)',
    custom_hint: 'A width larger than the height makes a landscape page. PPI sets the physical size; check your device specs.',
    weekends: 'Highlight weekends', weekends_sub: 'Shade Saturdays and Sundays',
    scale: 'Scale live preview', scale_title: 'On: small screens look small. Off: every page fills the preview.', zoom: 'View full screen',
    lay_day: 'Day page sections', lay_week: 'Week page sections', lay_month: 'Month page sections', lay_quarter: 'Quarter page sections',
    sn_schedule: 'Schedule', sn_todo: 'To-do', sn_habits: 'Habits', sn_notes: 'Notes', sn_days: 'Days', sn_priorities: 'Priorities',
    sn_calendar: 'Calendar', sn_holidays: 'Holidays', sn_calendars: 'Calendars', sn_goals: 'Goals',
    page_margins: 'Page margins (pixels)', page_margins_hint: 'Empty = automatic (the grey number). Toolbar space is subtracted from the margin on its side. Beside the side tabs, the margin is the gap to the tabs. The cover is not affected.',
    toolbar: 'Leave space for the toolbar', toolbar_sub: 'Keeps a blank strip under your device\'s toolbar', toolbar_size: 'Toolbar size', toolbar_side: 'Location',
    toolbar_approx: 'Preset sizes are approximate (not published by the makers). Check on your device and use Custom if needed.',
    margins: 'Empty space (pixels)', top: 'Top', bottom: 'Bottom', margins_hint: 'Screen pixels kept blank on each edge of every page, for example under a Supernote toolbar.',
    spacing: 'Line / dot / grid spacing (pixels)', automatic: 'Automatic', tab_hint: 'Untick a section to remove it from the side tabs.', show_tab: 'Show in the side tabs',
    contents_required: 'The Contents page is required while a section is removed from the side tabs, so that section stays reachable.',
    c_contents: 'Contents', marker: 'Marked days', circles: 'Circles', squares: 'Squares', tab_order: 'Side tab', tab_reset: 'Default', meet_types: 'Meeting types', add_meet: 'Add meeting type', meet_hint: 'Each type gets its own set of pages (up to 10 types).', estimate: '{pages} pages · ~{mb} MB', pv_meetmenu: 'Meeting types', tab_months: 'Months', move_up: 'Move up', move_down: 'Move down',
    lay_budget: 'Budget page sections', lay_braindump: 'Brain dump page sections', lay_meeting: 'Meeting note sections',
    sn_calendar_day: 'Month calendar', sn_income: 'Income', sn_expenses: 'Expenses', sn_summary: 'Summary', sn_free: 'Free writing', sn_sort: 'Sorting', sn_details: 'Details', sn_agenda: 'Agenda', sn_actions: 'Action items',
    lay_pos: 'Horizontal placement', z_left: 'Left', z_right: 'Right', z_full: 'Full width',
    lay_include: 'Include', lay_name: 'Section name', lay_size: 'Share of the page', lay_reset: 'Default layout', lay_need_habits: 'Select the Habits page to use this.',
  },
  es: {
    profiles: 'Perfiles guardados', profile_load: 'Cargar', profile_delete: 'Borrar', profile_save: 'Guardar actual', profile_name: 'Nombre del perfil',
    profile_pick: 'Elige un perfil…', profile_none: 'Aún no hay perfiles', m_profile_saved: 'Perfil «{name}» guardado', m_profile_loaded: 'Perfil «{name}» cargado',
    m_profile_replace: '¿Reemplazar el perfil «{name}»?', m_profile_delete: '¿Borrar el perfil «{name}»?', m_profile_fail: 'El navegador no pudo guardar el perfil.',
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
    s_lang: 'Idioma y festivos', planner_lang: 'Idioma del planificador', holidays: 'Marcar festivos de', none: 'Ninguno',
    s_style: 'Estilo', simple: 'Simple', simple_d: 'Sans-serif limpio, líneas finas', elegant: 'Elegante', elegant_d: 'Tipografía serif, filetes ornamentales',
    modern: 'Moderno', modern_d: 'Encabezados marcados, formas redondeadas',
    pv_cover: 'Portada', pv_contents: 'Contenido', pv_weekov: 'Resumen de semanas', pv_habitsov: 'Resumen de hábitos', pv_foodov: 'Resumen de comidas', pv_budgetov: 'Resumen de presupuesto', pv_meetov: 'Resumen de reuniones', pv_goalsov: 'Resumen de metas', pv_dumpov: 'Resumen de descarga mental', pv_todoov: 'Resumen de tareas', pv_notesov: 'Resumen de notas', pv_year: 'Año', pv_quarter: 'Trimestre', pv_month: 'Mes', pv_week: 'Semana', pv_day: 'Día', pv_habits: 'Hábitos', pv_budget: 'Presupuesto',
    pv_todo: 'Tareas', pv_goals: 'Metas', pv_braindump: 'Descarga mental', pv_food: 'Comidas', pv_meetings: 'Reuniones', pv_meeting: 'Nota de reunión', pv_notes: 'Notas',
    m_updating: 'Actualizando…', m_generating: 'Generando PDF… puede tardar unos segundos.', m_done: 'Descargado {name} ({mb} MB)',
    m_link: 'Enlace copiado', m_reset: 'Ajustes restablecidos', m_pick: 'Selecciona al menos un tipo de página.', m_hours: 'El fin del día debe ser posterior al inicio.',
    m_dates: 'Elige fechas válidas (la final no puede ser anterior a la inicial).', m_long: 'El rango supera los 3 años. Acórtalo por favor.',
    m_copy: 'Copia este enlace:', m_fail: 'Error al generar.', m_prev_fail: 'Error en la vista previa', file: 'Archivo',
    custom: 'Personalizado', px_width: 'Ancho (px)', px_height: 'Alto (px)', ppi: 'Densidad (PPI)',
    custom_hint: 'Un ancho mayor que el alto crea una página horizontal. El PPI define el tamaño físico; consulta las especificaciones.',
    weekends: 'Resaltar fines de semana', weekends_sub: 'Sombrea sábados y domingos',
    scale: 'Escalar vista previa', scale_title: 'Activado: las pantallas pequeñas se ven pequeñas. Desactivado: la página llena la vista previa.', zoom: 'Ver en pantalla completa',
    lay_day: 'Secciones del día', lay_week: 'Secciones de la semana', lay_month: 'Secciones del mes', lay_quarter: 'Secciones del trimestre',
    sn_schedule: 'Agenda', sn_todo: 'Tareas', sn_habits: 'Hábitos', sn_notes: 'Notas', sn_days: 'Días', sn_priorities: 'Prioridades',
    sn_calendar: 'Calendario', sn_holidays: 'Festivos', sn_calendars: 'Calendarios', sn_goals: 'Metas',
    page_margins: 'Márgenes de página (píxeles)', page_margins_hint: 'Vacío = automático (el número gris). El espacio de la barra se resta del margen de su lado. Junto a las pestañas, el margen es la separación con ellas. La portada no cambia.',
    toolbar: 'Dejar espacio para la barra', toolbar_sub: 'Deja una franja en blanco bajo la barra del dispositivo', toolbar_size: 'Tamaño de la barra', toolbar_side: 'Ubicación',
    toolbar_approx: 'Los tamaños son aproximados (los fabricantes no los publican). Compruébalo en tu dispositivo y usa Personalizado si hace falta.',
    margins: 'Espacio vacío (píxeles)', top: 'Arriba', bottom: 'Abajo', margins_hint: 'Píxeles de pantalla que quedan en blanco en cada borde, por ejemplo bajo la barra de Supernote.',
    spacing: 'Separación de líneas / puntos / cuadrícula (píxeles)', automatic: 'Automática', tab_hint: 'Desmarca una sección para quitarla de las pestañas laterales.', show_tab: 'Mostrar en las pestañas',
    contents_required: 'La página de Contenido es obligatoria mientras haya una sección fuera de las pestañas, para poder llegar a ella.',
    c_contents: 'Contenido', marker: 'Días marcados', circles: 'Círculos', squares: 'Cuadrados', tab_order: 'Pestañas laterales', tab_reset: 'Predeterminado', meet_types: 'Tipos de reunión', add_meet: 'Agregar tipo de reunión', meet_hint: 'Cada tipo tiene sus propias páginas (hasta 10 tipos).', estimate: '{pages} páginas · ~{mb} MB', pv_meetmenu: 'Tipos de reunión', tab_months: 'Meses', move_up: 'Subir', move_down: 'Bajar',
    lay_budget: 'Secciones del presupuesto', lay_braindump: 'Secciones de descarga mental', lay_meeting: 'Secciones de la nota de reunión',
    sn_calendar_day: 'Calendario del mes', sn_income: 'Ingresos', sn_expenses: 'Gastos', sn_summary: 'Resumen', sn_free: 'Escritura libre', sn_sort: 'Clasificación', sn_details: 'Datos', sn_agenda: 'Temas', sn_actions: 'Acciones',
    lay_pos: 'Colocación horizontal', z_left: 'Izquierda', z_right: 'Derecha', z_full: 'Ancho completo',
    lay_include: 'Incluir', lay_name: 'Nombre de la sección', lay_size: 'Parte de la página', lay_reset: 'Diseño original', lay_need_habits: 'Selecciona la página Hábitos para usarla.',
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
