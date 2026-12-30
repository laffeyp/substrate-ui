# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The reasoning levels of each model: read from what Ollama reports, or from the levels a driver's
program lists for the picked model."""

from __future__ import annotations

from pathlib import Path

import msgspec
import pytest

from topologies.session.model_drivers import roster
from topologies.session.model_drivers.cli_versions import (
    CliVersions,
    VersionTree,
    parse_codex_models,
)
from topologies.session.model_drivers.driver import ModelFamily, ModelPin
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


_LISTED = {
    "claude": ("low", "medium", "high", "xhigh", "max"),
    "codex": ("low", "medium", "high", "xhigh", "max", "ultra", "persistent"),
    "grok": ("low", "medium", "high", "xhigh"),
}


def _listed(name: str) -> VersionTree:
    pin = ModelPin(f"{name}-model", f"{name}-model", ())
    family = ModelFamily(pin.id, pin.label, pin.id, (pin,))
    return VersionTree((family,), pin.id, "live", reasoning={pin.id: _LISTED[name]})


@pytest.mark.parametrize("name", ["claude", "codex", "grok", "deterministic"])
def test_a_driver_types_no_levels_of_its_own(name: str) -> None:
    assert OllamaProbe().reasoning(name) == NONE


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
    monkeypatch.setattr(versions, "probe", _listed)
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:9")
    monkeypatch.delenv("SUBSTRATE_CLI_ADAPTERS", raising=False)

    answer = roster.agent_models(versions, OllamaProbe())

    assert answer["reasoning_levels"] == {
        "claude": ReasoningLevels(_LISTED["claude"]),
        "codex": ReasoningLevels(_LISTED["codex"]),
        "grok": ReasoningLevels(_LISTED["grok"]),
        "deterministic": NONE,
    }
    assert answer["models"] == ["claude", "codex", "grok", "deterministic"]


_CODEX_FIXTURE = (
    Path(__file__).resolve().parents[3]
    / "fixtures"
    / "model_lists"
    / "codex-debug-models-2026-12-29.json"
)


def _codex_tree() -> VersionTree:
    tree = parse_codex_models(_CODEX_FIXTURE.read_text(encoding="utf-8"))
    assert tree is not None
    return tree


def test_a_codex_model_has_the_levels_of_its_list_entry() -> None:
    listed = msgspec.json.decode(_CODEX_FIXTURE.read_bytes())["models"]
    entry = next(model for model in listed if model["slug"] == "gpt-6.2-sol")

    levels = OllamaProbe().reasoning("codex", _codex_tree(), "gpt-6.2-sol")

    assert levels == ReasoningLevels(
        tuple(level["effort"] for level in entry["supported_reasoning_levels"]),
        entry["default_reasoning_level"],
    )


def test_with_no_pick_a_driver_has_the_levels_of_its_default_model() -> None:
    tree = _codex_tree()

    levels = OllamaProbe().reasoning("codex", tree)

    assert levels.levels == tree.reasoning["gpt-6.3-astra"]
    assert levels.default == "low"


def test_a_tree_that_could_not_be_read_is_kept_with_its_reason(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    versions = CliVersions()
    unread = VersionTree((), None, "unread", unread="grok agent stdio exited 1: not signed in")
    monkeypatch.setattr("shutil.which", lambda command: f"/bin/{command}")
    monkeypatch.setattr(versions, "probe", lambda name: unread if name == "grok" else _listed(name))
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:9")
    monkeypatch.delenv("SUBSTRATE_CLI_ADAPTERS", raising=False)

    answer = roster.agent_models(versions, OllamaProbe())

    assert answer["cli_versions"]["grok"] == unread  # type: ignore[index]
    assert answer["cli"] == ["claude", "codex", "grok"]
    assert answer["reasoning_levels"]["grok"] == NONE  # type: ignore[index]
