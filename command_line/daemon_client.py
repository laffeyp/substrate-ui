# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The command line's HTTP client of the daemon: `daemon.sock` first, then TCP `127.0.0.1:8765`
(`SUBSTRATE_DAEMON_HOST` and `SUBSTRATE_DAEMON_PORT` override the TCP pair)."""

from __future__ import annotations

import contextlib
import http.client
import json
import os
import socket
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from urllib.parse import quote

from command_line.exceptions import DaemonError, DaemonNotRunningError
from substrate import substrate_home


class _UnixHTTPConnection(http.client.HTTPConnection):
    def __init__(self, socket_path: str, timeout: float | None = None) -> None:
        super().__init__("localhost", timeout=timeout)
        self._socket_path = socket_path

    def connect(self) -> None:
        unix_socket = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        if self.timeout is not None:
            unix_socket.settimeout(self.timeout)
        unix_socket.connect(self._socket_path)
        self.sock = unix_socket


def _socket_path() -> Path:
    return Path(os.environ.get("SUBSTRATE_DAEMON_SOCK", str(substrate_home() / "daemon.sock")))


def tcp_host_port() -> tuple[str, int]:
    return (
        os.environ.get("SUBSTRATE_DAEMON_HOST", "127.0.0.1"),
        int(os.environ.get("SUBSTRATE_DAEMON_PORT", "8765")),
    )


def _connections(timeout: float | None) -> Iterator[http.client.HTTPConnection]:
    socket_path = _socket_path()
    if socket_path.exists():
        yield _UnixHTTPConnection(str(socket_path), timeout=timeout)
    host, port = tcp_host_port()
    yield http.client.HTTPConnection(host, port, timeout=timeout)


def connect(timeout: float | None = 5.0) -> http.client.HTTPConnection:
    for connection in _connections(timeout):
        with contextlib.suppress(OSError):
            connection.connect()
            return connection
    host, port = tcp_host_port()
    raise DaemonNotRunningError(
        f"neither UDS ({_socket_path()}) nor TCP ({host}:{port}) accepted a connection"
    )


def is_running(timeout: float = 1.0) -> bool:
    try:
        connect(timeout=timeout).close()
    except DaemonNotRunningError:
        return False
    return True


def _decoded(raw: bytes) -> dict[str, Any]:
    try:
        return json.loads(raw) if raw else {}
    except json.JSONDecodeError:
        return {"raw": raw.decode(errors="replace")}


def _call(
    method: str,
    path: str,
    body: dict[str, Any] | None = None,
    *,
    accepted: tuple[int, ...] = (200,),
    timeout: float | None = 30.0,
) -> tuple[int, dict[str, Any]]:
    data = json.dumps(body).encode() if body is not None else b""
    headers = {"Content-Type": "application/json"} if body is not None else {}
    with contextlib.closing(connect(timeout=timeout)) as connection:
        connection.request(method, path, body=data, headers=headers)
        response = connection.getresponse()
        answer = _decoded(response.read())
    if response.status not in accepted:
        raise DaemonError(response.status, answer)
    return response.status, answer


def create_session(
    driver: str,
    *,
    name: str | None = None,
    workspace: str | None = None,
    workspace_shape: str | None = None,
    seed_text: str | None = None,
    bundle: str | None = None,
) -> dict[str, Any]:
    chosen = {
        "name": name,
        "workspace": workspace,
        "workspace_shape": workspace_shape,
        "seed_text": seed_text,
        "bundle": bundle,
    }
    body = {"driver": driver} | {key: value for key, value in chosen.items() if value is not None}
    _, session = _call("POST", "/api/session", body)
    return session


def turn(
    session_id: str,
    text: str,
    *,
    context: dict[str, Any] | None = None,
    timeout: float | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {"text": text}
    if context is not None:
        body["context"] = context
    _, outcome = _call("POST", f"/api/session/{session_id}/turn", body, timeout=timeout)
    return outcome


def interrupt(session_id: str, *, max_wait_ms: int = 3000) -> dict[str, Any]:
    _, outcome = _call("POST", f"/api/session/{session_id}/interrupt?max_wait_ms={max_wait_ms}")
    return outcome


def end_session(session_id: str, *, source: str = "user_end") -> dict[str, Any]:
    path = f"/api/session/{session_id}/end"
    _, outcome = _call("POST", path, {"source": source}, accepted=(200, 410))
    return outcome


def patch_session(session_id: str, **fields: str | list[str]) -> dict[str, Any]:
    _, session = _call("PATCH", f"/api/session/{session_id}", dict(fields), accepted=(200, 409))
    return session


def delete_session(session_id: str) -> None:
    _call("DELETE", f"/api/session/{session_id}", accepted=(204, 404))


def list_sessions() -> dict[str, Any]:
    _, buckets = _call("GET", "/api/session")
    return buckets


def by_name(name: str) -> dict[str, Any] | None:
    status, session = _call("GET", f"/api/session/by-name/{quote(name)}", accepted=(200, 404))
    return session if status == 200 else None


__all__ = [
    "by_name",
    "connect",
    "create_session",
    "delete_session",
    "end_session",
    "interrupt",
    "is_running",
    "list_sessions",
    "patch_session",
    "tcp_host_port",
    "turn",
]
