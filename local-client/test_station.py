"""Station rules. Run: python -m unittest discover -s local-client -p "test_*.py" -v"""
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from station import idle_expired, load_config, request_allowed, safe_local_name, static_path, station_view


class StationTests(unittest.TestCase):
    def test_guard_accepts_own_window(self):
        self.assertTrue(request_allowed("POST", "127.0.0.1:5175", "http://127.0.0.1:5175", "application/json"))
        self.assertTrue(request_allowed("GET", "127.0.0.1:5175", None, None))

    def test_guard_rejects_foreign(self):
        self.assertFalse(request_allowed("GET", "evil.example:5175", None, None))  # DNS rebinding
        self.assertFalse(request_allowed("POST", "127.0.0.1:5175", "https://evil.example", "application/json"))
        self.assertFalse(request_allowed("POST", "127.0.0.1:5175", None, "text/plain"))  # form-style CSRF
        self.assertFalse(request_allowed("GET", None, None, None))

    def test_station_view_filters_and_flags(self):
        now = datetime(2026, 12, 1, tzinfo=timezone.utc)
        live = {"expires_at": "2026-12-04T22:59:00+00:00", "revoked_at": None}
        rows = [
            {"id": "REQ-1", "printer_id": "PR-01", "access_grants": [live]},
            {"id": "REQ-2", "printer_id": "PR-09", "access_grants": [live]},
            {"id": "REQ-3", "printer_id": "PR-01", "access_grants": [{**live, "expires_at": "2026-11-30T00:00:00+00:00"}]},
            {"id": "REQ-4", "printer_id": "PR-01", "access_grants": [{**live, "revoked_at": "2026-11-29T10:00:00+00:00"}]},
        ]
        view = station_view(rows, {"PR-01"}, now)
        self.assertEqual([(r["id"], r["at_station"]) for r in view], [("REQ-1", True), ("REQ-2", False)])

    def test_safe_local_name(self):
        self.assertEqual(safe_local_name("REQ-1A2B", "STL"), "REQ-1A2B.stl")
        for bad in [("../x", "STL"), ("REQ-1", "EXE"), ("", "STL")]:
            with self.assertRaises(ValueError):
                safe_local_name(*bad)

    def test_idle_expired(self):
        self.assertFalse(idle_expired(0, 899, False))
        self.assertTrue(idle_expired(0, 901, False))
        self.assertFalse(idle_expired(0, 5000, True))

    def test_static_path_stays_inside_root(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d) / "static"
            root.mkdir()
            (root / "index.html").write_text("x")
            (Path(d) / "secret.txt").write_text("s")
            self.assertEqual(static_path(root, "/"), (root / "index.html").resolve())
            self.assertEqual(static_path(root, "/index.html"), (root / "index.html").resolve())
            for bad in ["/../secret.txt", "/..\\secret.txt", "/%2e%2e/secret.txt", "/missing.css", "/C:/Windows/win.ini"]:
                self.assertIsNone(static_path(root, bad), bad)

    def test_load_config(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "config.json"
            self.assertIsNone(load_config(p))  # missing file
            p.write_text(json.dumps({"supabase_url": "https://x.supabase.co", "supabase_anon_key": "k"}))
            self.assertIsNone(load_config(p))  # no station_printer_ids
            full = {"supabase_url": "https://x.supabase.co", "supabase_anon_key": "k", "station_printer_ids": ["PR-01"]}
            p.write_text(json.dumps(full))
            self.assertEqual(load_config(p), full)


if __name__ == "__main__":
    unittest.main()
