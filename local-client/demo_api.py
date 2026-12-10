"""Sample data for `server.py --demo`: the same calls as supabase_api, no network, any login works."""

CONFIG = {"supabase_url": "", "supabase_anon_key": "",
          "station_printer_ids": ["PR-01", "PR-02", "PR-03", "PR-04", "PR-05"]}

_GRANT = [{"expires_at": "2099-01-01T00:00:00+00:00", "revoked_at": None}]
_ROWS = [
    {"id": rid, "project_title": title, "file_name": "demo_cube_20mm.stl", "file_type": "STL",
     "material": material, "printer_id": pid, "printer_name": printer, "storage_path": "demo",
     "access_grants": _GRANT}
    for rid, title, material, pid, printer in (
        ("DEMO-1", "Demo: rover bracket", "PETG", "PR-01", "Bambu P1P - 528"),
        ("DEMO-2", "Demo: sensor housing", "ASA", "PR-05", "Bambu X1C"),
        ("DEMO-3", "Demo: duct adapter", "ABS", "PR-06", "Voron 2.4"),  # not at this station
    )
]


def _cube_stl(size: int = 20) -> bytes:
    corners = [(x, y, z) for x in (0, size) for y in (0, size) for z in (0, size)]
    faces = ("026", "064", "157", "173", "045", "051", "237", "276", "013", "032", "467", "475")
    out = ["solid cube"]
    for face in faces:
        out.append("facet normal 0 0 0\nouter loop")
        out += ["vertex %d %d %d" % corners[int(i)] for i in face]
        out.append("endloop\nendfacet")
    out.append("endsolid cube\n")
    return "\n".join(out).encode("ascii")


def login(cfg: dict, identifier: str, password: str) -> dict:
    return {"access_token": f"demo:{identifier}", "refresh_token": ""}


def profile(cfg: dict, token: str) -> dict:
    return {"name": "Demo Student", "matriculation_number": token.removeprefix("demo:")}


def approved_requests(cfg: dict, token: str) -> list[dict]:
    return _ROWS


def download_model(cfg: dict, token: str, storage_path: str) -> bytes:
    return _cube_stl()


def logout(cfg: dict, token: str) -> None:
    pass
