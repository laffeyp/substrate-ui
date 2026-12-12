# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What each file route and the watch answer today (sprint 652; connection refactor stage 1).

Stage 5 moves these routes to the service host and proves their answers unchanged. This file is that
proof's other half: it states each answer as `server.py` gives it now, errors included, so a moved
route that answers differently fails here. Nothing is asserted that the code does not do today;
where today's answer looks odd, the test says what it is and pins it all the same.

The routes: GET `/files`, `/file`, `/files/list`, `/files/find`, `/lines`, `/bytes`, `/diff`,
`/search`; PUT `/file`; POST `/search` and `/search/replace`; and the watch, GET `/files/watch`, a
Server-Sent Events stream. Each is read over HTTP from a real `AppHTTPServer` against a workspace
`tests/fixtures/ workspace_builder.py` writes: text, a file that is not UTF-8, a file with a NUL
byte, a nested folder, files an ignore file hides, a link out of the workspace, and a git repository
with one change.

Beside each answer the test pins the server's trace for the route (FILES_LISTED, FILE_READ, ... and
API_REFUSED with its area and status), because the service host takes those over with the route. An
API_REFUSED `cause` is `function:line` of the refusing handler; it is left out, since the line moves
with any edit of `server.py` and the function is the one stage 5 deletes.
"""

from __future__ import annotations

import hashlib
import json
import os
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import server
from _serving import call
from signals_gen import ApiRefusedArea, Signal

TRACE = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"
FILES = ApiRefusedArea.FILES
SESSION = ApiRefusedArea.SESSION
BAD_JSON = "POST body is not JSON: JSON is malformed: invalid character (byte 4)"


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


# ---------------------------------------------------------------- the trace


def trace_mark() -> int:
    return len(TRACE.read_text().splitlines()) if TRACE.exists() else 0


def trace_records(mark: int) -> list[dict[str, Any]]:
    return [json.loads(x) for x in TRACE.read_text().splitlines()[mark:]]


def traced_events(mark: int, sid: str, *names: str) -> list[tuple[str, dict[str, Any]]]:
    """The named trace tags since `mark`, each with its payload less `session_id`, which must be
    `sid`."""
    out: list[tuple[str, dict[str, Any]]] = []
    for rec in trace_records(mark):
        if rec["name"] in names:
            payload = dict(rec["payload"])
            assert payload.pop("session_id") == sid
            out.append((rec["name"], payload))
    return out


def traced_refusals(mark: int) -> list[tuple[str, int]]:
    """Each API_REFUSED since `mark` as (area, status). The `cause` (handler and line) is not
    pinned."""
    return [
        (r["payload"]["area"], r["payload"]["status"])
        for r in trace_records(mark)
        if r["name"] == Signal.API_REFUSED
    ]


def wait_for(condition: Callable[[], bool], what: str, seconds: float = 10.0) -> None:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.02)
    raise AssertionError(f"never happened: {what}")


# ------------------------------------------------------------- the daemon


@dataclass
class Daemon:
    """One served console, one session on the fixture repository workspace."""

    app: server.App
    base: str
    sid: str
    ws: Path

    def url(self, rest: str) -> str:
        return f"{self.base}/api/session/{self.sid}/{rest}"

    def get(self, rest: str, **kw: Any) -> tuple[int, Any]:
        return call("GET", self.url(rest), **kw)

    def put(self, rest: str, body: object, **kw: Any) -> tuple[int, Any]:
        return call("PUT", self.url(rest), body, **kw)

    def post(self, rest: str, body: object, **kw: Any) -> tuple[int, Any]:
        return call("POST", self.url(rest), body, **kw)


def open_session(base: str, ws: Path, **extra: object) -> str:
    status, body = call(
        "POST", base + "/api/session", {"driver": "deterministic", "workspace": str(ws), **extra}
    )
    assert status == 200, body
    return str(body["session_id"])


def workspace_files(ws: Path) -> dict[str, bytes]:
    """Every file under `ws` outside `.git`, by path, as bytes: what a refused request must leave as
    it was."""
    return {
        p.relative_to(ws).as_posix(): p.read_bytes()
        for p in sorted(ws.rglob("*"))
        if p.is_file() and ".git" not in p.relative_to(ws).parts
    }
