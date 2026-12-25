// Ayudante de install.sh y uninstall.sh. Uso: gjs -m shell-config.js <comando> <argumento>
//   enable <uuid> | disable <uuid>      edita la lista de extensiones habilitadas de GNOME
//   purge <carpeta con schemas/>        borra las preferencias y la sessionKey del llavero
import Gio from "gi://Gio";
import System from "system";

const SCHEMA = "org.gnome.shell.extensions.claude-usage";
const [command, argument] = System.programArgs;

function setEnabled(uuid, enabled) {
  const shell = new Gio.Settings({ schema_id: "org.gnome.shell" });
  const update = (key, include) => {
    const before = shell.get_strv(key);
    const after = before.filter((id) => id !== uuid);
    if (include) after.push(uuid);
    if (after.length !== before.length) shell.set_strv(key, after);
  };
  update("enabled-extensions", enabled);
  update("disabled-extensions", false);
  if (enabled && shell.get_boolean("disable-user-extensions"))
    print("Aviso: las extensiones de usuario están desactivadas en GNOME; activalas con ./user-extensions.sh on");
}

async function purge(dir) {
  const source = Gio.SettingsSchemaSource.new_from_directory(`${dir}/schemas`, Gio.SettingsSchemaSource.get_default(), false);
  const schema = source.lookup(SCHEMA, false);
  const settings = new Gio.Settings({ settings_schema: schema });
  if (settings.get_boolean("has-session-key")) {
    const { default: Secret } = await import("gi://Secret");
    const secretSchema = new Secret.Schema(SCHEMA, Secret.SchemaFlags.NONE, { service: Secret.SchemaAttributeType.STRING });
    Secret.password_clear_sync(secretSchema, { service: "claude-usage" }, null);
  }
  for (const key of schema.list_keys()) settings.reset(key);
}

try {
  if (command === "enable" || command === "disable") setEnabled(argument, command === "enable");
  else if (command === "purge") await purge(argument);
  else throw new Error(`comando desconocido: ${command}`);
  Gio.Settings.sync();
} catch (e) {
  printerr(`Error: ${e.message}`);
  System.exit(1);
}
