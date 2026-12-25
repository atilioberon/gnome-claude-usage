# Uso de Claude (extensión de GNOME Shell)

Muestra en la barra superior el uso de tu suscripción de Claude (Pro/Max).

- **Indicador** con el % de la sesión (o de la ventana más exigida), coloreado por nivel: <75 %, 75–89 %, ≥90 %.
- **Menú** con la sesión de 5 h, el límite semanal, los límites por modelo, los reinicios y un gráfico de los últimos 7 días.
- **Avisos** al cruzar umbrales (75 % y 90 % por defecto) y cuando una ventana se restablece.
- **Opciones**: sesión, organización, intervalo, indicador, avisos e historial.

## Requisitos

GNOME Shell 48, 49 o 50, `gjs`, `python3` y `glib-compile-schemas` (en Ubuntu, paquete `libglib2.0-bin`).

## Instalar y desinstalar

```sh
./install.sh                # instala o actualiza; después cerrá sesión y volvé a entrar (o ver más abajo)
./uninstall.sh              # desinstala y pregunta si borrar tus datos
./uninstall.sh --purge      # borra también historial, preferencias y sessionKey
./uninstall.sh --keep-data  # conserva los datos sin preguntar
```

Todo se instala para tu usuario, sin `sudo`.

### Si la extensión no aparece

GNOME tiene un interruptor general que apaga todas las extensiones de usuario:

```sh
./user-extensions.sh status  # muestra el estado
./user-extensions.sh on      # las activa
./user-extensions.sh off     # las vuelve a desactivar
```

Afecta a todas tus extensiones de usuario, no solo a esta. Para apagar solo esta: `gnome-extensions disable claude-usage@local`.

### Cargarla sin cerrar sesión

GNOME busca extensiones nuevas solo al iniciar sesión. Para cargarla en el momento, después de `./install.sh` y con las extensiones de usuario activadas:

1. Apretá `Alt+F2`, escribí `lg` y dale a Enter (abre Looking Glass, la consola interna de GNOME).
2. En la pestaña **Evaluator**, pegá esta línea completa y dale a Enter:

   ```js
   Main.extensionManager.loadExtension(Main.extensionManager.createExtensionObject('claude-usage@local', Gio.File.new_for_path(GLib.get_home_dir() + '/.local/share/gnome-shell/extensions/claude-usage@local'), 2))
   ```

3. Apretá `Esc` para cerrar.

Hace falta una sola vez: en los próximos inicios de sesión se carga sola. Desde ahí se puede apagar y prender sin cerrar sesión:

```sh
gnome-extensions disable claude-usage@local
gnome-extensions enable claude-usage@local
```

- **Al actualizar** una versión ya cargada sí hay que cerrar sesión: GNOME no vuelve a leer los módulos que tiene en memoria.
- `install.sh` no puede hacer este paso: por seguridad, GNOME no deja que un script externo ejecute código dentro del shell.
- El comando sale del código de GNOME Shell 50; en otras versiones puede cambiar.

Si no aparece, revisá el estado y los registros:

```sh
gnome-extensions info claude-usage@local
journalctl --user -b -o cat /usr/bin/gnome-shell | grep -i claude
```

## Sesión

1. **Sesión de Firefox (por defecto).** Si iniciaste sesión en claude.ai en Firefox (deb, snap o flatpak), no hay que configurar nada. En cada consulta, la extensión copia la base de cookies del perfil a una carpeta temporal privada, lee solo `sessionKey` y `lastActiveOrg` de claude.ai y borra la copia. No usa contenedores ni ventanas privadas. Se puede desactivar en Opciones.
2. **sessionKey manual.** Para Chrome u otros navegadores: copiá la cookie `sessionKey` de claude.ai y pegala en Opciones → **Guardar y probar**. Tiene prioridad sobre Firefox.

## Privacidad

- La sessionKey manual se guarda en el llavero de GNOME. La de Firefox no se guarda.
- El historial (30 días) y el último estado quedan en `~/.local/share/claude-usage/`, legibles solo por tu usuario.
- Solo se comunica con `https://claude.ai`.

## Limitaciones

- Usa endpoints internos de claude.ai, que pueden cambiar sin aviso.
- Con la pantalla bloqueada GNOME desactiva la extensión; al desbloquear vuelve a consultar.

## Desarrollo

```sh
npm test                                              # tests de lógica y del lector de cookies
journalctl --user -f -o cat /usr/bin/gnome-shell      # registros de la extensión
gnome-extensions prefs claude-usage@local             # abre las opciones
```

`extension/lib/` contiene la lógica sin interfaz; `service.js` hace las consultas, `indicator.js` y `widgets.js` dibujan la interfaz y `prefs.js` es la ventana de opciones.

## Licencia

Copyright © 2026 Atilio Berón

Este programa es software libre: podés redistribuirlo y modificarlo bajo los términos de la Licencia Pública General de GNU, versión 3 o (a tu elección) cualquier versión posterior. Se distribuye sin ninguna garantía. El texto completo está en [LICENSE](LICENSE).

Proyecto no oficial, sin relación con Anthropic. «Claude» es una marca de Anthropic.
