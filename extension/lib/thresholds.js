// Detección pura de cruces de umbral y de reinicios de ventana.
//
// Estado por ventana: { percent, resetsAt, reached, notified: { [umbral]: true } }
//  - percent/resetsAt: último valor observado
//  - reached: si en este ciclo se llegó al umbral mínimo (para decidir el aviso de reinicio)
//  - notified: umbrales ya avisados en este ciclo (se limpian al reiniciarse)

const RESET_TOLERANCE_MS = 60_000;
const RESET_LOW_PERCENT = 5;

export function normalizeThresholds(list) {
  return [...new Set((list ?? []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 100))].sort((a, b) => a - b);
}

export function didReset(prev, curr) {
  if (!prev) return false;
  if (prev.resetsAt && curr.resetsAt && Date.parse(curr.resetsAt) - Date.parse(prev.resetsAt) > RESET_TOLERANCE_MS) {
    return true;
  }
  return Boolean(prev.reached) && curr.percent < RESET_LOW_PERCENT;
}

/**
 * @param {Array} windows ventanas actuales ({id, label, kind, percent, resetsAt})
 * @param {object} state estado anterior por id de ventana
 * @param {{thresholds:number[], notifyThresholds:boolean, notifyReset:boolean}} settings
 * @returns {{notifications: Array, nextState: object}}
 */
export function evaluate(windows, state, settings) {
  const thresholds = normalizeThresholds(settings.thresholds);
  const minThreshold = thresholds[0] ?? Infinity;
  const nextState = { ...(state ?? {}) };
  const notifications = [];

  for (const w of windows ?? []) {
    const prev = nextState[w.id];

    if (!prev) {
      // Primera observación: no sabemos de dónde viene, así que no avisamos, pero
      // marcamos como avisados los umbrales ya superados para no avisarlos luego.
      const notified = {};
      for (const u of thresholds) if (w.percent >= u) notified[u] = true;
      nextState[w.id] = { percent: w.percent, resetsAt: w.resetsAt, reached: w.percent >= minThreshold, notified };
      continue;
    }

    let prevPercent = prev.percent;
    let notified = { ...(prev.notified ?? {}) };
    let reached = Boolean(prev.reached);

    if (didReset(prev, w)) {
      if (reached && settings.notifyReset) {
        notifications.push({ type: "reset", windowId: w.id, label: w.label, kind: w.kind, percent: w.percent, resetsAt: w.resetsAt });
      }
      notified = {};
      reached = false;
      prevPercent = 0;
    }

    const crossed = thresholds.filter((u) => prevPercent < u && w.percent >= u && !notified[u]);
    for (const u of crossed) notified[u] = true;
    if (crossed.length && settings.notifyThresholds) {
      notifications.push({
        type: "threshold", windowId: w.id, label: w.label, kind: w.kind,
        percent: w.percent, threshold: crossed[crossed.length - 1], resetsAt: w.resetsAt,
      });
    }

    nextState[w.id] = { percent: w.percent, resetsAt: w.resetsAt, reached: reached || w.percent >= minThreshold, notified };
  }

  return { notifications, nextState };
}
