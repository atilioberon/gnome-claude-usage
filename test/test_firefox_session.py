"""Prueba el lector de cookies con perfiles de Firefox falsos (nunca toca los reales)."""
import importlib.util
import sqlite3
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "extension/helpers/firefox_session.py"
spec = importlib.util.spec_from_file_location("firefox_session", SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

NOW = 1_800_000_000


class FirefoxSessionTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)

    def profile(self, root, name, rows):
        folder = self.home / root / name
        folder.mkdir(parents=True)
        with open(self.home / root / "profiles.ini", "a") as f:
            f.write(f"[Profile{name}]\nName={name}\nIsRelative=1\nPath={name}\n\n")
        db = sqlite3.connect(folder / "cookies.sqlite")
        self.addCleanup(db.close)
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("CREATE TABLE moz_cookies (name, value, host, expiry, lastAccessed, originAttributes)")
        db.executemany("INSERT INTO moz_cookies VALUES (?,?,?,?,?,?)", rows)
        db.commit()
        return db  # abierta: los datos siguen en el WAL, como con Firefox en marcha

    def find(self):
        return module.find_session(self.home, NOW)

    def test_sin_firefox(self):
        self.assertEqual(self.find(), {"sessionKey": None, "lastActiveOrg": None})

    def test_lee_con_firefox_abierto_y_bloqueado(self):
        db = self.profile(".mozilla/firefox", "a", [
            ("sessionKey", "sk-ant-sid01-x", ".claude.ai", NOW + 10, 5, ""),
            ("lastActiveOrg", "org-1", ".claude.ai", (NOW + 10) * 1000, 5, ""),
        ])
        db.execute("BEGIN EXCLUSIVE")
        self.assertEqual(self.find(), {"sessionKey": "sk-ant-sid01-x", "lastActiveOrg": "org-1"})

    def test_descarta_vencidas_contenedores_y_otros_sitios(self):
        self.profile(".mozilla/firefox", "a", [
            ("sessionKey", "vencida", ".claude.ai", NOW - 1, 9, ""),
            ("sessionKey", "vencida-ms", "claude.ai", (NOW - 1) * 1000, 9, ""),
            ("sessionKey", "contenedor", ".claude.ai", NOW + 10, 9, "^userContextId=2"),
            ("sessionKey", "otro", ".notclaude.ai", NOW + 10, 9, ""),
        ])
        self.assertIsNone(self.find()["sessionKey"])

    def test_elige_el_perfil_usado_mas_recientemente(self):
        self.profile(".mozilla/firefox", "a", [("sessionKey", "vieja", ".claude.ai", NOW + 10, 1, "")])
        self.profile("snap/firefox/common/.mozilla/firefox", "b", [("sessionKey", "nueva", ".claude.ai", NOW + 10, 2, "")])
        self.assertEqual(self.find()["sessionKey"], "nueva")


if __name__ == "__main__":
    unittest.main()
