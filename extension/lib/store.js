// Archivos JSON locales (estado e historial), legibles solo por el usuario.
import GLib from "gi://GLib";
import Gio from "gi://Gio";

Gio._promisify(Gio.File.prototype, "load_contents_async", "load_contents_finish");
Gio._promisify(Gio.File.prototype, "replace_contents_bytes_async", "replace_contents_finish");

const DIR = GLib.build_filenamev([GLib.get_user_data_dir(), "claude-usage"]);

export const stateFile = () => Gio.File.new_for_path(`${DIR}/state.json`);
export const historyFile = () => Gio.File.new_for_path(`${DIR}/history.json`);

export async function readJson(file, fallback) {
  try {
    const [contents] = await file.load_contents_async(null);
    return JSON.parse(new TextDecoder().decode(contents)) ?? fallback;
  } catch (e) {
    if (!(e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)))
      console.warn(`[claude-usage] no se pudo leer ${file.get_path()}: ${e.message}`);
    return fallback;
  }
}

export async function writeJson(file, value) {
  GLib.mkdir_with_parents(DIR, 0o700);
  await file.replace_contents_bytes_async(new GLib.Bytes(new TextEncoder().encode(JSON.stringify(value))),
    null, false, Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
}
