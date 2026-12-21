# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""One in-process console server per test (UI sprint 107).

32 test files carried the same four lines to serve `server.Handler` on an ephemeral port, and every
copy stopped the serve loop without closing the listening socket (`socketserver` documents both:
`shutdown()` stops `serve_forever`, `server_close()` releases the socket). This is the one copy.
"""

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
from substrate import read_record
import time
from substrate import PRODUCER_STARTED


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


def wait_model_started(record_root: Path, after_seq: int = -1, timeout: float = 10.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            for env in read_record(record_root):
                producer = (env.get("payload") or {}).get("producer") or {}
                if (
                    env.get("kind") == PRODUCER_STARTED
                    and int(env.get("seq", -1)) > after_seq
                    and isinstance(producer, dict)
                    and producer.get("kind") == "model"
                ):
                    return
        except Exception:  # noqa: BLE001 — record not created yet or mid-write; poll again
            pass
        time.sleep(0.02)
    raise AssertionError(f"the model call never started in {record_root}")
