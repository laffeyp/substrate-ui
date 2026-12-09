# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 17: /api/models advertises each driver/model's reasoning levels.

Ollama levels come from a live /api/show `thinking.values` read (here monkeypatched);
the CLI sets are the per-driver constants held with KNOWN_CLI_ADAPTERS; non-thinking
models carry an empty list.
"""

from __future__ import annotations

from typing import Any

import pytest

import server  # noqa: E402
from daemon.drivers import cli_versions, resolver, roster  # noqa: E402


def test_values_with_false_and_strings_maps_to_levels() -> None:
    got = resolver._thinking_to_levels({"values": [False, "low", "high", "max"], "default": "high"})
    assert got == {"levels": ["low", "high", "max"], "default": "high", "can_disable": True}


def test_boolean_only_maps_to_on() -> None:
    got = resolver._thinking_to_levels({"values": [False, True], "default": True})
    assert got == {"levels": ["on"], "default": "on", "can_disable": True}


def test_false_only_is_no_levels() -> None:
    got = resolver._thinking_to_levels({"values": [False]})
    assert got["levels"] == []


def test_absent_thinking_is_no_levels() -> None:
    assert resolver._thinking_to_levels(None)["levels"] == []
    assert resolver._thinking_to_levels({})["levels"] == []


def test_no_disable_values_keeps_levels() -> None:
    got = resolver._thinking_to_levels({"values": ["low", "high", "max"]})
    assert got == {"levels": ["low", "high", "max"], "default": None, "can_disable": False}


def test_cli_sets_from_known_adapters() -> None:
    app = server.App()
    assert resolver.model_reasoning(app, "claude")["levels"] == [
        "low",
        "medium",
        "high",
        "xhigh",
        "max",
    ]
    assert resolver.model_reasoning(app, "codex")["levels"] == [
        "minimal",
        "low",
        "medium",
        "high",
        "xhigh",
    ]
    assert resolver.model_reasoning(app, "cursor-agent")["levels"] == ["low", "medium", "high"]
    assert resolver.model_reasoning(app, "deterministic") == {
        "levels": [],
        "default": None,
        "can_disable": False,
    }


def test_ollama_levels_from_live_show(monkeypatch: pytest.MonkeyPatch) -> None:
    app = server.App()
    calls = {"n": 0}

    def _show(name: str) -> dict[str, Any]:
        calls["n"] += 1
        return {"thinking": {"values": [False, "low", "high", "max"], "default": "high"}}

    monkeypatch.setattr(resolver, "_ollama_show", _show)
    first = resolver.model_reasoning(app, "gpt-oss:20b")
    assert first == {"levels": ["low", "high", "max"], "default": "high", "can_disable": True}
    resolver.model_reasoning(app, "gpt-oss:20b")
    assert calls["n"] == 1


def test_ollama_non_thinking_is_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    app = server.App()
    monkeypatch.setattr(resolver, "_ollama_show", lambda name: {"thinking": {"values": [False]}})
    assert resolver.model_reasoning(app, "codellama:13b")["levels"] == []
    monkeypatch.setattr(resolver, "_ollama_show", lambda name: {})
    assert resolver.model_reasoning(app, "qwen2:7b")["levels"] == []


def test_failed_probe_degrades_to_no_levels_uncached(monkeypatch: pytest.MonkeyPatch) -> None:
    app = server.App()
    monkeypatch.setattr(resolver, "_ollama_show", lambda name: None)
    assert resolver.model_reasoning(app, "unreachable:latest")["levels"] == []
    assert "unreachable:latest" not in app.model_reasoning_cache


def test_api_models_payload_carries_levels_per_entry(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("shutil.which", lambda cmd: f"/bin/{cmd}")
    monkeypatch.setattr(cli_versions, "probe_cli_versions", lambda app, name: {})
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:9")
    monkeypatch.delenv("SUBSTRATE_CLI_ADAPTERS", raising=False)
    answer = roster.agent_models(server.App())
    levels = answer["reasoning_levels"]
    assert set(levels) == set(answer["models"])
    assert levels["claude"]["levels"] == ["low", "medium", "high", "xhigh", "max"]
    assert levels["deterministic"]["levels"] == []
