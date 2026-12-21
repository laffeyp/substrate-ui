# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that Ollama is asked once about a model, and asked again when it did not answer."""

from __future__ import annotations

import json
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, NoReturn

import pytest

from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.ollama_probe import ReasoningLevels

_SHOW: dict[str, Any] = {
    "details": {"parameter_size": "7B"},
    "capabilities": ["completion", "thinking"],
    "thinking": {"values": ["low", "high", False], "default": "low"},
}


def _counting_server(shown: list[str]) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *arguments: object) -> None:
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
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    shown: list[str] = []
    httpd = _counting_server(shown)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        monkeypatch.setenv("OLLAMA_BASE_URL", f"http://127.0.0.1:{httpd.server_address[1]}")
        name = "one-request-probe:7b"
        probe = OllamaProbe()
        model_class = probe.model_class(name)
        thinks = probe.supports_thinking(name)
        reasoning = probe.reasoning(name)
    finally:
        httpd.shutdown()
        thread.join(timeout=5)
    assert model_class == "small"
    assert thinks is True
    assert reasoning == ReasoningLevels(("low", "high"), "low", can_disable=True)
    assert shown == [name]


def test_a_failed_thinking_probe_is_not_cached(
    probe: OllamaProbe, monkeypatch: pytest.MonkeyPatch
) -> None:
    attempts: list[object] = []

    def unreachable(*given: object, **_settings: object) -> NoReturn:
        attempts.append(given)
        raise OSError("connection refused")

    monkeypatch.setattr(urllib.request, "urlopen", unreachable)
    assert probe.supports_thinking("probe-test:1b") is True
    assert probe.supports_thinking("probe-test:1b") is True
    assert len(attempts) == 2
