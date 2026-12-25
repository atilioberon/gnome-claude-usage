import { test } from "node:test";
import assert from "node:assert/strict";
import { addSnapshot, lastSevenDays, describeDay, DEDUPE_MS, RETENTION_MS } from "../extension/lib/history.js";

const TZ = "America/Argentina/Buenos_Aires";
const W = (s, w) => [{ id: "five_hour", percent: s }, { id: "seven_day", percent: w }];
const NOW = Date.parse("2026-12-14T19:25:00Z"); // lunes 16:25 local

test("agrega un snapshot nuevo", () => {
  const list = addSnapshot([], W(10, 20), NOW);
  assert.deepEqual(list, [{ t: NOW, w: { five_hour: 10, seven_day: 20 } }]);
});

test("omite duplicados de menos de 15 min con los mismos valores", () => {
  let list = addSnapshot([], W(10, 20), NOW);
  list = addSnapshot(list, W(10, 20), NOW + 5 * 60_000);
  assert.equal(list.length, 1);
  list = addSnapshot(list, W(11, 20), NOW + 6 * 60_000);
  assert.equal(list.length, 2);
  list = addSnapshot(list, W(11, 20), NOW + 6 * 60_000 + DEDUPE_MS);
  assert.equal(list.length, 3);
});

test("borra los snapshots de más de 30 días", () => {
  const old = { t: NOW - RETENTION_MS - 1, w: { five_hour: 1, seven_day: 1 } };
  const recent = { t: NOW - 1000, w: { five_hour: 2, seven_day: 2 } };
  const list = addSnapshot([old, recent], W(3, 3), NOW);
  assert.deepEqual(list.map((s) => s.w.five_hour), [2, 3]);
});

test("7 días con datos parciales: hoy y anteayer, hoy resaltado", () => {
  const snaps = [
    { t: Date.parse("2026-12-12T15:00:00Z"), w: { five_hour: 96, seven_day: 40 } }, // sábado
    { t: Date.parse("2026-12-12T20:00:00Z"), w: { five_hour: 30, seven_day: 48 } },
    { t: NOW, w: { five_hour: 42, seven_day: 63 } },
  ];
  const days = lastSevenDays(snaps, NOW, TZ);
  assert.equal(days.length, 7);
  assert.deepEqual(days.map((d) => d.initial), ["M", "M", "J", "V", "S", "D", "L"]);
  assert.deepEqual(days.map((d) => d.weeklyMax), [null, null, null, null, 48, null, 63]);
  assert.equal(days[6].isToday, true);
  assert.equal(days.filter((d) => d.isToday).length, 1);
  assert.equal(describeDay(days[4]), "sábado: semanal máx. 48% · sesión máx. 96%");
  assert.equal(describeDay(days[5]), "domingo: sin datos");
});

test("un snapshot pasada la medianoche local cae en el día siguiente", () => {
  const lateSunday = { t: Date.parse("2026-12-14T02:30:00Z"), w: { five_hour: 50, seven_day: 55 } }; // dom 23:30 local
  const earlyMonday = { t: Date.parse("2026-12-14T03:30:00Z"), w: { five_hour: 5, seven_day: 56 } };  // lun 00:30 local
  const days = lastSevenDays([lateSunday, earlyMonday], NOW, TZ);
  assert.equal(days[5].name, "domingo");
  assert.equal(days[5].weeklyMax, 55);
  assert.equal(days[6].weeklyMax, 56);
  assert.equal(days[6].sessionMax, 5);
});
