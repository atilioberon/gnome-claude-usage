// Historial local de snapshots de uso y agregación de los últimos 7 días.
// Snapshot: { t: epochMs, w: { five_hour: 42, seven_day: 63, ... } }

import { dateKey, addDaysToKey, weekdayInitialFromKey, weekdayNameFromKey } from "./time-format.js";

export const DEDUPE_MS = 15 * 60_000;
export const RETENTION_MS = 30 * 24 * 60 * 60_000;

function sameValues(a, b) {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

export function snapshotFromWindows(windows, t) {
  const w = {};
  for (const win of windows ?? []) w[win.id] = win.percent;
  return { t, w };
}

/** Agrega un snapshot (si corresponde) y aplica la retención. Devuelve un array nuevo. */
export function addSnapshot(snapshots, windows, now) {
  const list = (snapshots ?? []).filter((s) => s && now - s.t <= RETENTION_MS);
  const snap = snapshotFromWindows(windows, now);
  const last = list[list.length - 1];
  if (last && now - last.t < DEDUPE_MS && sameValues(last.w, snap.w)) return list;
  list.push(snap);
  return list;
}

/**
 * Últimos 7 días calendario locales (del más viejo a hoy).
 * @returns {Array<{key, initial, name, weeklyMax: number|null, sessionMax: number|null, isToday: boolean}>}
 */
export function lastSevenDays(snapshots, now, timeZone) {
  const today = dateKey(now, timeZone);
  const days = [];
  const byKey = new Map();
  for (let i = 6; i >= 0; i--) {
    const key = addDaysToKey(today, -i);
    const day = {
      key,
      initial: weekdayInitialFromKey(key),
      name: weekdayNameFromKey(key),
      weeklyMax: null,
      sessionMax: null,
      isToday: i === 0,
    };
    days.push(day);
    byKey.set(key, day);
  }
  for (const s of snapshots ?? []) {
    const day = byKey.get(dateKey(s.t, timeZone));
    if (!day) continue;
    if (typeof s.w.seven_day === "number") day.weeklyMax = Math.max(day.weeklyMax ?? 0, s.w.seven_day);
    if (typeof s.w.five_hour === "number") day.sessionMax = Math.max(day.sessionMax ?? 0, s.w.five_hour);
  }
  return days;
}

/** "martes: semanal máx. 48% · sesión máx. 96%" */
export function describeDay(day) {
  if (day.weeklyMax === null && day.sessionMax === null) return `${day.name}: sin datos`;
  const parts = [];
  if (day.weeklyMax !== null) parts.push(`semanal máx. ${day.weeklyMax}%`);
  if (day.sessionMax !== null) parts.push(`sesión máx. ${day.sessionMax}%`);
  return `${day.name}: ${parts.join(" · ")}`;
}
