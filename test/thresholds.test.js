import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, normalizeThresholds } from "../extension/lib/thresholds.js";

const S = { thresholds: [75, 90], notifyThresholds: true, notifyReset: true };
const R1 = "2026-12-14T21:40:00.000Z";
const R2 = "2026-12-15T02:40:00.000Z";
const win = (percent, resetsAt = R1, id = "five_hour") => ({ id, label: "Sesión (5 h)", kind: "session", percent, resetsAt });

function run(seq, settings = S) {
  let state = {};
  const out = [];
  for (const p of seq) {
    const r = evaluate([Array.isArray(p) ? win(...p) : win(p)], state, settings);
    state = r.nextState;
    out.push(r.notifications);
  }
  return { out, state };
}

test("primera observación no avisa aunque esté alta", () => {
  const { out } = run([80]);
  assert.deepEqual(out[0], []);
});

test("cruce de 75%: 70 → 78 avisa una vez", () => {
  const { out } = run([70, 78]);
  assert.equal(out[1].length, 1);
  assert.deepEqual(out[1][0].type, "threshold");
  assert.equal(out[1][0].threshold, 75);
  assert.equal(out[1][0].percent, 78);
});

test("no repite el aviso de 75% dentro del mismo ciclo", () => {
  const { out } = run([70, 78, 80, 85]);
  assert.deepEqual(out.slice(2), [[], []]);
});

test("salto que cruza dos umbrales avisa uno solo (el mayor)", () => {
  const { out, state } = run([70, 95]);
  assert.equal(out[1].length, 1);
  assert.equal(out[1][0].threshold, 90);
  assert.deepEqual(state.five_hour.notified, { 75: true, 90: true });
});

test("aviso de reinicio por resets_at posterior, y se pueden volver a avisar umbrales", () => {
  const { out } = run([70, 92, [10, R2], [80, R2]]);
  assert.deepEqual(out[2].map((n) => n.type), ["reset"]);
  assert.deepEqual(out[3].map((n) => [n.type, n.threshold]), [["threshold", 75]]);
});

test("aviso de reinicio por caída a <5%", () => {
  const { out } = run([70, 92, [2, null]]);
  assert.deepEqual(out[2].map((n) => n.type), ["reset"]);
});

test("sin aviso de reinicio si nunca se llegó al umbral mínimo", () => {
  const { out } = run([30, 50, [3, R2]]);
  assert.deepEqual(out[2], []);
});

test("jitter de resets_at de pocos segundos no cuenta como reinicio", () => {
  const { out } = run([70, 92, [93, "2026-12-14T21:40:20.000Z"]]);
  assert.deepEqual(out[2], []);
});

test("avisos desactivados: no notifica pero marca como avisado", () => {
  const off = { ...S, notifyThresholds: false };
  const { out, state } = run([70, 95], off);
  assert.deepEqual(out[1], []);
  assert.equal(state.five_hour.notified[90], true);
});

test("reinicio con aviso de reinicio desactivado", () => {
  const { out } = run([70, 92, [10, R2]], { ...S, notifyReset: false });
  assert.deepEqual(out[2], []);
});

test("normalizeThresholds valida enteros 1-100 y ordena", () => {
  assert.deepEqual(normalizeThresholds([90, "75", 0, 101, 75, 50.5]), [75, 90]);
});
