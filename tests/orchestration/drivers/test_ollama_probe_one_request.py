# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Asking one Ollama model's class, thinking support and reasoning levels sends one /api/show."""

from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest
from substrate_boundary import classify

import server
from daemon.drivers import resolver

_SHOW: dict[str, Any] = {
    "details": {"parameter_size": "7B"},
    "capabilities": ["completion", "thinking"],
    "thinking": {"values": ["low", "high", False], "default": "low"},
}


def _counting_server(shown: list[str]) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *arguments: Any) -> None:
            pass

        def do_POST(self) -> None:
            raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            if self.path != "/api/show":
                self.send_response(404)
                self.end_headers()
                return
            shown.append(json.loads(raw)["name"])
            data = json.dumps(_SHOW).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    return ThreadingHTTPServer(("127.0.0.1", 0), Handler)


def test_the_three_questions_about_one_model_send_one_request(
    app: server.App, monkeypatch: pytest.MonkeyPatch
) -> None:
    shown: list[str] = []
    httpd = _counting_server(shown)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        monkeypatch.setenv("OLLAMA_BASE_URL", f"http://127.0.0.1:{httpd.server_address[1]}")
        name = "one-request-probe:7b"
        model_class = resolver.model_class(name)
        thinks = resolver._model_supports_thinking(app, name)
        reasoning = resolver.model_reasoning(app, name)
    finally:
        httpd.shutdown()
        thread.join(timeout=5)
    assert model_class == classify(is_cli=False, parameter_size="7B")
    assert thinks is True
    assert reasoning == {"levels": ["low", "high"], "default": "low", "can_disable": True}
    assert shown == [name]
