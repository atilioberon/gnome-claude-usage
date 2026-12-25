// Indicador de la barra superior y su menú.
import Atk from "gi://Atk";
import Clutter from "gi://Clutter";
import GLib from "gi://GLib";
import GObject from "gi://GObject";
import Pango from "gi://Pango";
import St from "gi://St";
import * as PanelMenu from "resource:///org/gnome/shell/ui/panelMenu.js";
import * as PopupMenu from "resource:///org/gnome/shell/ui/popupMenu.js";
import { Spinner } from "resource:///org/gnome/shell/ui/animation.js";
import { BASE_URL, USAGE_PAGE_URL } from "./lib/claude-client.js";
import { describeDay, lastSevenDays } from "./lib/history.js";
import { LEVEL_TEXT, levelFor } from "./lib/levels.js";
import { describeWindow, formatAgo, formatResetLine } from "./lib/time-format.js";
import { findWindow } from "./lib/usage-model.js";
import { badgeView } from "./lib/view.js";
import { bar, column, ring } from "./widgets.js";

const VERTICAL = Clutter.Orientation.VERTICAL;
const CHART_HINT = "máx. semanal por día";

// Las organizaciones personales se llaman "<email>'s Organization": no mostramos el email.
const PERSONAL_ORG = /^(.+@.+)'s Organization$/i;

function label(text, styleClass = "", props = {}) {
  const l = new St.Label({ text, style_class: styleClass, y_align: Clutter.ActorAlign.CENTER, ...props });
  return l;
}

function wrapped(text, styleClass) {
  const l = label(text, styleClass, { x_expand: true });
  l.clutter_text.line_wrap = true;
  l.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
  l.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
  return l;
}

function box(styleClass, vertical, children = [], props = {}) {
  const b = new St.BoxLayout({ style_class: styleClass, ...(vertical ? { orientation: VERTICAL } : {}), ...props });
  for (const c of children) if (c) b.add_child(c);
  return b;
}

