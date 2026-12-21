# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""/api/models advertises each driver/model's reasoning levels.

Ollama levels come from a live /api/show `thinking.values` read (here monkeypatched);
the CLI sets are the per-driver constants held with KNOWN_CLI_ADAPTERS; non-thinking
models carry an empty list.
"""

from __future__ import annotations

from typing import Any

import pytest

from topologies.session.model_drivers import roster
from topologies.session.model_drivers.cli_versions import CliVersions, VersionTree
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.ollama_probe import thinking_to_levels


def test_values_with_false_and_strings_maps_to_levels() -> None:
    got = thinking_to_levels({"values": [False, "low", "high", "max"], "default": "high"})
    assert got == {"levels": ["low", "high", "max"], "default": "high", "can_disable": True}


def test_boolean_only_maps_to_on() -> None:
    got = thinking_to_levels({"values": [False, True], "default": True})
    assert got == {"levels": ["on"], "default": "on", "can_disable": True}


def test_false_only_is_no_levels() -> None:
    got = thinking_to_levels({"values": [False]})
    assert got["levels"] == []


def test_absent_thinking_is_no_levels() -> None:
    assert thinking_to_levels(None)["levels"] == []
    assert thinking_to_levels({})["levels"] == []


def test_no_disable_values_keeps_levels() -> None:
    got = thinking_to_levels({"values": ["low", "high", "max"]})
    assert got == {"levels": ["low", "high", "max"], "default": None, "can_disable": False}


def test_cli_sets_from_known_adapters() -> None:
    probe = OllamaProbe()
    assert probe.reasoning("claude")["levels"] == [
        "low",
        "medium",
        "high",
        "xhigh",
        "max",
    ]
    assert probe.reasoning("codex")["levels"] == [
        "minimal",
        "low",
        "medium",
        "high",
        "xhigh",
    ]
    assert probe.reasoning("cursor-agent")["levels"] == ["low", "medium", "high"]
    assert probe.reasoning("deterministic") == {
        "levels": [],
        "default": None,
        "can_disable": False,
    }


def test_ollama_levels_from_live_show(monkeypatch: pytest.MonkeyPatch) -> None:
    probe = OllamaProbe()
    calls = {"n": 0}

    def _show(name: str) -> dict[str, Any]:
        calls["n"] += 1
        return {"thinking": {"values": [False, "low", "high", "max"], "default": "high"}}

    monkeypatch.setattr(probe, "fetch", _show)
    first = probe.reasoning("gpt-oss:20b")
    assert first == {"levels": ["low", "high", "max"], "default": "high", "can_disable": True}
    probe.reasoning("gpt-oss:20b")
    assert calls["n"] == 1


def test_ollama_non_thinking_is_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    probe = OllamaProbe()
    monkeypatch.setattr(probe, "fetch", lambda name: {"thinking": {"values": [False]}})
    assert probe.reasoning("codellama:13b")["levels"] == []
    monkeypatch.setattr(probe, "fetch", lambda name: {})
    assert probe.reasoning("qwen2:7b")["levels"] == []


def test_failed_probe_degrades_to_no_levels_uncached(monkeypatch: pytest.MonkeyPatch) -> None:
    probe = OllamaProbe()
    asked: list[str] = []

    def unreachable(name: str) -> dict[str, Any]:
        asked.append(name)
        raise OSError("connection refused")

    monkeypatch.setattr(probe, "fetch", unreachable)
    assert probe.reasoning("unreachable:latest")["levels"] == []
    assert probe.reasoning("unreachable:latest")["levels"] == []
    assert asked == ["unreachable:latest", "unreachable:latest"]


def test_api_models_payload_carries_levels_per_entry(monkeypatch: pytest.MonkeyPatch) -> None:
    versions = CliVersions()
    monkeypatch.setattr("shutil.which", lambda command: f"/bin/{command}")
    monkeypatch.setattr(versions, "probe", lambda name: VersionTree((), None, "curated"))
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:9")
    monkeypatch.delenv("SUBSTRATE_CLI_ADAPTERS", raising=False)
    answer = roster.agent_models(versions, OllamaProbe())
    levels = answer["reasoning_levels"]
    assert set(levels) == set(answer["models"])
    assert levels["claude"]["levels"] == ["low", "medium", "high", "xhigh", "max"]
    assert levels["deterministic"]["levels"] == []
