import Adw from "gi://Adw";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gtk from "gi://Gtk?version=4.0";
import { ExtensionPreferences } from "resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js";
import * as client from "./lib/claude-client.js";
import { clearSessionKey, lookupSessionKey, readFirefoxSession, resolveCredential, storeSessionKey } from "./lib/credentials.js";
import { createSession, makeFetch } from "./lib/http.js";
import { maskSessionKey, normalizeSessionKey, parseThresholds } from "./lib/session-key.js";
import { historyFile, readJson, stateFile, writeJson } from "./lib/store.js";

const STATUS_TEXT = {
  ok: "Conectado",
  "no-session": "Sesión no válida",
  keyring: "No se pudo leer el llavero",
  cloudflare: "Bloqueado por Cloudflare",
  network: "Sin conexión",
  "bad-format": "Formato desconocido",
};
const BADGE_MODES = [["session", "% de la sesión de 5 h"], ["max", "La ventana más exigida"], ["off", "Ocultar"]];

const orgText = (org) => (org.plan ? `${org.name} (${org.plan})` : org.name);
const bump = (settings, key) => settings.set_int(key, (settings.get_int(key) + 1) % 1_000_000);

function button(label, styleClass = null) {
  const b = new Gtk.Button({ label, valign: Gtk.Align.CENTER });
  if (styleClass) b.add_css_class(styleClass);
  return b;
}

export default class ClaudeUsagePreferences extends ExtensionPreferences {
  fillPreferencesWindow(window) {
    const settings = this.getSettings();
    const page = new Adw.PreferencesPage();
    window.add(page);
    window.set_default_size(640, 760);

    // Los nombres de organización y las claves no son markup de Pango.
    const toast = (title) => window.add_toast(new Adw.Toast({ title, timeout: 3, use_markup: false }));
    const http = createSession();
    window.connect("close-request", () => { http.abort(); return false; });

    const organization = this._organization(settings, http);
    this._session(page, settings, http, toast, organization.reload, window);
    page.add(organization.group);
    this._behaviour(page, settings, toast);
    this._history(page, settings, toast, window);
  }

  _session(page, settings, http, toast, reloadOrgs, window) {
    const group = new Adw.PreferencesGroup({
      title: "Sesión",
      description: "Con la sesión de claude.ai iniciada en Firefox no hay que configurar nada. "
        + "La sessionKey manual es un respaldo para otros navegadores o contenedores.",
    });
    const connection = new Adw.ActionRow({ title: "Estado de la conexión", use_markup: false });
    const firefox = new Adw.SwitchRow({ title: "Usar la sesión de Firefox", use_markup: false });
    settings.bind("use-firefox-session", firefox, "active", Gio.SettingsBindFlags.DEFAULT);

    const saved = new Adw.ActionRow({ title: "sessionKey guardada", use_markup: false });
    const clear = button("Borrar", "destructive-action");
    saved.add_suffix(clear);
    settings.bind("has-session-key", saved, "visible", Gio.SettingsBindFlags.GET);

    const entry = new Adw.PasswordEntryRow({ title: "sessionKey manual (sk-ant-sid…)" });
    const save = button("Guardar y probar", "suggested-action");
    entry.add_suffix(save);

    const help = new Adw.ExpanderRow({ title: "¿Cómo obtener la sessionKey?" });
    help.add_row(new Adw.ActionRow({
      use_markup: false,
      title: "En claude.ai, con tu sesión iniciada: F12 → Almacenamiento (o Aplicación) → Cookies → https://claude.ai → copiá el valor de sessionKey.",
      subtitle: "Es una credencial de tu cuenta: se guarda en el llavero de GNOME y se envía solo a claude.ai. No la compartas.",
    }));
    for (const row of [connection, firefox, saved, entry, help]) group.add(row);
    page.add(group);

    const showConnection = async () => {
      const state = await readJson(stateFile(), {});
      const org = state.status === "ok" ? state.lastGood?.org : null;
      const text = STATUS_TEXT[state.status] ?? "Sin consultar todavía";
      connection.subtitle = org ? `${text} · ${orgText(org)}` : text;
    };
    const monitor = stateFile().monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null);
    monitor.connect("changed", () => showConnection());
    window.connect("close-request", () => { monitor.cancel(); return false; });
    showConnection();

    const showCookie = async () => {
      try {
        const { sessionKey } = await readFirefoxSession(this.path);
        firefox.subtitle = sessionKey ? "Sesión detectada" : "No se detectó una sesión de claude.ai";
      } catch (e) {
        firefox.subtitle = `No se pudo leer Firefox: ${e.message}`;
      }
    };
    const syncFirefox = () => {
      if (firefox.active) showCookie();
      else firefox.subtitle = "Desactivada: no se leen las cookies de Firefox";
      reloadOrgs();
    };
    firefox.connect("notify::active", syncFirefox);
    syncFirefox();

    const showSaved = async () => {
      if (!settings.get_boolean("has-session-key")) return;
      try {
        saved.subtitle = maskSessionKey(await lookupSessionKey()) || "No está en el llavero";
      } catch (e) {
        saved.subtitle = `No se pudo leer el llavero: ${e.message}`;
      }
    };
    showSaved();

