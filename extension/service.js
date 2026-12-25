// Orquestación: consultas periódicas, estado, avisos e historial.
import GLib from "gi://GLib";
import Gio from "gi://Gio";
import * as client from "./lib/claude-client.js";
import { resolveCredential } from "./lib/credentials.js";
import { createSession, makeFetch } from "./lib/http.js";
import { addSnapshot } from "./lib/history.js";
import { historyFile, readJson, stateFile, writeJson } from "./lib/store.js";
import { evaluate } from "./lib/thresholds.js";
import { parseUsage } from "./lib/usage-model.js";

const EMPTY = { status: null, lastGood: null, lastAttemptAt: null, error: null, orgCache: null, notifyState: {} };

export class UsageService {
  /**
   * @param {{settings: Gio.Settings, path: string, onChange: () => void, onNotify: (n: object) => void}} opts
   */
  constructor({ settings, path, onChange, onNotify }) {
    this._settings = settings;
    this._path = path;
    this._onChange = onChange;
    this._onNotify = onNotify;
    this._cancellable = new Gio.Cancellable();
    this._session = createSession();
    this._timer = 0;
    this._inflight = null;
    this._rerun = false;
    this.state = { ...EMPTY };
    this.history = [];
    this.refreshing = false;
  }

  get _stopped() {
    return this._cancellable.is_cancelled();
  }

  async start() {
    const [state, history] = await Promise.all([readJson(stateFile(), {}), readJson(historyFile(), [])]);
    if (this._stopped) return;
    this.state = { ...EMPTY, ...state };
    this.history = Array.isArray(history) ? history : [];

    this._settings.connectObject(
      "changed::interval-min", () => this._schedule(),
      "changed::badge-mode", () => this._onChange(),
      "changed::org-id", () => this._sourceChanged(),
      "changed::use-firefox-session", () => this._sourceChanged(),
      "changed::session-key-revision", () => this._sourceChanged(),
      "changed::history-revision", () => { this.history = []; this._onChange(); },
      this);
    this._network = Gio.NetworkMonitor.get_default();
    this._network.connectObject("network-changed", (_m, available) => {
      if (available && this.state.status === "network") this.refresh({ maxAgeMs: 30_000 });
    }, this);

    this._onChange();
    this._schedule();
    this.refresh({ maxAgeMs: 60_000 });
  }

  stop() {
    this._cancellable.cancel();
    this._session.abort();
    this._settings.disconnectObject(this);
    this._network?.disconnectObject(this);
    if (this._timer) GLib.source_remove(this._timer);
    this._timer = 0;
  }

  _schedule() {
    if (this._timer) GLib.source_remove(this._timer);
    this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, this._settings.get_int("interval-min") * 60, () => {
      this.refresh();
      return GLib.SOURCE_CONTINUE;
    });
  }

  /** Cambió la cuenta u organización: lo que esté en curso ya no sirve. */
  _sourceChanged() {
    this.state.orgCache = null;
    if (this._inflight) this._rerun = true;
    else this.refresh();
  }

  /** Pide una actualización; las solicitudes concurrentes comparten la misma consulta. */
  refresh({ maxAgeMs = 0 } = {}) {
    if (this._stopped) return Promise.resolve();
    if (this._inflight) return this._inflight;
    if (maxAgeMs && this.state.lastAttemptAt && Date.now() - this.state.lastAttemptAt < maxAgeMs) return Promise.resolve();
    this._inflight = this._run()
      .catch((e) => { if (!this._stopped) console.error("[claude-usage]", e); })
      .finally(() => { this._inflight = null; });
    return this._inflight;
  }

  async _run() {
    this.refreshing = true;
    this._onChange();
    let result;
    do {
      this._rerun = false;
      result = await this._query();
      if (this._stopped) return;
    } while (this._rerun);

    this.refreshing = false;
    const historyBefore = this.history;
    this._apply(result);
    this._onChange();
    await writeJson(stateFile(), this.state);
    if (this.history !== historyBefore) await writeJson(historyFile(), this.history);
  }

  async _query() {
    try {
      const { sessionKey, lastActiveOrg } = await resolveCredential(this._settings, this._path, this._cancellable);
      const { org, raw } = await client.fetchUsage({
        preferredId: this._settings.get_string("org-id") || null,
        cachedOrg: this.state.orgCache,
        lastActiveOrg,
      }, makeFetch(this._session, sessionKey, this._cancellable));
      const parsed = parseUsage(raw);
      if (!parsed.ok) return { status: "bad-format", error: "Formato de respuesta desconocido" };
      return { status: "ok", org, windows: parsed.windows };
    } catch (e) {
      if (!this._stopped) console.warn(`[claude-usage] error al consultar: ${e.message}`);
      const kind = e instanceof client.ClaudeError ? e.kind : "network";
      return { status: kind === "not-found" ? "bad-format" : kind, error: e.message };
    }
  }

  _apply(result) {
    const now = Date.now();
    const next = { ...this.state, status: result.status, error: result.error ?? null, lastAttemptAt: now };
    if (result.status === "ok") {
      const { windows, org } = result;
      // Los avisos comparan contra la misma cuenta: al cambiar de organización se empieza de cero.
      const sameOrg = !this.state.lastGood || this.state.lastGood.org?.uuid === org.uuid;
      const { notifications, nextState } = evaluate(windows, sameOrg ? this.state.notifyState : {}, {
        thresholds: this._settings.get_value("thresholds").deepUnpack(),
        notifyThresholds: this._settings.get_boolean("notify-thresholds"),
        notifyReset: this._settings.get_boolean("notify-reset"),
      });
      next.orgCache = org;
      next.lastGood = { windows, org, fetchedAt: now };
      next.notifyState = nextState;
      this.history = addSnapshot(this.history, windows, now);
      for (const n of notifications) this._onNotify(n);
    }
    this.state = next;
  }
}
