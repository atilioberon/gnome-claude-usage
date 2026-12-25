#!/usr/bin/env bash
# Desinstala la extensión del usuario actual.
#   --purge      borra también historial, preferencias y la sessionKey guardada
#   --keep-data  los conserva sin preguntar
set -euo pipefail

UUID="claude-usage@local"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
DEST="$DATA_HOME/gnome-shell/extensions/$UUID"
DATA="$DATA_HOME/claude-usage"

fail() { echo "Error: $*" >&2; exit 1; }

[[ $EUID -ne 0 ]] || fail "ejecutalo con tu usuario, sin sudo."
purge=ask
case "${1:-}" in
  --purge) purge=yes ;;
  --keep-data) purge=no ;;
  "") ;;
  *) fail "opción desconocida: $1 (usá --purge o --keep-data)" ;;
esac
if [[ $purge == ask ]]; then
  purge=no
  if [[ -t 0 ]]; then
    read -r -p "¿Borrar también historial, preferencias y sessionKey guardada? [s/N] " answer || answer=
    [[ ! $answer =~ ^[sSyY] ]] || purge=yes
  fi
fi

gjs -m "$HERE/tools/shell-config.js" disable "$UUID"

if [[ $purge == yes ]]; then
  # Un segundo para que GNOME termine de desactivarla antes de borrar sus datos.
  sleep 1
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  mkdir "$tmp/schemas"
  glib-compile-schemas --targetdir="$tmp/schemas" "$HERE/extension/schemas"
  gjs -m "$HERE/tools/shell-config.js" purge "$tmp" ||
    fail "no se pudieron borrar las preferencias o la sessionKey; la extensión quedó desactivada pero no borrada."
  rm -rf "$DATA"
fi
rm -rf "$DEST"

echo "Extensión desinstalada."
if [[ $purge == yes ]]; then
  echo "También se borraron el historial, las preferencias y la sessionKey."
else
  echo "Se conservaron historial, preferencias y sessionKey. Para borrarlos: ./uninstall.sh --purge"
fi
