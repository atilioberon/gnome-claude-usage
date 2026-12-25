import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSessionKey, maskSessionKey, parseThresholds } from "../extension/lib/session-key.js";

test("sessionKey: quita prefijo 'sessionKey=' y espacios", () => {
  assert.deepEqual(normalizeSessionKey("  sessionKey=sk-ant-sid01-abc_DEF-123 \n"), { ok: true, value: "sk-ant-sid01-abc_DEF-123" });
  assert.deepEqual(normalizeSessionKey("sessionKey=sk-ant-sid01-abc; Path=/"), { ok: true, value: "sk-ant-sid01-abc" });
});

test("sessionKey: rechaza formato inválido", () => {
  assert.equal(normalizeSessionKey("hola").ok, false);
  assert.equal(normalizeSessionKey("").ok, false);
  assert.equal(normalizeSessionKey("sk-ant-api03-xyz").ok, false);
  assert.match(normalizeSessionKey("hola").error, /Formato inválido/);
});

test("enmascarado", () => {
  assert.equal(maskSessionKey("sk-ant-sid01-AAAAAAAAAAAAAAAAAAAA1a2b"), "sk-ant-sid01-••••••1a2b");
  assert.equal(maskSessionKey(""), "");
});

test("umbrales", () => {
  assert.deepEqual(parseThresholds("90, 75 75"), [75, 90]);
  assert.equal(parseThresholds("0, 50"), null);
  assert.equal(parseThresholds(""), null);
  assert.equal(parseThresholds("abc"), null);
});
