"""Supabase HTTP wrappers against a fake server. Run: python -m unittest discover -s local-client -p "test_*.py" -v"""
import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from supabase_api import ApiError, approved_requests, login, logout

FAKE = {"status": 200, "body": {}, "headers": {}}


class _Fake(BaseHTTPRequestHandler):
    def _answer(self):
        FAKE["headers"] = {k.lower(): v for k, v in self.headers.items()}
        FAKE["path"] = self.path
        n = int(self.headers.get("Content-Length") or 0)
        if n:
            self.rfile.read(n)
        data = json.dumps(FAKE["body"]).encode()
        self.send_response(FAKE["status"])
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    do_GET = do_POST = _answer

    def log_message(self, *args):
        pass


class SupabaseApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), _Fake)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.cfg = {"supabase_url": f"http://127.0.0.1:{cls.server.server_port}", "supabase_anon_key": "anon"}

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def test_login_error_message_passes_through(self):
        FAKE.update(status=401, body={"error": "Matriculation number or password is incorrect."})
        with self.assertRaises(ApiError) as cm:
            login(self.cfg, "100000011", "x")
        self.assertEqual((cm.exception.status, cm.exception.message), (401, "Matriculation number or password is incorrect."))

    def test_login_sends_anon_key(self):
        FAKE.update(status=200, body={"access_token": "a", "refresh_token": "r"})
        self.assertEqual(login(self.cfg, "100000011", "pw")["access_token"], "a")
        self.assertEqual(FAKE["headers"]["apikey"], "anon")

    def test_requests_401(self):
        FAKE.update(status=401, body={"message": "JWT expired"})
        with self.assertRaises(ApiError) as cm:
            approved_requests(self.cfg, "t")
        self.assertEqual(cm.exception.status, 401)

    def test_logout_is_local(self):
        # Logging out at the lab PC must not sign the student out of the website on their own devices.
        FAKE.update(status=204, body={})
        logout(self.cfg, "t")
        self.assertEqual(FAKE["path"], "/auth/v1/logout?scope=local")

    def test_network_down(self):
        with self.assertRaises(ApiError) as cm:
            approved_requests({**self.cfg, "supabase_url": "http://127.0.0.1:9"}, "t")
        self.assertEqual((cm.exception.status, cm.exception.message), (0, "Cannot reach the server. Check the network."))


if __name__ == "__main__":
    unittest.main()
