'use strict';
/**
 * Holiday tables, computed from rules (fixed dates, "n-th weekday of a month", Easter-relative) so they work
 * for any year. Each list row is [month (0-based), day, type, English name, Spanish name].
 * The data is informational: check official calendars before relying on it, and note that holidays that fall on
 * a weekend are not moved to the nearest weekday.
 */
/**
 * Countries offered in the UI. 'none' disables holiday marking. Add a country here and in holidaysFor().
 */
const COUNTRIES = [
  { id: 'none', name: 'None' },
  { id: 'US', name: 'United States' },
  { id: 'MX', name: 'México' },
  { id: 'CA', name: 'Canada' },
  { id: 'GB', name: 'United Kingdom' },
  { id: 'ES', name: 'España' },
];

/** Weekday (0 = Sunday) of a date, computed in UTC. */
const utcDow = (y, m, d) => new Date(Date.UTC(y, m, d)).getUTCDay();

/**
 * Day of month of the n-th (1-based) given weekday (0 = Sunday) of a month, e.g. the 3rd Monday of January.
 */
function nth(y, m, dow, n) {
  const first = utcDow(y, m, 1);
  return 1 + ((dow - first + 7) % 7) + (n - 1) * 7;
}
/** Day of month of the last given weekday of a month, e.g. the last Monday of May. */
function last(y, m, dow) {
  const len = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return len - ((utcDow(y, m, len) - dow + 7) % 7);
}
/**
 * Gregorian Easter Sunday for year `y` (Anonymous / Meeus algorithm). Returns { m (0-based), d }.
 */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const mm = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * mm + 114) / 31) - 1;
  const day = ((h + l - 7 * mm + 114) % 31) + 1;
  return { m: month, d: day };
}
/**
 * Date `delta` days after (m, d) in year y, as { m, d }; used for Easter-relative days such as Good Friday.
 */
function shift(y, m, d, delta) {
  const dt = new Date(Date.UTC(y, m, d + delta));
  return { m: dt.getUTCMonth(), d: dt.getUTCDate() };
}

/**
 * United States: federal holidays plus common observances. Rows are [month(0-based), day, type, English name, Spanish name].
 */
function usList(y) {
  const L = [
    [0, 1, 'h', 'New Year\'s Day', 'Año Nuevo'],
    [1, nth(y, 1, 1, 3), 'h', 'Presidents\' Day', 'Día de los Presidentes'],
    [4, last(y, 4, 1), 'h', 'Memorial Day', 'Día de los Caídos (Memorial Day)'],
    [6, 4, 'h', 'Independence Day', 'Día de la Independencia (EE. UU.)'],
    [8, nth(y, 8, 1, 1), 'h', 'Labor Day', 'Día del Trabajo (EE. UU.)'],
    [9, nth(y, 9, 1, 2), 'h', 'Columbus Day', 'Día de la Raza / Colón'],
    [10, 11, 'h', 'Veterans Day', 'Día de los Veteranos'],
    [10, nth(y, 10, 4, 4), 'h', 'Thanksgiving', 'Día de Acción de Gracias'],
    [11, 25, 'h', 'Christmas Day', 'Navidad'],
    [1, 14, 'o', 'Valentine\'s Day', 'Día de San Valentín'],
    [4, nth(y, 4, 0, 2), 'o', 'Mother\'s Day', 'Día de las Madres'],
    [5, nth(y, 5, 0, 3), 'o', 'Father\'s Day', 'Día del Padre'],
    [9, 31, 'o', 'Halloween', 'Halloween'],
  ];
  if (y >= 1986) L.push([0, nth(y, 0, 1, 3), 'h', 'Martin Luther King Jr. Day', 'Día de Martin Luther King Jr.']);
  if (y >= 2021) L.push([5, 19, 'h', 'Juneteenth', 'Juneteenth (Día de la Emancipación)']);
  const e = easter(y);
  L.push([e.m, e.d, 'o', 'Easter Sunday', 'Domingo de Pascua']);
  return L;
}

/**
 * Mexico: statutory holidays (Ley Federal del Trabajo), including the movable Monday holidays, plus common observances.
 */
