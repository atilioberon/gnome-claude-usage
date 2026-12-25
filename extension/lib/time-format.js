// Formateo de fechas y cuentas regresivas en español.
// Todas las funciones reciben `now` (ms o Date) y un `timeZone` opcional para poder testearlas.

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const fmtCache = new Map();
function fmt(locale, opts) {
  const key = locale + JSON.stringify(opts);
  if (!fmtCache.has(key)) fmtCache.set(key, new Intl.DateTimeFormat(locale, opts));
  return fmtCache.get(key);
}

const toMs = (d) => (d instanceof Date ? d.getTime() : typeof d === "string" ? Date.parse(d) : d);

/** Clave de fecha local "YYYY-MM-DD" en la zona indicada (o la del sistema). */
export function dateKey(date, timeZone) {
  return fmt("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(toMs(date));
}

/** Suma `n` días calendario a una clave "YYYY-MM-DD". */
export function addDaysToKey(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function formatClock(date, timeZone) {
  return fmt("es", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(toMs(date));
}

export function weekdayName(date, timeZone) {
  return fmt("es", { timeZone, weekday: "long" }).format(toMs(date));
}

/** Nombre del día de una clave "YYYY-MM-DD" (sin depender de zona horaria). */
export function weekdayNameFromKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return fmt("es", { timeZone: "UTC", weekday: "long" }).format(Date.UTC(y, m - 1, d, 12));
}

const INITIALS = ["D", "L", "M", "M", "J", "V", "S"]; // domingo..sábado
export function weekdayInitialFromKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return INITIALS[new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()];
}

/**
 * Cuándo se reinicia, en palabras: "a las 18:40", "hoy a las 18:40", "mañana 09:00", "el jueves 09:00".
 * Para la sesión de 5 h, si es hoy se usa "a las HH:MM".
 */
export function formatResetWhen(resetsAt, now, { kind = "weekly", timeZone } = {}) {
  if (!resetsAt) return null;
  const t = toMs(resetsAt);
  const clock = formatClock(t, timeZone);
  const today = dateKey(now, timeZone);
  const day = dateKey(t, timeZone);
  if (day === today) return kind === "session" ? `a las ${clock}` : `hoy a las ${clock}`;
  if (day === addDaysToKey(today, 1)) return `mañana ${clock}`;
  return `el ${weekdayName(t, timeZone)} ${clock}`;
}

/** "en 3 d 4 h", "en 2 h 15 min", "en 7 min", "en menos de 1 min". */
export function formatCountdown(resetsAt, now) {
  if (!resetsAt) return null;
  const diff = toMs(resetsAt) - toMs(now);
  if (diff <= 0) return "ahora";
  if (diff < MIN) return "en menos de 1 min";
  const d = Math.floor(diff / DAY);
  const h = Math.floor((diff % DAY) / HOUR);
  const m = Math.floor((diff % HOUR) / MIN);
  if (d > 0) return h > 0 ? `en ${d} d ${h} h` : `en ${d} d`;
  if (h > 0) return m > 0 ? `en ${h} h ${m} min` : `en ${h} h`;
  return `en ${m} min`;
}

/** Línea completa de reinicio: "Se reinicia el jueves 09:00 · en 3 d 4 h". */
export function formatResetLine(resetsAt, now, opts = {}) {
  if (!resetsAt) return "Aún no comenzó";
  if (toMs(resetsAt) <= toMs(now)) return "Reiniciándose…";
  return `Se reinicia ${formatResetWhen(resetsAt, now, opts)} · ${formatCountdown(resetsAt, now)}`;
}

/** "Actualizado recién", "Actualizado hace 10 min", "hace 2 h", "hace 3 d". */
export function formatAgo(ts, now) {
  if (!ts) return "Sin datos todavía";
  const diff = Math.max(0, toMs(now) - toMs(ts));
  if (diff < MIN) return "Actualizado recién";
  if (diff < HOUR) return `Actualizado hace ${Math.floor(diff / MIN)} min`;
  if (diff < DAY) return `Actualizado hace ${Math.floor(diff / HOUR)} h`;
  return `Actualizado hace ${Math.floor(diff / DAY)} d`;
}

/** Texto para lectores de pantalla: "Semanal, 63 por ciento usado, se reinicia el jueves 09:00". */
export function describeWindow(w, now, timeZone) {
  const base = `${w.label}, ${w.percent} por ciento usado`;
  if (!w.resetsAt) return `${base}, aún no comenzó`;
  return `${base}, se reinicia ${formatResetWhen(w.resetsAt, now, { kind: w.kind, timeZone })}`;
}
