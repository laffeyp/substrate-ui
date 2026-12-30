# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A local server that answers as Ollama does and keeps each chat request it is sent."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest

_CHAT: dict[str, Any] = {
    "message": {"role": "assistant", "content": "ok", "thinking": ""},
    "done": True,
    "prompt_eval_count": 7,
    "eval_count": 2,
}


def _server(
    context_length: int, capabilities: tuple[str, ...], recorded: list[dict[str, Any]]
) -> ThreadingHTTPServer:
    show = {
        "capabilities": list(capabilities),
        "thinking": {"values": ["low", "medium", "high", False], "default": "medium"},
        "model_info": {"qwen3.context_length": context_length},
    }

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_: object) -> None:
            pass

        def _reply(self, body: dict[str, Any]) -> None:
            data = json.dumps(body).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self) -> None:
            raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            if self.path == "/api/show":
                self._reply(show)
            elif self.path == "/api/chat":
                recorded.append(json.loads(raw))
                self._reply(_CHAT)
            else:
                self.send_response(404)
                self.end_headers()

    return ThreadingHTTPServer(("127.0.0.1", 0), Handler)


@contextmanager
def served_ollama(
    monkeypatch: pytest.MonkeyPatch,
    context_length: int,
    capabilities: tuple[str, ...] = ("completion", "thinking"),
) -> Iterator[list[dict[str, Any]]]:
    recorded: list[dict[str, Any]] = []
    httpd = _server(context_length, capabilities, recorded)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        monkeypatch.setenv("OLLAMA_BASE_URL", f"http://127.0.0.1:{httpd.server_address[1]}")
        yield recorded
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)
