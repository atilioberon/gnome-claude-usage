// Cliente de los endpoints internos de claude.ai (los mismos que usa la página de Uso).
// La función `fetchImpl` la provee http.js (libsoup) y ya lleva la sesión puesta.

export const BASE_URL = "https://claude.ai";
export const USAGE_PAGE_URL = `${BASE_URL}/settings/usage`;

export class ClaudeError extends Error {
  /** @param {"no-session"|"cloudflare"|"network"|"bad-format"|"not-found"} kind */
  constructor(kind, message, httpStatus = null) {
    super(message);
    this.kind = kind;
    this.httpStatus = httpStatus;
  }
}

function isCloudflare(res, contentType) {
  return res.headers.get("cf-mitigated") === "challenge" || contentType.includes("text/html");
}

async function request(path, fetchImpl) {
  let res;
  try {
    res = await fetchImpl(BASE_URL + path, {
      headers: { accept: "application/json" },
    });
  } catch (e) {
    throw new ClaudeError("network", `Sin conexión con claude.ai (${e.message})`);
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok) {
    if ((res.status === 403 || res.status === 503 || res.status === 429) && isCloudflare(res, contentType)) {
      throw new ClaudeError("cloudflare", "claude.ai pidió validar el navegador (Cloudflare)", res.status);
    }
    if (res.status === 401 || res.status === 403) throw new ClaudeError("no-session", "Sesión no válida", res.status);
    if (res.status === 404) throw new ClaudeError("not-found", "Recurso no encontrado", 404);
    throw new ClaudeError("network", `claude.ai respondió ${res.status}`, res.status);
  }
  if (!contentType.includes("json")) {
    if (isCloudflare(res, contentType)) throw new ClaudeError("cloudflare", "claude.ai pidió validar el navegador (Cloudflare)", res.status);
    throw new ClaudeError("bad-format", "Respuesta no JSON", res.status);
  }
  try {
    return await res.json();
  } catch {
    throw new ClaudeError("bad-format", "JSON inválido", res.status);
  }
}

const capsOf = (org) => (Array.isArray(org?.capabilities) ? org.capabilities : []);

export function planLabel(org) {
  const caps = capsOf(org);
  if (caps.includes("claude_max")) return "Max";
  if (caps.includes("claude_pro")) return "Pro";
  if (caps.includes("raven")) return "Team";
  return null;
}

export function summarizeOrg(org) {
  return { uuid: org.uuid, name: org.name ?? "Organización", plan: planLabel(org) };
}

/**
 * Elige la organización: la configurada → cookie lastActiveOrg → primera con plan pago → primera.
 */
export function pickOrg(orgs, { preferredId = null, lastActiveOrg = null } = {}) {
  const list = (orgs ?? []).filter((o) => o && typeof o.uuid === "string");
  if (!list.length) return null;
  return (
    list.find((o) => o.uuid === preferredId) ??
    list.find((o) => o.uuid === lastActiveOrg) ??
    list.find((o) => planLabel(o) === "Max" || planLabel(o) === "Pro") ??
    list[0]
  );
}

export async function listOrgs(fetchImpl) {
  const data = await request("/api/organizations", fetchImpl);
  if (!Array.isArray(data)) throw new ClaudeError("bad-format", "Lista de organizaciones inválida");
  return data;
}

export async function getUsage(orgUuid, fetchImpl) {
  return request(`/api/organizations/${encodeURIComponent(orgUuid)}/usage`, fetchImpl);
}

/**
 * Obtiene el uso, resolviendo la organización si hace falta.
 * @param {{preferredId?: string|null, cachedOrg?: object|null, lastActiveOrg?: string|null}} opts
 * @returns {Promise<{org: {uuid,name,plan}, raw: any}>}
 */
export async function fetchUsage({ preferredId = null, cachedOrg = null, lastActiveOrg = null } = {}, fetchImpl) {
  const cacheUsable = cachedOrg?.uuid && (!preferredId || preferredId === cachedOrg.uuid);
  if (cacheUsable) {
    try {
      return { org: cachedOrg, raw: await getUsage(cachedOrg.uuid, fetchImpl) };
    } catch (e) {
      // 403/404 con una org en caché: puede que la org ya no aplique; se vuelve a resolver una vez.
      if (!(e instanceof ClaudeError) || !["no-session", "not-found"].includes(e.kind)) throw e;
    }
  }
  const org = pickOrg(await listOrgs(fetchImpl), { preferredId, lastActiveOrg });
  if (!org) throw new ClaudeError("no-session", "La cuenta no tiene organizaciones");
  const summary = summarizeOrg(org);
  try {
    return { org: summary, raw: await getUsage(summary.uuid, fetchImpl) };
  } catch (e) {
    if (e instanceof ClaudeError && e.kind === "not-found") {
      throw new ClaudeError("bad-format", "La organización no expone datos de uso", 404);
    }
    throw e;
  }
}