function mxList(y) {
  const L = [
    [0, 1, 'h', 'New Year\'s Day', 'Año Nuevo'],
    [1, nth(y, 1, 1, 1), 'h', 'Constitution Day', 'Día de la Constitución'],
    [2, nth(y, 2, 1, 3), 'h', 'Benito Juárez\'s Birthday', 'Natalicio de Benito Juárez'],
    [4, 1, 'h', 'Labor Day', 'Día del Trabajo'],
    [8, 16, 'h', 'Independence Day', 'Día de la Independencia'],
    [10, nth(y, 10, 1, 3), 'h', 'Revolution Day', 'Día de la Revolución'],
    [11, 25, 'h', 'Christmas Day', 'Navidad'],
    [1, 2, 'o', 'Candlemas', 'Día de la Candelaria'],
    [1, 14, 'o', 'Valentine\'s Day', 'Día del Amor y la Amistad'],
    [1, 24, 'o', 'Flag Day', 'Día de la Bandera'],
    [3, 30, 'o', 'Children\'s Day', 'Día del Niño'],
    [4, 5, 'o', 'Cinco de Mayo', 'Batalla de Puebla (5 de mayo)'],
    [4, 10, 'o', 'Mother\'s Day', 'Día de las Madres'],
    [5, nth(y, 5, 0, 3), 'o', 'Father\'s Day', 'Día del Padre'],
    [10, 2, 'o', 'Day of the Dead', 'Día de Muertos'],
    [11, 12, 'o', 'Our Lady of Guadalupe', 'Día de la Virgen de Guadalupe'],
  ];
  // Presidential inauguration: Oct 1 every six years (2018, 2024, 2030, ...)
  if (y >= 1970 && (y - 2024) % 6 === 0) {
    L.push([9, 1, 'h', 'Presidential Inauguration', 'Transmisión del Poder Ejecutivo']);
  }
  const e = easter(y);
  const jue = shift(y, e.m, e.d, -3), vie = shift(y, e.m, e.d, -2);
  L.push([jue.m, jue.d, 'o', 'Holy Thursday', 'Jueves Santo']);
  L.push([vie.m, vie.d, 'o', 'Good Friday', 'Viernes Santo']);
  L.push([e.m, e.d, 'o', 'Easter Sunday', 'Domingo de Pascua']);
  return L;
}


/** Canada: federal holidays plus common observances (provincial holidays are not included). */
function caList(y) {
  const e = easter(y);
  const gf = shift(y, e.m, e.d, -2);
  // Victoria Day: the Monday on or before May 24
  const vic = 24 - ((utcDow(y, 4, 24) - 1 + 7) % 7);
  const L = [
    [0, 1, 'h', 'New Year\'s Day', 'Año Nuevo'],
    [gf.m, gf.d, 'h', 'Good Friday', 'Viernes Santo'],
    [4, vic, 'h', 'Victoria Day', 'Día de la Reina Victoria'],
    [6, 1, 'h', 'Canada Day', 'Día de Canadá'],
    [8, nth(y, 8, 1, 1), 'h', 'Labour Day', 'Día del Trabajo'],
    [9, nth(y, 9, 1, 2), 'h', 'Thanksgiving', 'Acción de Gracias (Canadá)'],
    [10, 11, 'h', 'Remembrance Day', 'Día del Recuerdo'],
    [11, 25, 'h', 'Christmas Day', 'Navidad'],
    [11, 26, 'h', 'Boxing Day', 'Día de San Esteban'],
    [1, 14, 'o', 'Valentine\'s Day', 'Día de San Valentín'],
    [4, nth(y, 4, 0, 2), 'o', 'Mother\'s Day', 'Día de las Madres'],
    [5, nth(y, 5, 0, 3), 'o', 'Father\'s Day', 'Día del Padre'],
    [9, 31, 'o', 'Halloween', 'Halloween'],
    [e.m, e.d, 'o', 'Easter Sunday', 'Domingo de Pascua'],
  ];
  if (y >= 2021) L.push([8, 30, 'h', 'Truth and Reconciliation Day', 'Día de la Verdad y la Reconciliación']);
  return L;
}

/**
 * United Kingdom (England and Wales bank holidays); substitute days for weekends are not applied.
 */
