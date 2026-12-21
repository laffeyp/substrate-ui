# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""One HTTP request and its answer: the Host and Origin checks, the body cap, JSON, error,
torn-record, fault and stream answers, and static files."""

from __future__ import annotations

import re
import socket
import socketserver
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast
from urllib.parse import unquote, urlparse

import msgspec
from signals_gen import Signal
from substrate import describe_error

from backend import waits
from backend.exceptions import BadContentLengthError, BodyTooLargeError
from backend.paths import WEB
from backend.trace import TRACE, api_area, call_site, fault_where
from topologies.session.session_management.session_catalog.manifest import SessionStatus

if TYPE_CHECKING:
    from backend.app_state import App


_MAX_BODY_BYTES = 4 * 1024 * 1024
RECORD_TORN = "record_torn"
_UNCAPPED_ROUTES = {
    "PUT": re.compile(r"/api/session/[^/]+/file"),
    "POST": re.compile(r"/api/session/[^/]+/file/written"),
}


def _is_uncapped(method: str, route: str) -> bool:
    pattern = _UNCAPPED_ROUTES.get(method)
    return pattern is not None and pattern.fullmatch(route) is not None


_CT = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
}
_PAGE_ADDRESSES = ("", "/", "/reveal.html")


class Exchange(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    _answered = False
    body_read = False

    @property
    def app(self) -> App:
        return self.server.app  # type: ignore[attr-defined, no-any-return]

    def log_message(self, *args: object) -> None:
        pass

    def handle_one_request(self) -> None:
        self._answered = False
        self.body_read = False
        super().handle_one_request()
        if not self._answered:
            self.close_connection = True

    def send_response(self, code: int, message: str | None = None) -> None:
        self._answered = True
        super().send_response(code, message)

    def _body_unread(self) -> bool:
        if self.headers.get("Transfer-Encoding"):
            return True
        try:
            declared = self.declared_length()
        except BadContentLengthError:
            return True
        return declared > 0 and not self.body_read

    def declared_length(self) -> int:
        raw = self.headers.get("Content-Length", "0") or "0"
        try:
            return int(raw)
        except ValueError as error:
            raise BadContentLengthError(f"Content-Length is not an integer: {raw!r}") from error

    def begin_stream(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.end_headers()

    def send_frame(self, *lines: bytes) -> None:
        self.wfile.write(b"\n".join(lines) + b"\n\n")
        self.wfile.flush()

    def send(self, code: int, body: bytes, ctype: str) -> None:
        path = urlparse(self.path).path
        if code >= 400 and path.startswith("/api/"):
            TRACE.emit(
                Signal.API_REFUSED,
                {
                    "area": api_area(unquote(path)),
                    "status": code,
                    "cause": call_site(("send", "json", "error", "fault")),
                },
            )
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        if self._body_unread():
            self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def json(self, obj: object, code: int = 200) -> None:
        self.send(code, msgspec.json.encode(obj), "application/json")

    def error(self, code: int, message: str) -> None:
        self.json({"error": message}, code)

    def record_torn(self, detail: str) -> None:
        self.json(
            {
                "ok": False,
                "status": SessionStatus.INTERRUPTED,
                "error": RECORD_TORN,
                "failure_class": RECORD_TORN,
                "detail": detail,
            },
            410,
        )

    def fault(self, exc: BaseException) -> None:
        TRACE.emit(
            Signal.SERVER_FAULTED,
            {
                "area": api_area(unquote(urlparse(self.path).path)),
                "error_type": type(exc).__name__,
                "where": fault_where(exc),
            },
        )
        self.error(500, describe_error(exc))

    def _host_ok(self) -> bool:
        if isinstance(self.server, socketserver.UnixStreamServer):
            return True
        port = cast(tuple[Any, ...], self.server.server_address)[1]
        allowed = {f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}"}
        return self.headers.get("Host", "") in allowed

    def _origin_ok(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        return self._host_ok() and urlparse(origin).netloc == self.headers.get("Host", "")

    def _refuse_foreign_host(self) -> bool:
        if not self._host_ok():
            self.error(403, "unexpected Host header")
            return True
        if not self._origin_ok():
            self.error(403, "cross-origin request refused")
            return True
        route = unquote(urlparse(self.path).path)
        try:
            declared = self.declared_length()
        except BadContentLengthError as exc:
            self.close_connection = True
            self.error(400, str(exc))
            return True
        if declared > _MAX_BODY_BYTES and not _is_uncapped(self.command, route):
            self.close_connection = True
            self.error(413, f"request body over {_MAX_BODY_BYTES} bytes")
            return True
        return False

    def read_json_body(self, *, capped: bool = True) -> dict[str, Any]:
        length = self.declared_length()
        if length <= 0:
            return {}
        if capped and length > _MAX_BODY_BYTES:
            raise BodyTooLargeError(length)
        raw = self.rfile.read(length)
        self.body_read = True
        try:
            data = msgspec.json.decode(raw)
        except msgspec.DecodeError as exc:
            raise ValueError(f"POST body is not JSON: {exc}") from exc
        return data if isinstance(data, dict) else {}

    def client_hung_up(self) -> bool:
        try:
            return waits.readable_within(self.connection, 0) and not self.connection.recv(
                1, socket.MSG_PEEK
            )
        except OSError:
            return True

    def _static(self, path: str) -> None:
        if path in _PAGE_ADDRESSES:
            self._static_root(WEB, "/index.html")
            return
        self._static_root(WEB, path)

    def _static_root(self, root: Path, path: str) -> None:
        rel = "index.html" if path in ("", "/") else path.lstrip("/")
        target = (root / rel).resolve()
        try:
            target.relative_to(root.resolve())
        except ValueError:
            self.error(404, f"not found: {path}")
            return
        if not target.is_file():
            self.error(404, f"not found: {path}")
            return
        self.send(200, target.read_bytes(), _CT.get(target.suffix, "application/octet-stream"))
