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

from backend.app_state import App
from backend.handler import Handler


class _NamesRefusedAccepts(socketserver.BaseServer):
    def __init__(self, address: str | tuple[str, int], app: App) -> None:
        self.app = app
        self._is_refusing = False
        super().__init__(address, Handler)

    def get_request(self) -> tuple[Any, Any]:
        try:
            request = super().get_request()
        except OSError as error:
            if error.errno in (errno.EMFILE, errno.ENFILE) and not self._is_refusing:
                self._is_refusing = True
                soft = resource.getrlimit(resource.RLIMIT_NOFILE)[0]
                print(
                    f"accept refused: {errno.errorcode[error.errno]} ({error.strerror}); "
                    f"open-file limit soft {'unlimited' if soft == resource.RLIM_INFINITY else soft}",
                    flush=True,
                )
            raise
        self._is_refusing = False
        return request


class UnixHTTPServer(_NamesRefusedAccepts, socketserver.ThreadingUnixStreamServer):
    daemon_threads = True
    request_queue_size = socket.SOMAXCONN

    def __init__(self, socket_path: str, app: App) -> None:
        super().__init__(socket_path, app)
        self.server_name = "localhost"
        self.server_port = 0


class AppHTTPServer(_NamesRefusedAccepts, ThreadingHTTPServer):
    request_queue_size = socket.SOMAXCONN

    def __init__(self, address: tuple[str, int], app: App) -> None:
        super().__init__(address, app)
        app.responders.set_mcp_address(f"http://127.0.0.1:{self.server_address[1]}")
