# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Serves one app on a free port for a test, and calls its routes."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import server  # noqa: E402
from urllib.error import HTTPError
from urllib.request import Request
from urllib.request import urlopen
import os
from substrate import PRODUCER_STARTED, SubstrateError, read_record
import time

BODY_LIMIT_BYTES = 4 * 1024 * 1024


@contextmanager
def serving(app: server.App) -> Iterator[str]:
    srv = server.AppHTTPServer(("127.0.0.1", 0), app)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{srv.server_address[1]}"
    finally:
        srv.shutdown()
        srv.server_close()


def call_raw(
    method: str,
    url: str,
    body: object = None,
    *,
    headers: dict[str, str] | None = None,
    timeout: float = 30,
) -> tuple[int, bytes]:
    hdrs = dict(headers or {})
    data: bytes | None = None
    if body is not None:
        data = json.dumps(body).encode()
        hdrs["Content-Type"] = "application/json"
    elif method in ("POST", "PATCH", "PUT"):
        data = b""
    try:
        with urlopen(Request(url, data=data, method=method, headers=hdrs), timeout=timeout) as r:
            return r.status, r.read()
    except HTTPError as exc:
        with exc:
            return exc.code, exc.read()


def call(
    method: str,
    url: str,
    body: object = None,
    *,
    headers: dict[str, str] | None = None,
    timeout: float = 30,
) -> tuple[int, Any]:
    status, raw = call_raw(method, url, body, headers=headers, timeout=timeout)
    if not raw:
        return status, {}
    try:
        return status, json.loads(raw)
    except json.JSONDecodeError:
        return status, {"raw": raw.decode(errors="replace")}


def post(url: str, body: object = None, timeout: float = 30) -> tuple[int, Any]:
    return call("POST", url, body, timeout=timeout)


def post_accepted(url: str, body: object = None) -> tuple[int, Any]:
    status, answer = post(url, body)
    assert status < 400, (status, answer)
    return status, answer


def create_session(base: str, workspace: Path, name: str | None = None) -> str:
    _status, made = post(
        base + "/api/session",
        {"driver": "deterministic", "name": name, "workspace": str(workspace)},
    )
    return str(made["session_id"])


def scratch_ws(name: str) -> str:
    return os.path.join(os.environ["HOME"], "workspaces", name)


def record_tail_seq(record_root: Path) -> int:
    if not record_root.exists():
        return -1
    return max((int(e["seq"]) for e in read_record(record_root)), default=-1)


def _has_started_the_model(record_root: Path, after_seq: int) -> bool:
    try:
        events = list(read_record(record_root))
    except (OSError, SubstrateError):
        return False
    return any(
        event["kind"] == PRODUCER_STARTED
        and event["seq"] > after_seq
        and event["payload"]["producer"]["kind"] == "model"
        for event in events
    )


def wait_model_started(record_root: Path, after_seq: int = -1, timeout: float = 10.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if _has_started_the_model(record_root, after_seq):
            return
        time.sleep(0.02)
    raise AssertionError(f"the model call never started in {record_root}")
