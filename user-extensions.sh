#!/usr/bin/env bash
# Interruptor general de las extensiones de usuario de GNOME.
#   on      las activa      off     las desactiva      status  muestra el estado (por defecto)
# Afecta a todas las extensiones de usuario, no solo a esta. Al desactivarlas,
# GNOME recuerda cuáles estaban habilitadas y las recupera con "on".
set -euo pipefail

SCHEMA=org.gnome.shell
KEY=disable-user-extensions

fail() { echo "Error: $*" >&2; exit 1; }

set_disabled() {
  [[ $(gsettings writable "$SCHEMA" "$KEY") == true ]] || fail "la configuración está bloqueada por el administrador."
  gsettings set "$SCHEMA" "$KEY" "$1"
}

show_status() {
  local dir="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions" enabled disabled path uuid mark
  if [[ $(gsettings get "$SCHEMA" "$KEY") == true ]]; then
    echo "Extensiones de usuario: DESACTIVADAS"
  else
    echo "Extensiones de usuario: ACTIVADAS"
  fi
  enabled="$(gsettings get "$SCHEMA" enabled-extensions)"
  disabled="$(gsettings get "$SCHEMA" disabled-extensions)"
  for path in "$dir"/*/; do
    [[ -d $path ]] || continue
    uuid="$(basename "$path")"
    mark="no habilitada"
    [[ $enabled != *"'$uuid'"* || $disabled == *"'$uuid'"* ]] || mark="habilitada"
    echo "  $uuid ($mark)"
  done
}

[[ $EUID -ne 0 ]] || fail "ejecutalo con tu usuario, sin sudo."
command -v gsettings >/dev/null || fail "falta el comando 'gsettings'."
case "${1:-status}" in
  on) set_disabled false ;;
  off) set_disabled true ;;
  status) ;;
  *) fail "opción desconocida: $1 (usá on, off o status)" ;;
esac
show_status
