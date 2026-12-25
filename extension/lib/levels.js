// Niveles de uso compartidos por el popup, el badge y las notificaciones.
export const WARN_AT = 75;
export const CRIT_AT = 90;

/** @returns {"normal" | "warn" | "crit"} */
export function levelFor(percent) {
  if (percent >= CRIT_AT) return "crit";
  if (percent >= WARN_AT) return "warn";
  return "normal";
}

export const LEVEL_TEXT = { normal: "normal", warn: "advertencia", crit: "crítico" };
