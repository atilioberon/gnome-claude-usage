import { test } from "node:test";
import assert from "node:assert/strict";
import { levelFor } from "../extension/lib/levels.js";

test("bordes de nivel 74/75/89/90", () => {
  assert.equal(levelFor(0), "normal");
  assert.equal(levelFor(74), "normal");
  assert.equal(levelFor(75), "warn");
  assert.equal(levelFor(89), "warn");
  assert.equal(levelFor(90), "crit");
  assert.equal(levelFor(100), "crit");
});
