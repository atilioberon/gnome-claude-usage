// Origen de la sesión: sessionKey manual (llavero de GNOME) o la sesión de Firefox.
import Gio from "gi://Gio";
import { ClaudeError } from "./claude-client.js";

Gio._promisify(Gio.Subprocess.prototype, "communicate_utf8_async", "communicate_utf8_finish");

const ATTRIBUTES = { service: "claude-usage" };

// Carga diferida: sin libsecret la extensión sigue funcionando con la sesión de Firefox.
let secretPromise = null;
function loadSecret() {
  secretPromise ??= import("gi://Secret").then(({ default: Secret }) => {
    Gio._promisify(Secret, "password_store", "password_store_finish");
    Gio._promisify(Secret, "password_lookup", "password_lookup_finish");
    Gio._promisify(Secret, "password_clear", "password_clear_finish");
    const schema = new Secret.Schema("org.gnome.shell.extensions.claude-usage",
      Secret.SchemaFlags.NONE, { service: Secret.SchemaAttributeType.STRING });
    return { Secret, schema };
  });
  return secretPromise;
}

export async function storeSessionKey(key) {
  const { Secret, schema } = await loadSecret();
  await Secret.password_store(schema, ATTRIBUTES, Secret.COLLECTION_DEFAULT, "Uso de Claude: sessionKey", key, null);
}

export async function lookupSessionKey(cancellable = null) {
  const { Secret, schema } = await loadSecret();
  return Secret.password_lookup(schema, ATTRIBUTES, cancellable);
}

export async function clearSessionKey() {
  const { Secret, schema } = await loadSecret();
  await Secret.password_clear(schema, ATTRIBUTES, null);
}

/** @returns {Promise<{sessionKey: string|null, lastActiveOrg: string|null}>} */
export async function readFirefoxSession(extensionPath, cancellable = null) {
  const proc = Gio.Subprocess.new(
    ["python3", "-I", `${extensionPath}/helpers/firefox_session.py`],
    Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
  const [stdout, stderr] = await proc.communicate_utf8_async(null, cancellable);
  if (!proc.get_successful()) throw new Error(stderr.trim() || "No se pudo leer la sesión de Firefox");
  return JSON.parse(stdout);
}

/** Resuelve la credencial a usar; lanza ClaudeError si no hay ninguna. */
export async function resolveCredential(settings, extensionPath, cancellable = null) {
  if (settings.get_boolean("has-session-key")) {
    let key = null;
    try {
      key = await lookupSessionKey(cancellable);
    } catch (e) {
      throw new ClaudeError("keyring", `No se pudo leer el llavero (${e.message})`);
    }
    if (!key) throw new ClaudeError("keyring", "La sessionKey no está en el llavero");
    return { sessionKey: key, lastActiveOrg: null };
  }
  if (settings.get_boolean("use-firefox-session")) {
    let session;
    try {
      session = await readFirefoxSession(extensionPath, cancellable);
    } catch (e) {
      throw new ClaudeError("no-session", `No se pudo leer la sesión de Firefox (${e.message})`);
    }
    if (session.sessionKey) return session;
  }
  throw new ClaudeError("no-session", "No hay una sesión de claude.ai");
}
