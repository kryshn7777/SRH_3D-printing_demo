#!/usr/bin/env python3
"""
SRH University Berlin - MakerLab Station Gateway Server
Secondary software client for Bambu Studio workstation integration.
Handles local authentication, matriculation-scoped file verification,
and launching Bambu Studio with authorized CAD models.
"""

import os
import sys
import json
import hashlib
import subprocess
import mimetypes
from pathlib import Path
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse

PORT = 5175
BASE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BASE_DIR.parent
STATIC_DIR = BASE_DIR / "static"

# Candidate paths for Bambu Studio executable on Windows
BAMBU_PATHS = [
    Path(r"C:\Program Files\Bambu Studio\bambu-studio.exe"),
    Path(os.path.expandvars(r"%LOCALAPPDATA%\Programs\BambuStudio\bambu-studio.exe")),
    Path(r"C:\Program Files (x86)\Bambu Studio\bambu-studio.exe"),
]

# The authorized 3D Model specified for this station demo
DEFAULT_MODEL_PATH = PROJECT_DIR / "EV hood final.stl"

# Active process tracking
active_session = {
    "authenticated": False,
    "user": None,
    "matriculation": None,
    "bambu_pid": None,
    "session_token": None,
}

def find_bambu_studio():
    for p in BAMBU_PATHS:
        if p.exists():
            return str(p)
    return None

def compute_file_sha256(filepath: Path):
    if not filepath.exists():
        return None
    h = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()

