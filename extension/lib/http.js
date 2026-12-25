// Transporte HTTP (libsoup 3) con la interfaz mínima de fetch que usa claude-client.js.
import GLib from "gi://GLib";
import Gio from "gi://Gio";
import Soup from "gi://Soup?version=3.0";

Gio._promisify(Soup.Session.prototype, "send_and_read_async", "send_and_read_finish");

export function createSession() {
  return new Soup.Session({ timeout: 30, user_agent: "gnome-claude-usage/0.1" });
}

/** Devuelve un fetchImpl que envía la sessionKey dada en cada solicitud. */
export function makeFetch(session, sessionKey, cancellable = null) {
  return async (url, { headers = {} } = {}) => {
    const message = Soup.Message.new("GET", url);
    // La cookie se pone a mano: no seguir redirecciones evita enviarla a otro sitio.
    message.add_flags(Soup.MessageFlags.NO_REDIRECT);
    for (const [name, value] of Object.entries(headers)) message.request_headers.replace(name, value);
    message.request_headers.replace("Cookie", `sessionKey=${sessionKey}`);

    const bytes = await session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancellable);
    const status = message.get_status();
    return {
      status,
      ok: status >= 200 && status < 300,
      headers: { get: (name) => message.response_headers.get_one(name) },
      json: async () => JSON.parse(new TextDecoder().decode(bytes.get_data() ?? new Uint8Array())),
    };
  };
}
