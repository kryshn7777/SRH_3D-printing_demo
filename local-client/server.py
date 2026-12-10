#!/usr/bin/env python3
"""
SRH University Berlin - MakerLab station client (lab PC).
A student logs in with their 3D-printing account, sees their approved requests and opens the
model in Bambu Studio. Tokens stay in this process's memory; files live in the station folder
only for the session. Standard library only.
"""

import json
import mimetypes
import os
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import demo_api
from station import (HOST, PORT, STATION_DIR, idle_expired, load_config, purge_station_dir,
                     request_allowed, safe_local_name, static_path, station_view)
from supabase_api import ApiError, approved_requests, download_model, login, logout, profile

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
CONFIG = load_config(BASE_DIR / "config.json")
MAX_BODY = 4096

# Candidate paths for Bambu Studio executable on Windows
BAMBU_PATHS = [
    Path(r"C:\Program Files\Bambu Studio\bambu-studio.exe"),
    Path(os.path.expandvars(r"%LOCALAPPDATA%\Programs\BambuStudio\bambu-studio.exe")),
    Path(r"C:\Program Files (x86)\Bambu Studio\bambu-studio.exe"),
]

# ponytail: one global lock, fine for a one-student kiosk
LOCK = threading.Lock()
SESSION = {"token": None, "user": None, "last_activity": 0.0}
DEMO = False


def use_demo() -> None:
    """Swap Supabase for the sample data in demo_api. Only for `--demo`."""
    global DEMO
    DEMO = True
    globals().update({name: getattr(demo_api, name) for name in
                      ("CONFIG", "login", "profile", "logout", "approved_requests", "download_model")})


def find_bambu_studio():
    for p in BAMBU_PATHS:
        if p.exists():
            return str(p)
    return None


def bambu_running() -> bool:
    # bytes, not text: tasklist writes the OEM code page (e.g. German "ausgef\x81hrt"), which text
    # decoding with the ANSI code page would choke on
    out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq bambu-studio.exe", "/NH"],
                         capture_output=True).stdout
    return b"bambu-studio.exe" in out.lower()


def close_bambu() -> None:
    subprocess.run(["taskkill", "/IM", "bambu-studio.exe", "/F"], capture_output=True)


def end_session() -> None:
    """Close Bambu Studio, delete the station folder, revoke the session, forget everything."""
    with LOCK:
        token = SESSION["token"]
        SESSION.update(token=None, user=None, last_activity=0.0)
    if not DEMO:  # a demo runs on someone's own PC: do not force-close their Bambu Studio
        close_bambu()
    purge_station_dir()
    if token and CONFIG:
        logout(CONFIG, token)


def idle_tick() -> None:
    """One auto-logout check. Never raises: a failed check must not stop the watcher for good."""
    try:
        if not SESSION["token"]:
            return
        running = bambu_running()
        if running:
            SESSION["last_activity"] = time.time()
        elif idle_expired(SESSION["last_activity"], time.time(), running):
            end_session()
    except Exception as e:
        print(f"auto-logout check failed: {e!r}")


def idle_watch() -> None:
    while True:
        time.sleep(30)
        idle_tick()


def require_token() -> str:
    token = SESSION["token"]
    if not token:
        raise ApiError(401, "Please log in again.")
    return token


def current_view(token: str) -> list[dict]:
    rows = approved_requests(CONFIG, token)
    return station_view(rows, set(CONFIG["station_printer_ids"]), datetime.now(timezone.utc))


def do_login(body: dict) -> dict:
    if not CONFIG:
        raise ApiError(503, "This station is not configured.")
    ident = str(body.get("matriculationNumber", "")).strip()
    password = str(body.get("password", ""))
    if not ident or not password:
        raise ApiError(400, "Enter your matriculation number and password.")
    try:
        token = login(CONFIG, ident, password)["access_token"]
    except ApiError as e:
        # 401 here means "wrong password", not "session expired": keep the login function's message.
        raise ApiError(400 if e.status == 401 else e.status, e.message) from None
    try:
        user = profile(CONFIG, token)
    except ApiError:
        logout(CONFIG, token)
        raise
    end_session()  # whatever the previous student left behind
    with LOCK:
        SESSION.update(token=token, user=user, last_activity=time.time())
    return {"ok": True, "user": user}


