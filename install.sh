#!/usr/bin/env bash
# Instala (o actualiza) la extensión para el usuario actual.
set -euo pipefail

UUID="claude-usage@local"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PARENT="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"
DEST="$PARENT/$UUID"

fail() { echo "Error: $*" >&2; exit 1; }

[[ $EUID -ne 0 ]] || fail "ejecutalo con tu usuario, sin sudo."
for cmd in gnome-shell gjs python3 glib-compile-schemas; do
  command -v "$cmd" >/dev/null || fail "falta el comando '$cmd'."
done
version="$(gnome-shell --version | grep -oE '[0-9]+' | head -n1)"
grep -q "\"$version\"" "$HERE/extension/metadata.json" ||
  fail "GNOME Shell $version no está soportado (ver shell-version en extension/metadata.json)."

mkdir -p "$PARENT"
# Se prepara aparte y se reemplaza al final: si algo falla, queda la versión anterior.
STAGING="$(mktemp -d "$PARENT/../.claude-usage.XXXXXX")"
trap 'rm -rf "$STAGING"' EXIT
cp -r "$HERE/extension/." "$STAGING/"
cp "$HERE/LICENSE" "$STAGING/"
glib-compile-schemas --strict "$STAGING/schemas"
chmod 755 "$STAGING"

updating=no
[[ ! -e "$DEST" ]] || updating=yes
rm -rf "$DEST"
mv "$STAGING" "$DEST"

gjs -m "$HERE/tools/shell-config.js" enable "$UUID"

if [[ $updating == yes ]]; then echo "Extensión actualizada en $DEST"; else echo "Extensión instalada en $DEST"; fi
echo "Cerrá la sesión de GNOME y volvé a entrar para que se cargue."
