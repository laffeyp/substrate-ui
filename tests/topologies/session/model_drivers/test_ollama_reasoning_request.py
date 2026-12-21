# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the reasoning setting reaches the request to Ollama."""

from __future__ import annotations

import asyncio
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest
from substrate_language_models.model_call import ModelRequest

from topologies.session.model_drivers.responders import Responders

_SHOW: dict[str, Any] = {
    "capabilities": ["completion", "thinking"],
    "thinking": {"values": ["low", "medium", "high", False], "default": "medium"},
    "model_info": {"qwen3.context_length": 40960},
}
_CHAT: dict[str, Any] = {
    "message": {"role": "assistant", "content": "ok", "thinking": ""},
    "done": True,
    "prompt_eval_count": 7,
    "eval_count": 2,
}


def _capture_server(recorded: list[dict[str, Any]]) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args: object) -> None:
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
                self._reply(_SHOW)
            elif self.path == "/api/chat":
                recorded.append(json.loads(raw))
                self._reply(_CHAT)
            else:
                self.send_response(404)
                self.end_headers()

    return ThreadingHTTPServer(("127.0.0.1", 0), Handler)


def _think_on_wire(
    responders: Responders, params: dict[str, Any] | None, monkeypatch: pytest.MonkeyPatch
) -> object:
    recorded: list[dict[str, Any]] = []
    httpd = _capture_server(recorded)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        monkeypatch.setenv("OLLAMA_BASE_URL", f"http://127.0.0.1:{httpd.server_address[1]}")
        responder = responders.responder("qwen3:8b", params)
        asyncio.run(responder.respond(ModelRequest(prompt="hi")))
    finally:
        httpd.shutdown()
        thread.join(timeout=5)
    assert len(recorded) == 1
    return recorded[0]["think"]


def test_high_rides_the_chat_request(
    responders: Responders, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert _think_on_wire(responders, {"reasoning_effort": "high"}, monkeypatch) == "high"


def test_off_sends_think_false(responders: Responders, monkeypatch: pytest.MonkeyPatch) -> None:
    assert _think_on_wire(responders, {"reasoning_effort": "off"}, monkeypatch) is False


def test_unset_sends_the_probe_bool(
    responders: Responders, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert _think_on_wire(responders, None, monkeypatch) is True