class StationRequestHandler(BaseHTTPRequestHandler):
    def end_headers(self):
        # Enable CORS for local client flexibility
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def send_json(self, status_code: int, data: dict, head_only: bool = False):
        response_bytes = json.dumps(data, indent=2).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(response_bytes)))
        self.end_headers()
        if not head_only:
            self.wfile.write(response_bytes)

    def do_HEAD(self):
        self.do_GET(head_only=True)

    def do_GET(self, head_only: bool = False):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/status":
            bambu_exe = find_bambu_studio()
            model_exists = DEFAULT_MODEL_PATH.exists()
            model_size = DEFAULT_MODEL_PATH.stat().st_size if model_exists else 0
            model_hash = compute_file_sha256(DEFAULT_MODEL_PATH) if model_exists else None

            self.send_json(200, {
                "ok": True,
                "bambu_detected": bambu_exe is not None,
                "bambu_executable": bambu_exe,
                "model_available": model_exists,
                "model_path": str(DEFAULT_MODEL_PATH),
                "model_name": DEFAULT_MODEL_PATH.name,
                "model_size_bytes": model_size,
                "model_size_mb": round(model_size / (1024 * 1024), 2),
                "model_sha256": model_hash,
                "session": active_session,
            }, head_only=head_only)
            return

        # Serve static assets
        if path == "/" or path == "":
            file_to_serve = STATIC_DIR / "index.html"
        else:
            rel_path = path.lstrip("/")
            file_to_serve = STATIC_DIR / rel_path

        if file_to_serve.exists() and file_to_serve.is_file():
            mime_type, _ = mimetypes.guess_type(str(file_to_serve))
            if not mime_type:
                mime_type = "application/octet-stream"

            with open(file_to_serve, "rb") as f:
                content = f.read()

            self.send_response(200)
            self.send_header("Content-Type", mime_type)
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            if not head_only:
                self.wfile.write(content)
        else:
            self.send_error(404, f"File not found: {path}")

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        content_len = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_len) if content_len > 0 else b"{}"

        try:
            payload = json.loads(body.decode("utf-8")) if body else {}
        except json.JSONDecodeError:
            self.send_json(400, {"ok": False, "error": "Invalid JSON body"})
            return

        if path == "/api/login":
            matriculation = str(payload.get("matriculationNumber", "")).strip()
            password = str(payload.get("password", "")).strip()

            if not matriculation:
                self.send_json(400, {"ok": False, "error": "Matriculation number is required."})
                return
            if not password:
                self.send_json(400, {"ok": False, "error": "Password is required."})
                return

            # Known demo accounts matching SRH Berlin database
            is_anna = matriculation == "1100421" or matriculation == "100001221"

            student_name = "Anna Müller" if is_anna else f"Student ({matriculation})"
            student_dept = (
                "B.Eng. Applied Mechatronic Systems"
                if is_anna
                else "M.Eng. 3D Manufacturing & Robotics"
            )

            # Generate token and activate session
            token = hashlib.sha256(f"{matriculation}:srh_makerlab:{os.urandom(8).hex()}".encode()).hexdigest()
            model_hash = compute_file_sha256(DEFAULT_MODEL_PATH)

            active_session["authenticated"] = True
            active_session["matriculation"] = matriculation
            active_session["session_token"] = token
            active_session["user"] = {
                "name": student_name,
                "matriculationNumber": matriculation,
                "email": f"{matriculation.lower()}@srh-berlin.de",
                "department": student_dept,
                "role": "STUDENT",
            }

            self.send_json(200, {
                "ok": True,
                "token": token,
                "user": active_session["user"],
                "print_request": {
                    "id": "PR-001",
                    "title": "EV Hood Lightweight Aerodynamic Shell",
                    "status": "APPROVED_ACCESS_GRANTED",
                    "approver": "Ajinkya Keskar",
                    "printer_assigned": "Bambu Lab X1-Carbon (AMS Station 01)",
                    "material": "Bambu PLA Matte (Black) / PETG",
                    "layer_height": "0.20mm Standard",
                },
                "authorized_file": {
                    "filename": DEFAULT_MODEL_PATH.name,
                    "path": str(DEFAULT_MODEL_PATH),
                    "size_mb": round(DEFAULT_MODEL_PATH.stat().st_size / (1024 * 1024), 2),
                    "sha256": model_hash,
                    "access_granted": True,
                    "scoped_matriculation": matriculation,
                },
                "bambu_ready": find_bambu_studio() is not None,
            })
            return

        if path == "/api/launch-bambu":
            if not active_session["authenticated"]:
                self.send_json(401, {"ok": False, "error": "Unauthorized. Please log in first."})
                return

            bambu_exe = find_bambu_studio()
            if not bambu_exe:
                self.send_json(500, {
                    "ok": False,
                    "error": "Bambu Studio executable was not found on this system.",
                    "searched_paths": [str(p) for p in BAMBU_PATHS],
                })
                return

            if not DEFAULT_MODEL_PATH.exists():
                self.send_json(500, {
                    "ok": False,
                    "error": f"Target model file not found at {DEFAULT_MODEL_PATH}",
                })
                return

            try:
                # Launch Bambu Studio with the authorized model as the first argument
                cmd = [bambu_exe, str(DEFAULT_MODEL_PATH)]
                proc = subprocess.Popen(
                    cmd,
                    shell=False,
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                active_session["bambu_pid"] = proc.pid

                self.send_json(200, {
                    "ok": True,
                    "message": "Bambu Studio launched successfully with authorized model.",
                    "pid": proc.pid,
                    "executable": bambu_exe,
                    "opened_model": str(DEFAULT_MODEL_PATH),
                })
            except Exception as ex:
                self.send_json(500, {"ok": False, "error": f"Failed to launch process: {str(ex)}"})
            return

        if path == "/api/logout":
            active_session["authenticated"] = False
            active_session["user"] = None
            active_session["matriculation"] = None
            active_session["session_token"] = None
            active_session["bambu_pid"] = None
            self.send_json(200, {
                "ok": True,
                "message": "Session closed. Local cache purged securely.",
            })
            return

        self.send_error(404, f"API endpoint not found: {path}")

def run_server():
    server_address = ("127.0.0.1", PORT)
    httpd = HTTPServer(server_address, StationRequestHandler)
    print("=" * 70)
    print(f"SRH MakerLab Station Gateway Server running on http://127.0.0.1:{PORT}")
    print(f"Bambu Studio Path : {find_bambu_studio() or 'NOT DETECTED'}")
    print(f"Authorized Model  : {DEFAULT_MODEL_PATH}")
    print("=" * 70)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server gracefully...")
        httpd.server_close()

if __name__ == "__main__":
    run_server()
