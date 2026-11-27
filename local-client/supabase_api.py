"""Thin Supabase calls for the lab PC client (standard library only). Every call uses the student's own token."""
import base64
import json
import urllib.error
import urllib.parse
import urllib.request

TIMEOUT_S = 30
_NO_NETWORK = "Cannot reach the server. Check the network."
_REQUEST_FIELDS = "id,project_title,file_name,file_type,material,printer_id,printer_name,storage_path,access_grants(expires_at,revoked_at)"


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status  # 0 = no connection
        self.message = message


def _call(cfg: dict, method: str, path: str, token: str | None = None, body: dict | None = None) -> bytes:
    anon = cfg["supabase_anon_key"]
    headers = {"apikey": anon, "Authorization": f"Bearer {token or anon}"}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(cfg["supabase_url"].rstrip("/") + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as res:
            return res.read()
    except urllib.error.HTTPError as e:
        try:
            info = json.loads(e.read() or b"{}")
        except ValueError:
            info = {}
        msg = info.get("error") or info.get("message") or info.get("msg") if isinstance(info, dict) else None
        raise ApiError(e.code, msg if isinstance(msg, str) and msg else "Request failed.") from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise ApiError(0, _NO_NETWORK) from None


def login(cfg: dict, identifier: str, password: str) -> dict:
    out = json.loads(_call(cfg, "POST", "/functions/v1/login", body={"identifier": identifier, "password": password}))
    return {"access_token": out["access_token"], "refresh_token": out["refresh_token"]}


def _user_id(token: str) -> str:
    payload = token.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["sub"]


def profile(cfg: dict, token: str) -> dict:
    uid = urllib.parse.quote(_user_id(token))
    rows = json.loads(_call(cfg, "GET", f"/rest/v1/profiles?select=name,matriculation_number&id=eq.{uid}", token))
    if not rows:
        raise ApiError(403, "Your account is not activated yet.")
    return {"name": rows[0]["name"], "matriculation_number": rows[0]["matriculation_number"]}


def approved_requests(cfg: dict, token: str) -> list[dict]:
    q = f"/rest/v1/print_requests?select={_REQUEST_FIELDS}&status=eq.APPROVED_ACCESS_GRANTED"
    return json.loads(_call(cfg, "GET", q, token))


def download_model(cfg: dict, token: str, storage_path: str) -> bytes:
    q = "/functions/v1/files?" + urllib.parse.urlencode({"kind": "models", "path": storage_path})
    return _call(cfg, "GET", q, token)


def logout(cfg: dict, token: str) -> None:
    try:
        # scope=local: end only this session, not the student's website logins on other devices
        _call(cfg, "POST", "/auth/v1/logout?scope=local", token, body={})
    except ApiError:
        pass
