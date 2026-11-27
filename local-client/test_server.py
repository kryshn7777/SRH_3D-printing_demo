"""Server handlers against the fake Supabase. Run: python -m unittest discover -s local-client -p "test_*.py" -v"""
import threading
import unittest
from http.server import ThreadingHTTPServer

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


if __name__ == "__main__":
    unittest.main()
