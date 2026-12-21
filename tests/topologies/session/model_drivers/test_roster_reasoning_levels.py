# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The reasoning levels of each model: read from what Ollama reports, or from a driver's entry."""

from __future__ import annotations

import pytest

from topologies.session.model_drivers import roster
from topologies.session.model_drivers.cli_versions import CliVersions, VersionTree
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.ollama_probe import ReasoningLevels
from topologies.session.model_drivers.ollama_probe import thinking_to_levels

NONE = ReasoningLevels()


@pytest.mark.parametrize(
    ("thinking", "levels"),
    [
        (
            {"values": [False, "low", "high", "max"], "default": "high"},
            ReasoningLevels(("low", "high", "max"), "high", can_disable=True),
        ),
        ({"values": [False, True], "default": True}, ReasoningLevels(("on",), "on", True)),
        ({"values": ["low", "high", "max"]}, ReasoningLevels(("low", "high", "max"))),
        ({"values": [False]}, ReasoningLevels(can_disable=True)),
        ({}, NONE),
        (None, NONE),
    ],
    ids=["named", "on-or-off", "always-on", "only-off", "no-values", "not-reported"],
)
def test_what_ollama_reports_becomes_levels(thinking: object, levels: ReasoningLevels) -> None:
    assert thinking_to_levels(thinking) == levels


@pytest.mark.parametrize(
    ("name", "levels"),
    [
        ("claude", ("low", "medium", "high", "xhigh", "max")),
        ("codex", ("minimal", "low", "medium", "high", "xhigh")),
        ("cursor-agent", ("low", "medium", "high")),
        ("deterministic", ()),
    ],
)
def test_a_driver_has_the_levels_of_its_entry(name: str, levels: tuple[str, ...]) -> None:
    assert OllamaProbe().reasoning(name) == ReasoningLevels(levels)


def test_a_model_is_asked_for_once(monkeypatch: pytest.MonkeyPatch) -> None:
    probe = OllamaProbe()
    asked: list[str] = []

    def shown(name: str) -> dict[str, object]:
        asked.append(name)
        return {"thinking": {"values": [False, "low", "high", "max"], "default": "high"}}

    monkeypatch.setattr(probe, "fetch", shown)
    levels = [probe.reasoning("gpt-oss:20b") for _time in range(2)]

    assert levels == [ReasoningLevels(("low", "high", "max"), "high", can_disable=True)] * 2
    assert asked == ["gpt-oss:20b"]


@pytest.mark.parametrize("shown", [{"thinking": {"values": [False]}}, {}])
def test_a_model_that_does_not_think_has_no_levels(
    monkeypatch: pytest.MonkeyPatch, shown: dict[str, object]
) -> None:
    probe = OllamaProbe()
    monkeypatch.setattr(probe, "fetch", lambda name: shown)

    assert probe.reasoning("codellama:13b").levels == ()


def test_a_probe_that_failed_is_asked_again(monkeypatch: pytest.MonkeyPatch) -> None:
    probe = OllamaProbe()
    asked: list[str] = []

    def unreachable(name: str) -> dict[str, object]:
        asked.append(name)
        raise OSError("connection refused")

    monkeypatch.setattr(probe, "fetch", unreachable)
    levels = [probe.reasoning("unreachable:latest") for _time in range(2)]

    assert levels == [NONE, NONE]
    assert asked == ["unreachable:latest", "unreachable:latest"]


def test_the_roster_has_the_levels_of_every_model(monkeypatch: pytest.MonkeyPatch) -> None:
    versions = CliVersions()
    monkeypatch.setattr("shutil.which", lambda command: f"/bin/{command}")
    monkeypatch.setattr(versions, "probe", lambda name: VersionTree((), None, "curated"))
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:9")
    monkeypatch.delenv("SUBSTRATE_CLI_ADAPTERS", raising=False)

    answer = roster.agent_models(versions, OllamaProbe())

    assert answer["reasoning_levels"] == {
        "claude": ReasoningLevels(("low", "medium", "high", "xhigh", "max")),
        "codex": ReasoningLevels(("minimal", "low", "medium", "high", "xhigh")),
        "cursor-agent": ReasoningLevels(("low", "medium", "high")),
        "deterministic": NONE,
    }
    assert answer["models"] == ["claude", "codex", "cursor-agent", "deterministic"]
