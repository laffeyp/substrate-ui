# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a change of a driver's parameters builds its Responder again, and that the reasoning
effort reaches its command or its request."""

from __future__ import annotations

import pytest

from topologies.session.model_drivers import cli_versions
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders


def test_resolver_returns_distinct_responders_per_params(
    responders: Responders, probe: OllamaProbe, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:9")
    monkeypatch.setattr(probe, "supports_thinking", lambda model: False)
    responder_default = responders.responder("kimi-k2.6:cloud")
    responder_thinking = responders.responder("kimi-k2.6:cloud", {"think": True})
    responder_thinking_again = responders.responder("kimi-k2.6:cloud", {"think": True})
    assert responder_default is not responder_thinking, (
        "different params must yield different Responder"
    )
    assert responder_thinking is responder_thinking_again, "same params must hit the cache"
    assert getattr(responder_thinking, "_think", False) is True
    assert getattr(responder_default, "_think", None) is False


def test_effort_argv_claude_appends_effort() -> None:
    out = cli_versions.effort_argv("claude", "high", ["claude", "-p", "--model", "claude-opus-5-5"])
    assert out[-2:] == ["--effort", "high"]


def test_effort_argv_codex_appends_config_override() -> None:
    out = cli_versions.effort_argv("codex", "medium", ["codex", "exec"])
    assert "-c" in out
    assert out[out.index("-c") + 1] == "model_reasoning_effort=medium"


def test_effort_argv_cursor_rewrites_the_model_value() -> None:
    cmd = ["cursor-agent", "-p", "--model", "claude-opus-4-8", "--force"]
    out = cli_versions.effort_argv("cursor-agent", "high", cmd)
    assert out[out.index("--model") + 1] == "claude-opus-4-8[effort=high]"
    assert cmd[cmd.index("--model") + 1] == "claude-opus-4-8"


def test_effort_argv_cursor_without_model_is_unchanged() -> None:
    cmd = ["cursor-agent", "-p", "--trust"]
    assert cli_versions.effort_argv("cursor-agent", "high", cmd) == cmd


def test_effort_argv_off_is_unchanged_for_every_cli() -> None:
    for name, cmd in (
        ("claude", ["claude", "-p"]),
        ("codex", ["codex", "exec"]),
        ("cursor-agent", ["cursor-agent", "-p", "--model", "sonnet-4"]),
    ):
        assert cli_versions.effort_argv(name, "off", cmd) == cmd


def test_effort_argv_unknown_driver_is_unchanged() -> None:
    cmd = ["kimi-k2.6:cloud"]
    assert cli_versions.effort_argv("kimi-k2.6:cloud", "high", cmd) == cmd


def test_resolver_carries_effort_to_claude_argv(responders: Responders) -> None:
    responder = responders.responder("claude", {"reasoning_effort": "high"}, workspace="/tmp")
    command = list(responder.command)
    assert command[command.index("--effort") + 1] == "high"


def test_resolver_omits_claude_effort_when_off(responders: Responders) -> None:
    responder = responders.responder("claude", {"reasoning_effort": "off"}, workspace="/tmp")
    assert "--effort" not in responder.command


def test_resolver_carries_effort_to_ollama_responder(
    responders: Responders, probe: OllamaProbe, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:9")
    monkeypatch.setattr(probe, "supports_thinking", lambda model: False)
    responder = responders.responder("kimi-k2.6:cloud", {"reasoning_effort": "high"})
    assert getattr(responder, "_reasoning_effort") == "high"


def test_resolver_ollama_default_leaves_effort_none(
    responders: Responders, probe: OllamaProbe, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:9")
    monkeypatch.setattr(probe, "supports_thinking", lambda model: False)
    responder = responders.responder("kimi-k2.6:cloud")
    assert getattr(responder, "_reasoning_effort") is None


def test_resolver_caches_distinctly_per_effort(responders: Responders) -> None:
    low = responders.responder("claude", {"reasoning_effort": "low"}, workspace="/tmp")
    high = responders.responder("claude", {"reasoning_effort": "high"}, workspace="/tmp")
    high_again = responders.responder("claude", {"reasoning_effort": "high"}, workspace="/tmp")
    assert low is not high
    assert high is high_again
