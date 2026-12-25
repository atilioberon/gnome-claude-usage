// Lógica pura del indicador de la barra y de los textos de los avisos.
import { levelFor } from "./levels.js";
import { findWindow } from "./usage-model.js";
import { formatResetWhen } from "./time-format.js";

export const BADGE_COLORS = {
  normal: { bg: "#7542E5", fg: "#FFFFFF" },
  warn: { bg: "#FFA436", fg: "#15141A" },
  crit: { bg: "#E22850", fg: "#FFFFFF" },
};

const NEEDS_ACTION = new Set(["no-session", "cloudflare"]);

/** Puro: calcula { text, bg, fg, title } a partir del estado y el modo del badge. */
export function badgeView(state, mode, now = Date.now()) {
  const windows = state?.lastGood?.windows ?? [];
  const session = findWindow(windows, "five_hour");
  const weekly = findWindow(windows, "seven_day");

  let title = "Uso de Claude";
  if (NEEDS_ACTION.has(state?.status)) {
    title = state.status === "no-session" ? "Claude: sesión no válida" : "Claude: claude.ai pide validar el navegador";
  } else if (session || weekly) {
    const parts = [];
    if (session) {
      const when = session.resetsAt ? formatResetWhen(session.resetsAt, now, { kind: "session" }) : null;
      parts.push(`sesión ${session.percent}%${when ? ` (reinicia ${when.replace(/^a las /, "")})` : ""}`);
    }
    if (weekly) parts.push(`semanal ${weekly.percent}%`);
    title = `Claude: ${parts.join(" · ")}`;
    if (state?.status === "network") title += " · sin conexión";
  }

  if (mode === "off") return { text: "", ...BADGE_COLORS.normal, title };
  if (NEEDS_ACTION.has(state?.status)) return { text: "!", ...BADGE_COLORS.crit, title };

  const target = mode === "max"
    ? windows.reduce((a, w) => (!a || w.percent > a.percent ? w : a), null)
    : session;
  if (!target) return { text: "", ...BADGE_COLORS.normal, title };
  return { text: String(target.percent), ...BADGE_COLORS[levelFor(target.percent)], title };
}

const modelName = (n) => String(n.label ?? "").replace(/^Semanal · /, "");

function subject(n) {
  if (n.kind === "session") return "Sesión de Claude";
  if (n.kind === "weekly") return "Límite semanal de Claude";
  return `Límite semanal de ${modelName(n)}`;
}

/** Puro: { title, message } de una notificación. */
export function buildMessage(n, now = Date.now(), timeZone) {
  if (n.type === "reset") {
    const what = n.kind === "session" ? "Tu sesión de Claude" : n.kind === "weekly" ? "Tu límite semanal de Claude" : `Tu límite semanal de ${modelName(n)}`;
    return { title: "Cupo disponible de nuevo", message: `${what} se restableció` };
  }
  const when = n.resetsAt ? formatResetWhen(n.resetsAt, now, { kind: n.kind, timeZone }) : null;
  return {
    title: n.percent >= 90 ? "Claude: uso crítico" : "Claude: uso alto",
    message: `${subject(n)} al ${n.percent}%${when ? ` · se reinicia ${when}` : ""}`,
  };
}