function gbList(y) {
  const e = easter(y);
  const gf = shift(y, e.m, e.d, -2), em = shift(y, e.m, e.d, 1), mo = shift(y, e.m, e.d, -21);
  return [
    [0, 1, 'h', 'New Year\'s Day', 'Año Nuevo'],
    [gf.m, gf.d, 'h', 'Good Friday', 'Viernes Santo'],
    [em.m, em.d, 'h', 'Easter Monday', 'Lunes de Pascua'],
    [4, nth(y, 4, 1, 1), 'h', 'Early May Bank Holiday', 'Festivo de principios de mayo'],
    [4, last(y, 4, 1), 'h', 'Spring Bank Holiday', 'Festivo de primavera'],
    [7, last(y, 7, 1), 'h', 'Summer Bank Holiday', 'Festivo de verano'],
    [11, 25, 'h', 'Christmas Day', 'Navidad'],
    [11, 26, 'h', 'Boxing Day', 'Día de San Esteban'],
    [1, 14, 'o', 'Valentine\'s Day', 'Día de San Valentín'],
    [mo.m, mo.d, 'o', 'Mother\'s Day', 'Día de las Madres (Reino Unido)'],
    [5, nth(y, 5, 0, 3), 'o', 'Father\'s Day', 'Día del Padre'],
    [9, 31, 'o', 'Halloween', 'Halloween'],
    [10, 5, 'o', 'Bonfire Night', 'Noche de las Hogueras'],
    [e.m, e.d, 'o', 'Easter Sunday', 'Domingo de Pascua'],
  ];
}

/** Spain: national holidays only (regional and local holidays differ and are not included). */
function esList(y) {
  const e = easter(y);
  const gf = shift(y, e.m, e.d, -2), ht = shift(y, e.m, e.d, -3);
  return [
    [0, 1, 'h', 'New Year\'s Day', 'Año Nuevo'],
    [0, 6, 'h', 'Epiphany', 'Epifanía del Señor (Reyes)'],
    [gf.m, gf.d, 'h', 'Good Friday', 'Viernes Santo'],
    [4, 1, 'h', 'Labour Day', 'Fiesta del Trabajo'],
    [7, 15, 'h', 'Assumption of Mary', 'Asunción de la Virgen'],
    [9, 12, 'h', 'National Day of Spain', 'Fiesta Nacional de España'],
    [10, 1, 'h', 'All Saints\' Day', 'Todos los Santos'],
    [11, 6, 'h', 'Constitution Day', 'Día de la Constitución'],
    [11, 8, 'h', 'Immaculate Conception', 'Inmaculada Concepción'],
    [11, 25, 'h', 'Christmas Day', 'Navidad'],
    [ht.m, ht.d, 'o', 'Holy Thursday', 'Jueves Santo'],
    [e.m, e.d, 'o', 'Easter Sunday', 'Domingo de Pascua'],
    [1, 14, 'o', 'Valentine\'s Day', 'Día de San Valentín'],
    [2, 19, 'o', 'Father\'s Day', 'Día del Padre'],
    [4, nth(y, 4, 0, 1), 'o', 'Mother\'s Day', 'Día de la Madre'],
  ];
}

/**
 * Holidays for a country and year as `{ 'month-day': { name, type } }` (month is 0-based), with names in the
 * planner language. type 'h' = official holiday, 'o' = observance. Several holidays on one day are merged.
 */
function holidaysFor(country, year, lang) {
  const out = {};
  let list = [];
  if (country === 'US') list = usList(year);
  else if (country === 'MX') list = mxList(year);
  else if (country === 'CA') list = caList(year);
  else if (country === 'GB') list = gbList(year);
  else if (country === 'ES') list = esList(year);
  const li = lang === 'es' ? 4 : 3;
  for (const it of list) {
    const key = `${it[0]}-${it[1]}`;
    const name = it[li], type = it[2];
    if (!out[key]) out[key] = { name, type };
    else {
      out[key].name += ' / ' + name;
      if (type === 'h') out[key].type = 'h';
    }
  }
  return out;
}

module.exports = { COUNTRIES, holidaysFor };
