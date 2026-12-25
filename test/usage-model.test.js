import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseUsage, clampPercent } from "../extension/lib/usage-model.js";

const fx = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url)));

test("respuesta con sesión y semanal (plan Pro)", () => {
  const r = parseUsage(fx("usage-pro"));
  assert.equal(r.ok, true);
  assert.deepEqual(r.windows.map((w) => [w.id, w.label, w.percent]), [
    ["five_hour", "Sesión (5 h)", 42],
    ["seven_day", "Semanal", 63],
  ]);
  assert.equal(r.windows[0].resetsAt, "2026-12-14T21:40:00.000Z");
  assert.equal(r.windows[1].resetsAt, "2026-12-17T12:00:00.000Z");
});

test("plan Max con Opus: incluye ventanas por modelo e ignora oauth_apps y campos desconocidos", () => {
  const r = parseUsage(fx("usage-max-opus"));
  assert.equal(r.ok, true);
  assert.deepEqual(r.windows.map((w) => [w.id, w.label, w.kind, w.percent]), [
    ["five_hour", "Sesión (5 h)", "session", 82],
    ["seven_day", "Semanal", "weekly", 91],
    ["seven_day_opus", "Semanal · Opus", "weekly-model", 56],
    ["seven_day_sonnet", "Semanal · Sonnet", "weekly-model", 12],
    ["seven_day_fable_beta", "Semanal · Fable beta", "weekly-model", 3],
  ]);
});

test("ventana sin uso: 0% y sin reinicio; semanal null se muestra al 0%; por modelo null se omite", () => {
  const r = parseUsage(fx("usage-nulls"));
  assert.equal(r.ok, true);
  assert.deepEqual(r.windows, [
    { id: "five_hour", label: "Sesión (5 h)", kind: "session", percent: 0, resetsAt: null },
    { id: "seven_day", label: "Semanal", kind: "weekly", percent: 0, resetsAt: null },
  ]);
});

test("respuesta irreconocible → bad-format", () => {
  assert.deepEqual(parseUsage(fx("usage-broken")), { ok: false, error: "bad-format" });
  assert.deepEqual(parseUsage(null), { ok: false, error: "bad-format" });
  assert.deepEqual(parseUsage([]), { ok: false, error: "bad-format" });
});

test("clampPercent redondea y limita", () => {
  assert.equal(clampPercent(99.6), 100);
  assert.equal(clampPercent(140), 100);
  assert.equal(clampPercent(-3), 0);
  assert.equal(clampPercent("abc"), 0);
  assert.equal(clampPercent(74.5), 75);
});