    const trySave = async () => {
      const key = normalizeSessionKey(entry.text);
      if (!key.ok) { toast(key.error); return; }
      save.sensitive = false;
      try {
        const orgs = await client.listOrgs(makeFetch(http, key.value));
        const org = client.pickOrg(orgs, { preferredId: settings.get_string("org-id") });
        await storeSessionKey(key.value);
        settings.set_boolean("has-session-key", true);
        bump(settings, "session-key-revision");
        entry.text = "";
        toast(org ? `Conectado · ${orgText(client.summarizeOrg(org))}` : "Conectado");
        await showSaved();
        reloadOrgs();
      } catch (e) {
        toast(e.kind === "no-session" ? "claude.ai rechazó esa sessionKey (¿venció?)" : e.message);
      } finally {
        save.sensitive = true;
      }
    };
    save.connect("clicked", trySave);
    entry.connect("entry-activated", trySave);

    clear.connect("clicked", async () => {
      try {
        await clearSessionKey();
        settings.set_boolean("has-session-key", false);
        bump(settings, "session-key-revision");
        toast("sessionKey borrada");
        reloadOrgs();
      } catch (e) {
        toast(`No se pudo borrar: ${e.message}`);
      }
    });
  }

  /** Solo aparece si la cuenta tiene más de una organización. */
  _organization(settings, http) {
    const group = new Adw.PreferencesGroup({ title: "Organización", visible: false });
    const row = new Adw.ComboRow({ title: "Organización a seguir" });
    group.add(row);
    let orgs = [];
    let loading = false;
    let latest = 0;
    row.connect("notify::selected", () => {
      const org = orgs[row.selected];
      if (!loading && org) settings.set_string("org-id", org.uuid);
    });

    const reload = async () => {
      const request = ++latest;
      let list = [];
      let current = settings.get_string("org-id");
      try {
        const { sessionKey } = await resolveCredential(settings, this.path);
        list = (await client.listOrgs(makeFetch(http, sessionKey))).map(client.summarizeOrg);
        current ||= (await readJson(stateFile(), {})).lastGood?.org?.uuid;
      } catch (e) {
        console.debug(`[claude-usage] no se listaron organizaciones: ${e.message}`);
      }
      if (request !== latest) return;
      loading = true;
      orgs = list;
      row.model = Gtk.StringList.new(orgs.map(orgText));
      row.selected = Math.max(0, orgs.findIndex((o) => o.uuid === current));
      group.visible = orgs.length > 1;
      loading = false;
    };
    return { group, reload };
  }

  _behaviour(page, settings, toast) {
    const general = new Adw.PreferencesGroup({ title: "Actualización e indicador" });
    const interval = Adw.SpinRow.new_with_range(1, 60, 1);
    interval.title = "Consultar el uso cada (minutos)";
    settings.bind("interval-min", interval, "value", Gio.SettingsBindFlags.DEFAULT);
    const badge = new Adw.ComboRow({
      title: "Porcentaje en la barra",
      model: Gtk.StringList.new(BADGE_MODES.map(([, text]) => text)),
      selected: settings.get_enum("badge-mode"),
    });
    badge.connect("notify::selected", () => settings.set_string("badge-mode", BADGE_MODES[badge.selected][0]));
    general.add(interval);
    general.add(badge);
    page.add(general);

    const alerts = new Adw.PreferencesGroup({ title: "Notificaciones" });
    const crossing = new Adw.SwitchRow({ title: "Avisar al cruzar umbrales" });
    settings.bind("notify-thresholds", crossing, "active", Gio.SettingsBindFlags.DEFAULT);
    const thresholds = new Adw.EntryRow({
      title: "Umbrales (%): enteros de 1 a 100, separados por coma",
      text: settings.get_value("thresholds").deepUnpack().join(", "),
      show_apply_button: true,
    });
    thresholds.connect("apply", () => {
      const list = parseThresholds(thresholds.text);
      if (!list) { toast("Ingresá enteros de 1 a 100 separados por coma."); return; }
      settings.set_value("thresholds", new GLib.Variant("ai", list));
      toast(`Umbrales guardados: ${list.join(", ")}`);
    });
    const reset = new Adw.SwitchRow({ title: "Avisar cuando una ventana se restablece" });
    settings.bind("notify-reset", reset, "active", Gio.SettingsBindFlags.DEFAULT);
    for (const row of [crossing, thresholds, reset]) alerts.add(row);
    page.add(alerts);
  }

  _history(page, settings, toast, window) {
    const group = new Adw.PreferencesGroup({ title: "Historial" });
    const row = new Adw.ActionRow({ title: "Se guarda solo en este equipo durante 30 días" });
    const clear = button("Borrar historial", "destructive-action");
    row.add_suffix(clear);
    group.add(row);
    page.add(group);

    const count = async () => {
      const list = await readJson(historyFile(), []);
      row.subtitle = list.length ? `Hay ${list.length} registros guardados.` : "Todavía no hay registros.";
    };
    count();

    clear.connect("clicked", () => {
      const dialog = new Adw.AlertDialog({ heading: "¿Borrar el historial?", body: "El gráfico de 7 días va a empezar de cero." });
      dialog.add_response("cancel", "Cancelar");
      dialog.add_response("clear", "Borrar");
      dialog.set_response_appearance("clear", Adw.ResponseAppearance.DESTRUCTIVE);
      dialog.connect("response", async (_d, response) => {
        if (response !== "clear") return;
        try {
          await writeJson(historyFile(), []);
          bump(settings, "history-revision");
          toast("Historial borrado");
        } catch (e) {
          toast(`No se pudo borrar: ${e.message}`);
        }
        await count();
      });
      dialog.present(window);
    });
  }
}
