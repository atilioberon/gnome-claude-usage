"""Lee de Firefox SOLO las cookies sessionKey y lastActiveOrg de claude.ai.

Imprime un JSON: {"sessionKey": str|null, "lastActiveOrg": str|null}.
Firefox mantiene bloqueada su base, así que se trabaja sobre una copia temporal
privada que se borra al terminar. Nunca escribe en el perfil.
"""
import configparser
import json
import os
import shutil
import sqlite3
import sys
import tempfile
import time
from pathlib import Path

ROOTS = (
    ".mozilla/firefox",
    ".config/mozilla/firefox",
    "snap/firefox/common/.mozilla/firefox",
    ".var/app/org.mozilla.firefox/.mozilla/firefox",
    ".var/app/org.mozilla.firefox/config/mozilla/firefox",
)


def profile_dirs(home):
    found = []
    for root in (Path(home) / r for r in ROOTS):
        ini = configparser.RawConfigParser(strict=False)
        try:
            ini.read(root / "profiles.ini", encoding="utf-8")
        except (OSError, configparser.Error, UnicodeDecodeError):
            continue
        for name in ini.sections():
            path = ini.get(name, "Path", fallback=None)
            if not name.startswith("Profile") or not path:
                continue
            relative = ini.get(name, "IsRelative", fallback="1") == "1"
            folder = root / path if relative else Path(path)
            if (folder / "cookies.sqlite").is_file() and folder not in found:
                found.append(folder)
    return found


def read_profile(folder, now):
    """Devuelve (último acceso, {cookie: valor}) o None si no hay sesión vigente."""
    with tempfile.TemporaryDirectory(prefix="claude-usage-", dir=os.environ.get("XDG_RUNTIME_DIR")) as tmp:
        for name in ("cookies.sqlite", "cookies.sqlite-wal"):
            try:
                shutil.copyfile(folder / name, Path(tmp) / name)
            except FileNotFoundError:
                pass
        db = sqlite3.connect(Path(tmp) / "cookies.sqlite")
        try:
            # originAttributes = '' descarta contenedores y cookies particionadas.
            rows = db.execute(
                "SELECT name, value, expiry, lastAccessed FROM moz_cookies"
                " WHERE host IN ('claude.ai', '.claude.ai')"
                " AND name IN ('sessionKey', 'lastActiveOrg') AND originAttributes = ''"
                " ORDER BY lastAccessed"
            ).fetchall()
        finally:
            db.close()
    cookies, accessed = {}, 0
    for name, value, expiry, last in rows:
        # Según la versión, Firefox guarda expiry en segundos o en milisegundos.
        seconds = expiry / 1000 if expiry > 1e11 else expiry
        if seconds <= now:
            continue
        cookies[name] = value
        if name == "sessionKey":
            accessed = last
    return (accessed, cookies) if cookies.get("sessionKey") else None


def find_session(home, now=None):
    now = time.time() if now is None else now
    best = None
    for folder in profile_dirs(home):
        try:
            current = read_profile(folder, now)
        except (OSError, sqlite3.Error) as e:
            print(f"No se pudo leer un perfil de Firefox: {e}", file=sys.stderr)
            continue
        if current and (best is None or current[0] > best[0]):
            best = current
    cookies = best[1] if best else {}
    return {name: cookies.get(name) for name in ("sessionKey", "lastActiveOrg")}


if __name__ == "__main__":
    json.dump(find_session(Path.home()), sys.stdout)
