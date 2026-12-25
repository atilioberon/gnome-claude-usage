import Gio from "gi://Gio";
import GLib from "gi://GLib";
import { Extension } from "resource:///org/gnome/shell/extensions/extension.js";
import * as Main from "resource:///org/gnome/shell/ui/main.js";
import * as MessageTray from "resource:///org/gnome/shell/ui/messageTray.js";
import { USAGE_PAGE_URL } from "./lib/claude-client.js";
import { buildMessage } from "./lib/view.js";
import { UsageIndicator } from "./indicator.js";
import { UsageService } from "./service.js";

export default class ClaudeUsageExtension extends Extension {
  enable() {
    this._icon = Gio.FileIcon.new(this.dir.get_child("icons").get_child("icon.svg"));
    this._settings = this.getSettings();
    this._service = new UsageService({
      settings: this._settings,
      path: this.path,
      onChange: () => this._indicator?.sync(),
      onNotify: (n) => this._notify(n),
    });
    this._indicator = new UsageIndicator({
      service: this._service,
      settings: this._settings,
      icon: this._icon,
      openUrl: (url) => this._openUrl(url),
      openPreferences: () => this.openPreferences(),
    });
    Main.panel.addToStatusArea(this.uuid, this._indicator);
    this._service.start().catch((e) => console.error("[claude-usage]", e));
  }

  disable() {
    this._service.stop();
    this._service = null;
    this._indicator.destroy();
    this._indicator = null;
    this._source?.destroy();
    this._source = null;
    this._settings = null;
    this._icon = null;
  }

  _openUrl(url) {
    try {
      Gio.AppInfo.launch_default_for_uri(url, global.create_app_launch_context(0, -1));
    } catch (e) {
      if (!(e instanceof GLib.Error)) throw e;
      Main.notifyError("Uso de Claude", `No se pudo abrir ${url}: ${e.message}`);
    }
  }

  _notify(n) {
    if (!this._source) {
      this._source = new MessageTray.Source({ title: "Uso de Claude", icon: this._icon });
      this._source.connect("destroy", () => { this._source = null; });
      Main.messageTray.add(this._source);
    }
    const { title, message } = buildMessage(n);
    const notification = new MessageTray.Notification({ source: this._source, title, body: message, gicon: this._icon });
    notification.connect("activated", () => this._openUrl(USAGE_PAGE_URL));
    this._source.addNotification(notification);
  }
}
