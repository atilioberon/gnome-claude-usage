// Validación de lo que el usuario escribe en Preferencias.

/** Normaliza y valida una sessionKey pegada por el usuario. */
export function normalizeSessionKey(input) {
  let v = String(input ?? "").replace(/\s+/g, "");
  v = v.replace(/^sessionKey=/i, "").replace(/;.*$/, "").replace(/^["']|["']$/g, "");
  if (!v.startsWith("sk-ant-sid")) return { ok: false, error: "Formato inválido: la sessionKey debe empezar con «sk-ant-sid»." };
  if (!/^[A-Za-z0-9_\-]+$/.test(v)) return { ok: false, error: "Formato inválido: contiene caracteres no permitidos." };
  return { ok: true, value: v };
}

/** "sk-ant-sid01-••••••1a2b" */
export function maskSessionKey(key) {
  if (!key) return "";
  const m = /^(sk-ant-sid\d*-)/.exec(key);
  const prefix = m ? m[1] : key.slice(0, 10);
  return `${prefix}••••••${key.slice(-4)}`;
}

/** "75, 90" → [75, 90]; null si hay algo inválido. */
export function parseThresholds(text) {
  const parts = String(text).split(/[,;\s]+/).filter(Boolean);
  const nums = parts.map(Number);
  if (!parts.length || nums.some((n) => !Number.isInteger(n) || n < 1 || n > 100)) return null;
  return [...new Set(nums)].sort((a, c) => a - c);
}
