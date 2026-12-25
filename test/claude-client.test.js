import { test } from "node:test";
import assert from "node:assert/strict";
import { pickOrg, planLabel, fetchUsage, ClaudeError } from "../extension/lib/claude-client.js";

const ORGS = [
  { uuid: "api-org", name: "API", capabilities: ["api"] },
  { uuid: "pro-org", name: "Personal", capabilities: ["chat", "claude_pro"] },
  { uuid: "max-org", name: "Max", capabilities: ["chat", "claude_max"] },
];

test("pickOrg: preferida → lastActiveOrg → plan pago → primera", () => {
  assert.equal(pickOrg(ORGS, { preferredId: "max-org" }).uuid, "max-org");
  assert.equal(pickOrg(ORGS, { lastActiveOrg: "api-org" }).uuid, "api-org");
  assert.equal(pickOrg(ORGS, { lastActiveOrg: "otra" }).uuid, "pro-org");
  assert.equal(pickOrg([ORGS[0]]).uuid, "api-org");
  assert.equal(pickOrg([]), null);
});

test("planLabel", () => {
  assert.equal(planLabel(ORGS[2]), "Max");
  assert.equal(planLabel(ORGS[1]), "Pro");
  assert.equal(planLabel(ORGS[0]), null);
});

function fakeFetch(routes) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const path = url.replace("https://claude.ai", "");
    const r = routes[path] ?? { status: 404, body: { error: "nf" } };
    const headers = new Map(Object.entries({ "content-type": r.type ?? "application/json", ...(r.headers ?? {}) }));
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: (k) => headers.get(k.toLowerCase()) ?? null },
      json: async () => r.body,
    };
  };
  fn.calls = calls;
  return fn;
}

test("fetchUsage resuelve la org y trae el uso", async () => {
  const f = fakeFetch({
    "/api/organizations": { status: 200, body: ORGS },
    "/api/organizations/pro-org/usage": { status: 200, body: { five_hour: null, seven_day: null } },
  });
  const r = await fetchUsage({}, f);
  assert.deepEqual(r.org, { uuid: "pro-org", name: "Personal", plan: "Pro" });
});

test("fetchUsage usa la org en caché sin volver a listar", async () => {
  const f = fakeFetch({ "/api/organizations/max-org/usage": { status: 200, body: { five_hour: null } } });
  await fetchUsage({ cachedOrg: { uuid: "max-org", name: "Max", plan: "Max" } }, f);
  assert.deepEqual(f.calls, ["https://claude.ai/api/organizations/max-org/usage"]);
});

test("401 → no-session; HTML 403 → cloudflare; error de red → network", async () => {
  await assert.rejects(fetchUsage({}, fakeFetch({ "/api/organizations": { status: 401, body: {} } })), (e) => e.kind === "no-session");
  await assert.rejects(
    fetchUsage({}, fakeFetch({ "/api/organizations": { status: 403, type: "text/html; charset=UTF-8", body: null } })),
    (e) => e.kind === "cloudflare",
  );
  await assert.rejects(fetchUsage({}, async () => { throw new TypeError("NetworkError"); }), (e) => e instanceof ClaudeError && e.kind === "network");
});
