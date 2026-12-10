# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The listeners: the TCP and Unix-socket servers the handler answers on."""

from __future__ import annotations

import errno
import resource
import socket
import socketserver
from http.server import ThreadingHTTPServer
from typing import Any

from daemon.app_state import App
from daemon.handler import Handler


class _NamesRefusedAccepts(socketserver.TCPServer):
    """A listener that logs one line when `accept()` fails with EMFILE or ENFILE.

    `socketserver` swallows an `OSError` from `accept()`, so a daemon at its open-file limit drops
    connections silently. The accept loop is level-triggered and fails again at once, so the line
    (errno and soft limit) is written once per run of failures, until an accept succeeds. The
    exception is re-raised for `socketserver` to handle."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        self._refusing = False
        super().__init__(*args, **kwargs)

    def get_request(self) -> tuple[Any, Any]:
        try:
            request = super().get_request()
        except OSError as exc:
            if exc.errno in (errno.EMFILE, errno.ENFILE) and not self._refusing:
                self._refusing = True
                soft = resource.getrlimit(resource.RLIMIT_NOFILE)[0]
                print(
                    f"accept refused: {errno.errorcode[exc.errno]} ({exc.strerror}); "
                    f"open-file limit soft {'unlimited' if soft == resource.RLIM_INFINITY else soft}",
                    flush=True,
                )
            raise
        self._refusing = False
        return request


class _UnixHTTPServer(_NamesRefusedAccepts, socketserver.ThreadingUnixStreamServer):
    """ThreadingHTTPServer over a Unix socket.

    `BaseHTTPRequestHandler` reads `server_name` and `server_port`, which a Unix socket lacks;
    they are set here so the handler runs unchanged. Threads are daemon so shutdown does not wait.
    """

    daemon_threads = True
    # A client that opens more connections than the backlog before the accept loop drains them
    # has the rest refused (ECONNREFUSED); socketserver's default backlog is 5.
    request_queue_size = socket.SOMAXCONN

    def __init__(self, socket_path: str, app: App) -> None:
        super().__init__(socket_path, Handler)
        self.server_name = "localhost"
        self.server_port = 0
        self.app = app


class AppHTTPServer(_NamesRefusedAccepts, ThreadingHTTPServer):
    """The TCP listener; carries the App its handlers read."""

    request_queue_size = socket.SOMAXCONN  # as `_UnixHTTPServer`: the default of 5 refuses bursts

    def __init__(self, address: tuple[str, int], app: App) -> None:
        super().__init__(address, Handler)
        self.app = app
        app.mcp_base = f"http://127.0.0.1:{self.server_address[1]}"
