"""Server handlers against the fake Supabase. Run: python -m unittest discover -s local-client -p "test_*.py" -v"""
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import server
from supabase_api import ApiError
from test_supabase_api import FAKE, _Fake


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fake = ThreadingHTTPServer(("127.0.0.1", 0), _Fake)
        threading.Thread(target=cls.fake.serve_forever, daemon=True).start()
        server.CONFIG = {"supabase_url": f"http://127.0.0.1:{cls.fake.server_port}",
                         "supabase_anon_key": "anon", "station_printer_ids": ["PR-01"]}

    @classmethod
    def tearDownClass(cls):
        cls.fake.shutdown()

    def test_wrong_password_keeps_message(self):
        # A failed login must show the login function's message, not "Please log in again."
        FAKE.update(status=401, body={"error": "Matriculation number or password is incorrect."})
        with self.assertRaises(ApiError) as cm:
            server.do_login({"matriculationNumber": "100000011", "password": "wrong"})
        self.assertNotEqual(cm.exception.status, 401)
        self.assertEqual(cm.exception.message, "Matriculation number or password is incorrect.")

    def test_logout_during_download_leaves_nothing(self):
        # The student clicks Log out (or the next student logs in) while the model is downloading:
        # nothing may be written or opened afterwards.
        row = {"id": "REQ-1", "printer_id": "PR-01", "file_type": "STL", "storage_path": "u/x.stl",
               "access_grants": [{"expires_at": "2099-01-01T00:00:00+00:00", "revoked_at": None}]}
        popen_calls = []

        def download(cfg, token, path):
            server.end_session()
            return b"solid x"

        with tempfile.TemporaryDirectory() as d, \
                patch.object(server, "STATION_DIR", Path(d) / "session"), \
                patch.object(server, "close_bambu", lambda: None), \
                patch.object(server, "purge_station_dir", lambda *a: None), \
                patch.object(server, "logout", lambda cfg, token: None), \
                patch.object(server, "find_bambu_studio", lambda: "bambu-studio.exe"), \
                patch.object(server, "approved_requests", lambda cfg, token: [row]), \
                patch.object(server, "download_model", download), \
                patch.object(server.subprocess, "Popen", lambda *a, **k: popen_calls.append(a)):
            server.SESSION.update(token="t-1", user={"name": "A"}, last_activity=0.0)
            with self.assertRaises(ApiError) as cm:
                server.do_open({"requestId": "REQ-1"})
            self.assertEqual(cm.exception.status, 409)  # not 401: must not end a new student's session
            self.assertFalse((Path(d) / "session").exists())
            self.assertEqual(popen_calls, [])


    def test_bambu_running_handles_german_tasklist(self):
        # German Windows prints "ausgef\x81hrt" in the OEM code page; that must not crash the check.
        def out(data):
            return lambda *a, **k: SimpleNamespace(stdout=data, returncode=0)
        with patch.object(server.subprocess, "run", out(b"INFO: Es werden keine Aufgaben ausgef\x81hrt.\r\n")):
            self.assertFalse(server.bambu_running())
        with patch.object(server.subprocess, "run", out(b"bambu-studio.exe   4242 Console   1  300.000 K\r\n")):
            self.assertTrue(server.bambu_running())

    def test_idle_tick_survives_errors(self):
        # One failing check must not stop the 15-minute auto logout for good.
        def boom():
            raise RuntimeError("tasklist broke")
        with patch.object(server, "bambu_running", boom):
            server.SESSION.update(token="t-2", user={"name": "B"}, last_activity=0.0)
            try:
                server.idle_tick()
            finally:
                server.SESSION.update(token=None, user=None, last_activity=0.0)


class DemoModeTests(unittest.TestCase):
    def test_demo_runs_without_supabase_and_leaves_bambu_alone(self):
        names = ("CONFIG", "DEMO", "login", "profile", "logout", "approved_requests", "download_model")
        saved = {n: getattr(server, n) for n in names if hasattr(server, n)}
        self.addCleanup(lambda: vars(server).update(saved))
        server.use_demo()
        closed, opened = [], []
        with tempfile.TemporaryDirectory() as d, \
                patch.object(server, "STATION_DIR", Path(d)), \
                patch.object(server, "close_bambu", lambda: closed.append(1)), \
                patch.object(server, "purge_station_dir", lambda *a: None), \
                patch.object(server, "find_bambu_studio", lambda: "bambu-studio.exe"), \
                patch.object(server.subprocess, "Popen", lambda args, **k: opened.append(Path(args[1]))):
            out = server.do_login({"matriculationNumber": "123", "password": "anything"})
            self.assertEqual(out["user"]["matriculation_number"], "123")
            view = server.current_view(server.require_token())
            self.assertEqual({r["at_station"] for r in view}, {True, False})  # one card is greyed out
            server.do_open({"requestId": view[0]["id"]})
            self.assertEqual(opened[0].read_bytes().count(b"facet normal"), 12)  # a real cube
            server.do_logout({})
        # a demo runs on someone's own PC: never force-close their Bambu Studio
        self.assertEqual(closed, [])
        self.assertIsNone(server.SESSION["token"])


if __name__ == "__main__":
    unittest.main()
