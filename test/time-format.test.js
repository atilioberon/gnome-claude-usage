import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatResetWhen, formatCountdown, formatResetLine, formatAgo, describeWindow,
  dateKey, addDaysToKey, weekdayInitialFromKey, weekdayNameFromKey,
} from "../extension/lib/time-format.js";

const TZ = "America/Argentina/Buenos_Aires"; // UTC-3, sin horario de verano
// Lunes 14/12/2026 16:25 en Buenos Aires = 19:25Z
const MONDAY = Date.parse("2026-12-14T19:25:00Z");

test("sesión hoy: 'Se reinicia a las 18:40 · en 2 h 15 min'", () => {
  const reset = "2026-12-14T21:40:00Z"; // 18:40 local
  assert.equal(formatResetLine(reset, MONDAY, { kind: "session", timeZone: TZ }), "Se reinicia a las 18:40 · en 2 h 15 min");
});

test("semanal otro día: 'Se reinicia el jueves 09:00 · en 3 d 4 h'", () => {
  // Lunes 05:00 local → jueves 09:00 local
  const now = Date.parse("2026-12-14T08:00:00Z");
  const reset = "2026-12-17T12:00:00Z";
  assert.equal(formatResetLine(reset, now, { kind: "weekly", timeZone: TZ }), "Se reinicia el jueves 09:00 · en 3 d 4 h");
});

test("semanal mañana: 'Se reinicia mañana 09:00'", () => {
  const reset = "2026-12-15T12:00:00Z";
  assert.equal(formatResetWhen(reset, MONDAY, { kind: "weekly", timeZone: TZ }), "mañana 09:00");
  assert.match(formatResetLine(reset, MONDAY, { timeZone: TZ }), /^Se reinicia mañana 09:00 · en /);
});

test("semanal hoy usa 'hoy a las'", () => {
  assert.equal(formatResetWhen("2026-12-14T23:00:00Z", MONDAY, { kind: "weekly", timeZone: TZ }), "hoy a las 20:00");
});

test("sesión que se reinicia pasada la medianoche local dice 'mañana'", () => {
  const now = Date.parse("2026-12-15T01:30:00Z"); // 22:30 local lunes
  assert.equal(formatResetWhen("2026-12-15T04:00:00Z", now, { kind: "session", timeZone: TZ }), "mañana 01:00");
});

test("cuenta regresiva con 2 unidades", () => {
  const n = 0;
  assert.equal(formatCountdown(30_000, n), "en menos de 1 min");
  assert.equal(formatCountdown(7 * 60_000, n), "en 7 min");
  assert.equal(formatCountdown(2 * 3600_000, n), "en 2 h");
  assert.equal(formatCountdown(3 * 86400_000, n), "en 3 d");
  assert.equal(formatCountdown(-1, n), "ahora");
  assert.equal(formatCountdown(null, n), null);
});

test("sin reinicio → 'Aún no comenzó'", () => {
  assert.equal(formatResetLine(null, MONDAY), "Aún no comenzó");
});

test("formatAgo", () => {
  assert.equal(formatAgo(MONDAY - 20_000, MONDAY), "Actualizado recién");
  assert.equal(formatAgo(MONDAY - 10 * 60_000, MONDAY), "Actualizado hace 10 min");
  assert.equal(formatAgo(MONDAY - 3 * 3600_000, MONDAY), "Actualizado hace 3 h");
  assert.equal(formatAgo(null, MONDAY), "Sin datos todavía");
});

test("descripción accesible", () => {
  const now = Date.parse("2026-12-14T08:00:00Z");
  const w = { label: "Semanal", kind: "weekly", percent: 63, resetsAt: "2026-12-17T12:00:00Z" };
  assert.equal(describeWindow(w, now, TZ), "Semanal, 63 por ciento usado, se reinicia el jueves 09:00");
});

test("utilidades de fecha", () => {
  assert.equal(dateKey(Date.parse("2026-12-15T02:00:00Z"), TZ), "2026-12-14");
  assert.equal(addDaysToKey("2026-12-31", 1), "2027-01-01");
  assert.equal(weekdayInitialFromKey("2026-12-14"), "L");
  assert.equal(weekdayInitialFromKey("2026-12-20"), "D");
  assert.equal(weekdayNameFromKey("2026-12-15"), "martes");
});
