# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that `/api/models` lists Ollama's models, the installed command lines and the
deterministic driver, and names a default."""

from __future__ import annotations

import io
import shutil
import urllib.request

import pytest
import server
from support.serving import call

from topologies.session.model_drivers.cli_versions import VersionTree
from topologies.session.model_drivers.driver import ModelFamily, ModelPin

OLLAMA_TAGS = b'{"models":[{"name":"llama3:8b"},{"name":"kimi-k2.7-code:cloud"}]}'


@pytest.fixture
def two_ollama_models(monkeypatch: pytest.MonkeyPatch) -> None:
    open_url = urllib.request.urlopen

    def answer_for_ollama(request: object, *given: object, **settings: object) -> object:
        url = request if isinstance(request, str) else getattr(request, "full_url", "")
        if str(url).startswith("http://localhost:11434/"):
            return io.BytesIO(OLLAMA_TAGS)
        return open_url(request, *given, **settings)  # type: ignore[arg-type]

    monkeypatch.setattr(urllib.request, "urlopen", answer_for_ollama)


@pytest.fixture
def only_cursor_installed(app: server.App, monkeypatch: pytest.MonkeyPatch) -> None:
    def which(command: str, *_given: object, **_settings: object) -> str | None:
        return "/bin/x" if command == "cursor-agent" else None

    auto = ModelFamily("auto", "Auto", "auto", (ModelPin("auto", "auto", ("--model", "auto")),))
    monkeypatch.setattr(shutil, "which", which)
    monkeypatch.setattr(
        app.cli_versions, "probe", lambda _name: VersionTree((auto,), "auto", "curated")
    )


@pytest.mark.usefixtures("two_ollama_models", "only_cursor_installed")
def test_models_endpoint_lists_drivers_with_a_default(base: str) -> None:
    status, roster = call("GET", base + "/api/models")
    assert status == 200, roster
    assert roster["cli"] == ["cursor-agent"]
    assert roster["models"] == [
        "kimi-k2.7-code:cloud",
        "llama3:8b",
        "cursor-agent",
        "deterministic",
    ]
    assert roster["ollama_cloud"] == ["kimi-k2.7-code:cloud"]
    assert roster["ollama_local"] == ["llama3:8b"]
    assert roster["default"] == "kimi-k2.7-code:cloud", "a verified-agentic cloud tag wins"
    assert set(roster["cli_versions"]) == {"cursor-agent"}
