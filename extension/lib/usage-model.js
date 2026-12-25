// Normaliza la respuesta de GET /api/organizations/{id}/usage de claude.ai
// en una lista de ventanas { id, label, kind, percent, resetsAt }.

export const KNOWN_WINDOWS = {
  five_hour: { label: "Sesión (5 h)", kind: "session", order: 0 },
  seven_day: { label: "Semanal", kind: "weekly", order: 1 },
  seven_day_opus: { label: "Semanal · Opus", kind: "weekly-model", order: 2 },
  seven_day_sonnet: { label: "Semanal · Sonnet", kind: "weekly-model", order: 3 },
};

// Claves seven_day_* que no son límites por modelo; se ignoran en esta iteración.
const IGNORED = new Set(["seven_day_oauth_apps", "extra_usage"]);
const CORE = ["five_hour", "seven_day"];

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isWindowShape = (v) => isObj(v) && "utilization" in v;

export function clampPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

function normalizeResetsAt(value) {
  if (typeof value !== "string" || !value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function dynamicLabel(key) {
  const suffix = key.slice("seven_day_".length).replace(/_/g, " ").trim();
  return `Semanal · ${suffix.charAt(0).toUpperCase()}${suffix.slice(1)}`;
}

function toWindow(id, meta, value) {
  return {
    id,
    label: meta.label,
    kind: meta.kind,
    percent: isWindowShape(value) ? clampPercent(value.utilization) : 0,
    resetsAt: isWindowShape(value) ? normalizeResetsAt(value.resets_at) : null,
  };
}

/**
 * @returns {{ok: true, windows: Array} | {ok: false, error: "bad-format"}}
 */
export function parseUsage(raw) {
  if (!isObj(raw) || !CORE.some((k) => Object.hasOwn(raw, k))) {
    return { ok: false, error: "bad-format" };
  }
  const windows = [];
  // Las ventanas principales se muestran siempre (null → 0%, "aún no comenzó").
  for (const key of CORE) {
    if (Object.hasOwn(raw, key)) windows.push(toWindow(key, KNOWN_WINDOWS[key], raw[key]));
  }
  // Las ventanas por modelo, solo si vienen con datos.
  const extra = [];
  for (const [key, value] of Object.entries(raw)) {
    if (CORE.includes(key) || IGNORED.has(key)) continue;
    if (!key.startsWith("seven_day_") || !isWindowShape(value)) continue;
    const meta = KNOWN_WINDOWS[key] ?? { label: dynamicLabel(key), kind: "weekly-model", order: 99 };
    extra.push({ order: meta.order, w: toWindow(key, meta, value) });
  }
  extra.sort((a, b) => a.order - b.order || a.w.id.localeCompare(b.w.id));
  windows.push(...extra.map((e) => e.w));
  return { ok: true, windows };
}

export function findWindow(windows, id) {
  return (windows ?? []).find((w) => w.id === id) ?? null;
}