export const UsageIndicator = GObject.registerClass(
class ClaudeUsageIndicator extends PanelMenu.Button {
  _init({ service, settings, icon, openUrl, openPreferences }) {
    super._init(0.5, "Uso de Claude");
    this._service = service;
    this._settings = settings;
    this._openUrl = openUrl;
    this._openPreferences = openPreferences;
    this._showEmail = false;
    this._noticeKey = null;
    this._tick = 0;

    this._badge = label("", "claude-usage-badge");
    this.add_child(box("claude-usage-panel", false, [
      new St.Icon({ gicon: icon, style_class: "system-status-icon" }), this._badge,
    ]));

    this._buildMenu(icon);
    this.menu.connect("open-state-changed", (_m, open) => this._onOpen(open));
    this.connect("destroy", () => this._stopTick());
    this.sync();
  }

  _buildMenu(icon) {
    const section = new PopupMenu.PopupMenuSection();
    this.menu.addMenuItem(section);

    this._plan = label("", "claude-usage-plan", { visible: false });
    this._orgLabel = label("", "claude-usage-muted");
    this._orgLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    this._org = new St.Button({ child: this._orgLabel, style_class: "claude-usage-org", visible: false });
    this._org.connect("clicked", () => { this._showEmail = !this._showEmail; this._syncHeader(); });

    this._refreshIcon = new St.Icon({ icon_name: "view-refresh-symbolic", icon_size: 16 });
    this._spinner = new Spinner(16, { hideOnStop: true });
    const refresh = this._iconButton("Actualizar",
      box("", false, [this._refreshIcon, this._spinner]), () => this._service.refresh());
    const prefs = this._iconButton("Opciones",
      new St.Icon({ icon_name: "emblem-system-symbolic", icon_size: 16 }), () => this._leave(this._openPreferences));

    const header = box("claude-usage-header", false, [
      new St.Icon({ gicon: icon, icon_size: 28 }),
      box("", true, [
        label("Uso de Claude", "claude-usage-title"),
        box("claude-usage-sub", false, [this._plan, this._org]),
      ], { x_expand: true }),
      refresh, prefs,
    ]);

    this._notice = box("claude-usage-card", true, [], { visible: false });
    this._loading = box("claude-usage-card", false, [label("Cargando uso…", "claude-usage-muted")]);
    this._content = box("claude-usage-content", true);
    this._foot = label("—", "claude-usage-foot", { x_align: Clutter.ActorAlign.CENTER });
    this._root = box("claude-usage-root", true, [header, this._notice, this._loading, this._content, this._foot]);
    section.actor.add_child(this._root);
  }

  _iconButton(name, child, onClick) {
    const b = new St.Button({
      child, style_class: "claude-usage-icon-button", accessible_name: name,
      can_focus: true, y_align: Clutter.ActorAlign.CENTER,
    });
    b.connect("clicked", onClick);
    return b;
  }

  _leave(action) {
    this.menu.close();
    action();
  }

  _onOpen(open) {
    this._stopTick();
    if (!open) return;
    this.sync();
    this._service.refresh({ maxAgeMs: 60_000 });
    // La cuenta regresiva y el "hace X min" se refrescan solos.
    this._tick = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
      this.sync();
      return GLib.SOURCE_CONTINUE;
    });
  }

  _stopTick() {
    if (this._tick) GLib.source_remove(this._tick);
    this._tick = 0;
  }

  // --- render ---

  sync() {
    const view = badgeView(this._service.state, this._settings.get_string("badge-mode"));
    this._badge.visible = view.text !== "";
    this._badge.text = view.text === "!" || !view.text ? view.text : `${view.text}%`;
    this._badge.style = `background-color: ${view.bg}; color: ${view.fg};`;
    this.accessible_name = view.title;
    if (this.menu.isOpen) this._syncMenu();
  }

  _syncMenu() {
    const now = Date.now();
    const { status, lastGood } = this._service.state;
    const windows = lastGood?.windows ?? [];
    const hasData = windows.length > 0;

    // El tema del shell puede ser claro u oscuro: se deduce del color del texto.
    const fg = this._root.get_theme_node().get_foreground_color();
    this._light = (fg.red + fg.green + fg.blue) / 3 < 128;
    if (this._light) this._root.add_style_class_name("light");
    else this._root.remove_style_class_name("light");

    this._syncHeader();
    this._syncNotice(status, hasData);
    this._loading.visible = !hasData && (status === null || status === "ok");

    this._content.visible = hasData;
    this._content.destroy_all_children();
    if (hasData) {
      this._content.opacity = ["no-session", "cloudflare", "keyring"].includes(status) ? 153 : 255;
      for (const card of [
        this._sessionCard(findWindow(windows, "five_hour"), now), this._weeklyCard(windows, now), this._chartCard(now),
      ]) if (card) this._content.add_child(card);
    }

    let foot = lastGood?.fetchedAt ? formatAgo(lastGood.fetchedAt, now) : status ? "Sin datos" : "—";
    if (hasData && status === "network") foot += " · sin conexión";
    this._foot.text = foot;
  }

  _syncHeader() {
    this._refreshIcon.visible = !this._service.refreshing;
    if (this._service.refreshing) this._spinner.play();
    else this._spinner.stop();

    const org = this._service.state.lastGood?.org;
    this._plan.visible = Boolean(org?.plan);
    this._plan.text = org?.plan ?? "";
    const email = PERSONAL_ORG.exec(org?.name ?? "")?.[1] ?? null;
    this._org.visible = Boolean(org);
    this._org.reactive = this._org.can_focus = Boolean(email);
    this._orgLabel.text = email ? (this._showEmail ? email : "Organización personal") : org?.name ?? "";
    this._org.accessible_name = email && !this._showEmail ? "Mostrar email de la cuenta" : this._orgLabel.text;
  }

  _syncNotice(status, hasData) {
    // Con datos previos, la falta de red solo se indica en el pie.
    const key = status === "network" && hasData ? null : `${status}:${hasData}`;
    if (key === this._noticeKey) return;
    this._noticeKey = key;
    const notice = key && this._noticeFor(status, hasData);
    this._notice.destroy_all_children();
    this._notice.visible = Boolean(notice);
    if (!notice) return;
    const actions = notice.actions.map(([text, onClick], i) => {
      const b = new St.Button({ label: text, can_focus: true, style_class: `claude-usage-button${i ? "" : " primary"}` });
      b.connect("clicked", onClick);
      return b;
    });
    this._notice.add_child(wrapped(notice.title, "claude-usage-heading"));
    this._notice.add_child(wrapped(notice.text, "claude-usage-muted"));
    this._notice.add_child(box("claude-usage-actions", false, actions));
  }

  _noticeFor(status, hasData) {
    const claude = ["Abrir claude.ai", () => this._leave(() => this._openUrl(BASE_URL))];
    const options = ["Configurar sessionKey", () => this._leave(this._openPreferences)];
    const retry = ["Reintentar", () => this._service.refresh()];
    switch (status) {
      case "no-session": return {
        title: hasData ? "Sesión no válida" : "Iniciá sesión en claude.ai",
        text: "No se pudo autenticar con tu cuenta. Iniciá sesión en claude.ai en Firefox o pegá tu sessionKey en Opciones.",
        actions: [claude, options],
      };
      case "keyring": return {
        title: "No se pudo leer la sessionKey",
        text: "Desbloqueá el llavero de GNOME y reintentá, o volvé a guardar la sessionKey en Opciones.",
        actions: [retry, options],
      };
      case "cloudflare": return {
        title: "claude.ai pide validar el navegador",
        text: "Cloudflare bloqueó la consulta. Suele ser temporal: reintentá en unos minutos.",
        actions: [retry, claude],
      };
      case "network": return {
        title: "Sin conexión con claude.ai",
        text: "No se pudo obtener el uso. Revisá tu conexión e intentá de nuevo.",
        actions: [retry],
      };
      case "bad-format": return {
        title: "Formato de respuesta desconocido",
        text: "claude.ai cambió su respuesta de uso y la extensión no la reconoce. Podés ver tu uso directamente en claude.ai.",
        actions: [["Ver uso en claude.ai", () => this._leave(() => this._openUrl(USAGE_PAGE_URL))]],
      };
      default: return null;
    }
  }

  // --- tarjetas ---

  _sessionCard(w, now) {
    if (!w) return null;
    const level = levelFor(w.percent);
    const meter = new St.Widget({
      layout_manager: new Clutter.BinLayout(), accessible_role: Atk.Role.LEVEL_BAR, accessible_name: describeWindow(w, now),
    });
    meter.add_child(ring(w.percent, level, this._light));
    meter.add_child(label(`${w.percent}%`, `claude-usage-big ${level}`, {
      x_align: Clutter.ActorAlign.CENTER, x_expand: true, y_expand: true,
    }));
    return box("claude-usage-card claude-usage-session", false, [
      meter,
      box("", true, [
        label(w.label, "claude-usage-heading"),
        wrapped(formatResetLine(w.resetsAt, now, { kind: w.kind }), "claude-usage-muted"),
        level === "normal" ? null : label(`Nivel ${LEVEL_TEXT[level]}`, `claude-usage-level ${level}`),
      ], { x_expand: true, y_align: Clutter.ActorAlign.CENTER }),
    ]);
  }

  _barRow(w, now, model = false) {
    const level = levelFor(w.percent);
    return box("claude-usage-row", true, [
      box("", false, [
        label(w.label, model ? "claude-usage-muted" : "claude-usage-heading", { x_expand: true }),
        label(`${w.percent}%`, `${model ? "claude-usage-heading" : "claude-usage-percent"} ${level}`),
      ]),
      bar(w.percent, level, this._light, model ? 6 : 12),
      wrapped(formatResetLine(w.resetsAt, now, { kind: w.kind }), "claude-usage-muted"),
    ], { accessible_role: Atk.Role.LEVEL_BAR, accessible_name: describeWindow(w, now) });
  }

  _weeklyCard(windows, now) {
    const weekly = findWindow(windows, "seven_day");
    const models = windows.filter((w) => w.kind === "weekly-model");
    if (!weekly && !models.length) return null;
    return box("claude-usage-card claude-usage-weekly", true, [
      weekly && this._barRow(weekly, now),
      ...models.map((m) => this._barRow(m, now, true)),
    ]);
  }

  _chartCard(now) {
    const hint = label(CHART_HINT, "claude-usage-hint");
    // Al redibujar, la columna bajo el puntero pierde el hover cuando la etiqueta ya no existe.
    let alive = true;
    hint.connect("destroy", () => { alive = false; });
    const days = lastSevenDays(this._service.history, now).map((d) => {
      const description = describeDay(d);
      const day = box("claude-usage-day", true, [
        column(d.weeklyMax, levelFor(d.weeklyMax ?? 0), d.isToday, this._light),
        label(d.initial, `claude-usage-hint${d.isToday ? " today" : ""}`, { x_align: Clutter.ActorAlign.CENTER }),
      ], { x_expand: true, reactive: true, track_hover: true, accessible_name: d.isToday ? `Hoy, ${description}` : description });
      day.connect("notify::hover", () => { if (alive) hint.text = day.hover ? description : CHART_HINT; });
      return day;
    });
    return box("claude-usage-card", true, [
      box("", false, [label("Últimos 7 días", "claude-usage-heading", { x_expand: true }), hint]),
      box("claude-usage-chart", false, days),
    ]);
  }
});
