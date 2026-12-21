# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Calls the routes of one session of a served app, and reads what the server traced for them."""

from __future__ import annotations

import hashlib
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import server
from support.server_trace import trace_records
from support.serving import call
from signals_gen import ApiRefusedArea

FILES = ApiRefusedArea.FILES
SESSION = ApiRefusedArea.SESSION
BAD_JSON = "POST body is not JSON: JSON is malformed: invalid character (byte 4)"


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def traced_events(mark: int, sid: str, *names: str) -> list[tuple[str, dict[str, Any]]]:
    out: list[tuple[str, dict[str, Any]]] = []
    for rec in trace_records(mark):
        if rec["name"] in names:
            payload = dict(rec["payload"])
            assert payload.pop("session_id") == sid
            out.append((rec["name"], payload))
    return out


def wait_for(condition: Callable[[], bool], what: str, seconds: float = 10.0) -> None:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.02)
    raise AssertionError(f"never happened: {what}")


@dataclass
class Daemon:
    app: server.App
    base: str
    sid: str
    ws: Path

    def url(self, rest: str) -> str:
        return f"{self.base}/api/session/{self.sid}/{rest}"

    def get(self, rest: str, **kw: object) -> tuple[int, Any]:
        return call("GET", self.url(rest), **kw)

    def put(self, rest: str, body: object, **kw: object) -> tuple[int, Any]:
        return call("PUT", self.url(rest), body, **kw)

    def post(self, rest: str, body: object, **kw: object) -> tuple[int, Any]:
        return call("POST", self.url(rest), body, **kw)


def open_session(base: str, ws: Path, **extra: object) -> str:
    status, body = call(
        "POST", base + "/api/session", {"driver": "deterministic", "workspace": str(ws), **extra}
    )
    assert status == 200, body
    return str(body["session_id"])


def workspace_files(ws: Path) -> dict[str, bytes]:
    return {
        p.relative_to(ws).as_posix(): p.read_bytes()
        for p in sorted(ws.rglob("*"))
        if p.is_file() and ".git" not in p.relative_to(ws).parts
    }