def do_open(body: dict) -> dict:
    token = require_token()  # one session for the whole open, even if Log out happens meanwhile
    rid = str(body.get("requestId", ""))
    row = next((r for r in current_view(token) if r["id"] == rid), None)
    if not row or not row.get("storage_path"):
        raise ApiError(404, "Request not found.")
    if not row["at_station"]:
        raise ApiError(403, "This request is for a printer that is not at this station.")
    exe = find_bambu_studio()
    if not exe:
        raise ApiError(500, "Bambu Studio was not found on this PC.")
    target = STATION_DIR / safe_local_name(row["id"], row["file_type"])
    data = download_model(CONFIG, token, row["storage_path"])
    with LOCK:  # end_session waits for this, and a session that ended during the download gets nothing
        if SESSION["token"] != token:
            raise ApiError(409, "Your session ended. Please log in again.")
        STATION_DIR.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        subprocess.Popen([exe, str(target)], shell=False,
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        SESSION["last_activity"] = time.time()
    return {"ok": True}


def do_logout(_body: dict) -> dict:
    end_session()
    return {"ok": True}


POST_ROUTES = {"/api/login": do_login, "/api/open": do_open, "/api/logout": do_logout}


class StationRequestHandler(BaseHTTPRequestHandler):
    def end_headers(self):
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "frame-ancestors 'none'")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, status: int, data: dict):
        out = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def allowed(self, method: str) -> bool:
        ok = request_allowed(method, self.headers.get("Host"), self.headers.get("Origin"),
                             self.headers.get("Content-Type"))
        if not ok:
            self.send_json(403, {"ok": False, "error": "Forbidden."})
        return ok

    def run_api(self, fn, body: dict | None = None):
        try:
            self.send_json(200, fn(body) if body is not None else fn())
        except ApiError as e:
            if e.status == 401:
                if SESSION["token"]:
                    end_session()
                self.send_json(401, {"ok": False, "error": "Please log in again."})
            else:
                self.send_json(e.status or 502, {"ok": False, "error": e.message})
        except ValueError:
            self.send_json(400, {"ok": False, "error": "Invalid request."})
        except Exception:
            self.send_json(500, {"ok": False, "error": "Something went wrong. Please try again."})

    def do_GET(self):
        if not self.allowed("GET"):
            return
        path = urlparse(self.path).path
        if path == "/api/status":
            self.send_json(200, {
                "configured": CONFIG is not None,
                "bambu_detected": find_bambu_studio() is not None,
                "logged_in": bool(SESSION["token"]),
                "user": SESSION["user"],
                "demo": DEMO,
            })
            return
        if path == "/api/requests":
            self.run_api(lambda: {"ok": True, "requests": current_view(require_token())})
            return
        target = static_path(STATIC_DIR, path)
        if not target:
            self.send_error(404)
            return
        content = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(str(target))[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self):
        if not self.allowed("POST"):
            return
        fn = POST_ROUTES.get(urlparse(self.path).path)
        if not fn:
            self.send_json(404, {"ok": False, "error": "Not found."})
            return
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            self.send_json(413, {"ok": False, "error": "Request too large."})
            return
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            body = None
        if not isinstance(body, dict):
            self.send_json(400, {"ok": False, "error": "Invalid request."})
            return
        self.run_api(fn, body)

    def log_message(self, fmt, *args):
        pass  # no request logs: paths could carry request ids of the previous student


def run_server():
    purge_station_dir()  # crash recovery: nothing from an earlier session survives a restart
    threading.Thread(target=idle_watch, daemon=True).start()
    httpd = ThreadingHTTPServer((HOST, PORT), StationRequestHandler)
    print("=" * 70)
    print(f"SRH MakerLab station client on http://{HOST}:{PORT}")
    print(f"Bambu Studio : {find_bambu_studio() or 'NOT DETECTED'}")
    print(f"Configured   : {'DEMO (sample data)' if DEMO else 'yes' if CONFIG else 'NO - copy config.example.json to config.json'}")
    print("=" * 70)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        httpd.server_close()


if __name__ == "__main__":
    if "--demo" in sys.argv:
        use_demo()
    run_server()
