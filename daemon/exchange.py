# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""One HTTP request and its answer: the Host and Origin checks, the body cap, JSON, error, fault and
stream answers, and static files."""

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
from substrate_boundary import api

from daemon import waits
from daemon.paths import WEB
from daemon.trace import TRACE, api_area, call_site, fault_where

if TYPE_CHECKING:
    from daemon.app_state import App


# Request bodies are JSON control messages; the largest legitimate one is a pasted turn. 4 MiB is
# above any of those and far below what would exhaust memory.
_MAX_BODY_BYTES = 4 * 1024 * 1024


class BodyTooLarge(ValueError):
    """A request body over _MAX_BODY_BYTES; answered 413."""


class BadContentLength(ValueError):
    """A Content-Length header that is not an integer; answered 400."""


_CT = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
}


class Exchange(BaseHTTPRequestHandler):
    """The plumbing of one HTTP exchange; `Handler` adds the routes."""

    # HTTP/1.1 keeps a connection open for the client's next request (the window host's
    # `http.Agent` reuses it), so every answer needs a Content-Length or `Connection: close`.
    # Non-stream answers go through `send` (a Content-Length) or send `Content-Length: 0`;
    # streams send `Connection: close` (`begin_stream`) and hold their connection to the end.
    protocol_version = "HTTP/1.1"
    # Reset per request in `handle_one_request`: a response was started; the body was read.
    _answered = False
    body_read = False

    @property
    def app(self) -> App:
        """The App of the server this request arrived on (`AppHTTPServer`, `UnixHTTPServer`)."""
        return self.server.app  # type: ignore[attr-defined, no-any-return]

    def log_message(self, *args: object) -> None:
        pass

    def handle_one_request(self) -> None:
        """Serve one request on a connection that may carry many. A handler that returned without
        starting a response closes the connection, so the client does not wait on it."""
        self._answered = False
        self.body_read = False
        super().handle_one_request()
        if not self._answered:
            self.close_connection = True

    def send_response(self, code: int, message: str | None = None) -> None:
        self._answered = True
        super().send_response(code, message)

    def _body_unread(self) -> bool:
        """True when the request declares a body its handler did not read (a refusal sent before
        the route read it, or a chunked body, which no route reads). Those bytes would pass for the
        start of the next request, so the answer closes the connection."""
        if self.headers.get("Transfer-Encoding"):
            return True
        try:
            declared = self.declared_length()
        except BadContentLength:
            return True
        return declared > 0 and not self.body_read

    def declared_length(self) -> int:
        """The request's Content-Length (0 when absent or empty); raise BadContentLength when the
        header is not an integer."""
        raw = self.headers.get("Content-Length", "0") or "0"
        try:
            return int(raw)
        except ValueError:
            raise BadContentLength(f"Content-Length is not an integer: {raw!r}") from None

    def begin_stream(self) -> None:
        """Send the head of a Server-Sent Events answer. `Connection: close` makes the daemon close
        the connection after the stream, so it never serves a second request."""
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.end_headers()

    def send(self, code: int, body: bytes, ctype: str) -> None:
        # Every /api/ refusal, from error or a direct json(..., 4xx/5xx), emits API_REFUSED with
        # the refusing handler line as its cause. The response text stays out of the trace (E1).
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
        # Never cache: edits to web/dist and file listings must show on the next request.
        # Revalidation on each fetch costs little on 127.0.0.1.
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        if self._body_unread():
            self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def json(self, obj: object, code: int = 200) -> None:
        self.send(code, msgspec.json.encode(obj), "application/json")

    def error(self, code: int, message: str) -> None:
        self.json({"error": message}, code)

    def fault(self, exc: BaseException) -> None:
        """Emit SERVER_FAULTED with the exception's type and the deepest function in server.py or
        under daemon/ it passed through, then answer 500."""
        TRACE.emit(
            Signal.SERVER_FAULTED,
            {
                "area": api_area(unquote(urlparse(self.path).path)),
                "error_type": type(exc).__name__,
                "where": fault_where(exc),
            },
        )
        self.error(500, api.describe_error(exc))

    def _host_ok(self) -> bool:
        """DNS-rebinding defence (Jackson et al., *Protecting Browsers from DNS Rebinding Attacks*:
        "reject incoming HTTP requests with unexpected Host headers"). Over TCP the Host must be
        the loopback address and port this server is bound to; a rebound page arrives under its
        own hostname. The Unix socket has no Host to forge; file permissions guard it."""
        if isinstance(self.server, socketserver.UnixStreamServer):
            return True
        port = cast(tuple[Any, ...], self.server.server_address)[1]
        allowed = {f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}"}
        return self.headers.get("Host", "") in allowed

    def _origin_ok(self) -> bool:
        # CSRF defence: a browser request carries an Origin, which must name this server. A
        # cross-site form carries a foreign Origin and is refused. Non-browser clients (curl, the
        # CLI, the test runner) send none.
        origin = self.headers.get("Origin")
        if not origin:
            return True
        return self._host_ok() and urlparse(origin).netloc == self.headers.get("Host", "")

    def _refuse_foreign_host(self) -> bool:
        """Send the refusal and return True when the request must not be served: a Host that is
        not this server's (403), a foreign Origin on any method (403; a GET with an Origin is a
        cross-origin read, e.g. a page subscribing to the login-pty stream), or a body over
        _MAX_BODY_BYTES (413, before any of it is read), or a Content-Length that is not an integer
        (400)."""
        if not self._host_ok():
            self.error(403, "unexpected Host header")
            return True
        if not self._origin_ok():
            self.error(403, "cross-origin request refused")
            return True
        # A file save carries the file, of any size, and its route reads it uncapped. So does the
        # route that records the service host's save, whose body holds the file's old and new text.
        route = unquote(urlparse(self.path).path)
        saving = (self.command == "PUT" and re.fullmatch(r"/api/session/[^/]+/file", route)) or (
            self.command == "POST" and re.fullmatch(r"/api/session/[^/]+/file/written", route)
        )
        try:
            declared = self.declared_length()
        except BadContentLength as exc:
            self.close_connection = True
            self.error(400, str(exc))
            return True
        if not saving and declared > _MAX_BODY_BYTES:
            self.close_connection = True
            self.error(413, f"request body over {_MAX_BODY_BYTES} bytes")
            return True
        return False

    def read_json_body(self, capped: bool = True) -> dict[str, Any]:
        """Read the request's JSON body as a dict ({} when empty or not an object); raise ValueError
        when it is not JSON. A body over _MAX_BODY_BYTES raises BodyTooLarge (sent as 413) before
        any of it is read; `capped=False` lifts the cap, for a save (the body is the file)."""
        length = self.declared_length()
        if length <= 0:
            return {}
        if capped and length > _MAX_BODY_BYTES:
            raise BodyTooLarge(length)
        raw = self.rfile.read(length)
        self.body_read = True
        try:
            data = msgspec.json.decode(raw)
        except msgspec.DecodeError as exc:
            raise ValueError(f"POST body is not JSON: {exc}") from exc
        return data if isinstance(data, dict) else {}

    def client_hung_up(self) -> bool:
        """Whether this request's client closed its end: a hung-up socket is readable with nothing
        to read, and a reset one raises."""
        try:
            return waits.readable_within(self.connection, 0) and not self.connection.recv(
                1, socket.MSG_PEEK
            )
        except OSError:
            return True

    def _static(self, path: str) -> None:
        # `/` serves the reveal shell; every other path goes to `_static_root`.
        if path in ("", "/"):
            self._static_root(WEB, "/reveal.html")
            return
        self._static_root(WEB, path)

    def _static_root(self, root: Path, path: str) -> None:
        rel = "index.html" if path in ("", "/") else path.lstrip("/")
        target = (root / rel).resolve()
        # Contain the path to root with relative_to, not startswith: startswith(root) also passes a
        # sibling like "…/web-evil/secret". relative_to raises when the target escapes root.
        try:
            target.relative_to(root.resolve())
        except ValueError:
            self.error(404, f"not found: {path}")
            return
        if not target.is_file():
            self.error(404, f"not found: {path}")
            return
        self.send(200, target.read_bytes(), _CT.get(target.suffix, "application/octet-stream"))
