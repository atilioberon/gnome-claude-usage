import { test } from "node:test";
import assert from "node:assert/strict";
import { badgeView, BADGE_COLORS, buildMessage } from "../extension/lib/view.js";

const st = (status, s, w) => ({
  status,
  lastGood: { windows: [
    { id: "five_hour", label: "Sesión (5 h)", kind: "session", percent: s, resetsAt: null },
    { id: "seven_day", label: "Semanal", kind: "weekly", percent: w, resetsAt: null },
  ] },
});

test("modo sesión muestra el % de 5h", () => {
  const v = badgeView(st("ok", 42, 63), "session");
  assert.equal(v.text, "42");
  assert.equal(v.bg, BADGE_COLORS.normal.bg);
  assert.equal(v.title, "Claude: sesión 42% · semanal 63%");
});

test("modo ventana más exigida", () => {
  const v = badgeView(st("ok", 30, 91), "max");
  assert.equal(v.text, "91");
  assert.equal(v.bg, BADGE_COLORS.crit.bg);
});

test("nivel crítico y advertencia", () => {
  assert.equal(badgeView(st("ok", 95, 1), "session").bg, BADGE_COLORS.crit.bg);
  assert.equal(badgeView(st("ok", 80, 1), "session").bg, BADGE_COLORS.warn.bg);
});

test("sin sesión → '!' crítico; red caída conserva el valor", () => {
  const v = badgeView(st("no-session", 42, 63), "session");
  assert.equal(v.text, "!");
  assert.equal(v.bg, BADGE_COLORS.crit.bg);
  assert.equal(badgeView(st("network", 42, 63), "session").text, "42");
  assert.match(badgeView(st("network", 42, 63), "session").title, /sin conexión/);
});

test("modo off oculta el badge; sin datos no muestra texto", () => {
  assert.equal(badgeView(st("ok", 42, 63), "off").text, "");
  assert.equal(badgeView({ status: null, lastGood: null }, "session").text, "");
});

test("tooltip con reinicio de sesión", () => {
  const now = Date.parse("2026-12-14T19:25:00Z");
  const s = st("ok", 42, 63);
  s.lastGood.windows[0].resetsAt = new Date(now + 2 * 3600_000).toISOString();
  assert.match(badgeView(s, "session", now).title, /^Claude: sesión 42% \(reinicia \d\d:\d\d\) · semanal 63%$/);
});

test("mensajes de notificación", () => {
  const now = Date.parse("2026-12-14T19:25:00Z");
  const tz = "America/Argentina/Buenos_Aires";
  const m = buildMessage({ type: "threshold", kind: "session", label: "Sesión (5 h)", percent: 78, resetsAt: "2026-12-14T21:40:00Z" }, now, tz);
  assert.equal(m.message, "Sesión de Claude al 78% · se reinicia a las 18:40");
  assert.equal(buildMessage({ type: "reset", kind: "session" }).message, "Tu sesión de Claude se restableció");
  assert.equal(buildMessage({ type: "reset", kind: "weekly-model", label: "Semanal · Opus" }).message, "Tu límite semanal de Opus se restableció");
});
