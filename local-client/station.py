"""Station rules for the lab PC client: request guard, approved-request list, safe names, idle logout."""
import json
import os
import re
import shutil
import tempfile
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote

HOST = "127.0.0.1"
PORT = 5175
IDLE_LIMIT_S = 900  # 15 minutes
STATION_DIR = Path(os.environ.get("LOCALAPPDATA", tempfile.gettempdir())) / "SRH-3DP" / "session"

_SELF = f"{HOST}:{PORT}"
_MODEL_TYPES = {"stl", "3mf", "obj"}
_VIEW_KEYS = ("id", "project_title", "file_name", "file_type", "material", "printer_id", "printer_name", "storage_path")


def load_config(path: Path) -> dict | None:
    try:
        cfg = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    ok = (
        isinstance(cfg, dict)
        and isinstance(cfg.get("supabase_url"), str) and cfg["supabase_url"]
        and isinstance(cfg.get("supabase_anon_key"), str) and cfg["supabase_anon_key"]
        and isinstance(cfg.get("station_printer_ids"), list)
    )
    return cfg if ok else None


def request_allowed(method: str, host: str | None, origin: str | None, content_type: str | None) -> bool:
    """Only this station's own window may talk to the server (blocks DNS rebinding and cross-site posts)."""
    if host != _SELF:
        return False
    if origin is not None and origin != f"http://{_SELF}":
        return False
    if method == "POST" and not (content_type or "").startswith("application/json"):
        return False
    return True


def _grant_active(grant: dict, now: datetime) -> bool:
    return grant.get("revoked_at") is None and datetime.fromisoformat(grant["expires_at"]) > now


def station_view(rows: list[dict], station_ids: set[str], now: datetime) -> list[dict]:
    """Approved requests with a live access grant; flags whether the printer is at this station."""
    view = [
        {**{k: r.get(k) for k in _VIEW_KEYS}, "at_station": r.get("printer_id") in station_ids}
        for r in rows
        if any(_grant_active(g, now) for g in r.get("access_grants") or [])
    ]
    return sorted(view, key=lambda r: (not r["at_station"], r["id"]))


def safe_local_name(request_id: str, file_type: str) -> str:
    ext = (file_type or "").lower()
    if not re.fullmatch(r"[A-Za-z0-9-]{1,40}", request_id or "") or ext not in _MODEL_TYPES:
        raise ValueError("Unsafe request id or file type.")
    return f"{request_id}.{ext}"


def idle_expired(last_activity: float, now: float, bambu_running: bool) -> bool:
    return not bambu_running and now - last_activity > IDLE_LIMIT_S


def purge_station_dir(d: Path = STATION_DIR) -> None:
    shutil.rmtree(d, ignore_errors=True)


def static_path(root: Path, url_path: str) -> Path | None:
    """The file under root that url_path names, or None if it escapes root or does not exist."""
    rel = unquote(url_path).lstrip("/") or "index.html"
    base = root.resolve()
    target = (base / rel).resolve()
    if not target.is_relative_to(base) or not target.is_file():
        return None
    return target
