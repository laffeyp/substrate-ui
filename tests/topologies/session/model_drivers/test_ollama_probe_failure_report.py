# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A probe hands the first failure to its callback: a probe that has never answered counts its first
failure, one that answered counts the next, and a failure after a failure is not handed on."""

from __future__ import annotations

import urllib.error
from typing import Any

import pytest

from topologies.session.model_drivers.ollama_probe import OllamaProbe


class _Ollama:
    def __init__(self) -> None:
        self.up = False

    def fetch(self, name: str) -> dict[str, Any]:
        if not self.up:
            raise urllib.error.URLError("refused")
        return {"details": {"parameter_size": "7B"}, "capabilities": []}


@pytest.fixture
def ollama(monkeypatch: pytest.MonkeyPatch) -> _Ollama:
    stand_in = _Ollama()
    monkeypatch.setattr(OllamaProbe, "fetch", lambda self, name: stand_in.fetch(name))
    return stand_in


def test_a_probe_that_never_answered_reports_its_first_failure_once(ollama: _Ollama) -> None:
    failures: list[tuple[str, str]] = []
    probe = OllamaProbe(
        on_unreachable=lambda name, exc: failures.append((name, type(exc).__name__))
    )
    probe.model_class("first")
    probe.model_class("second")
    probe.model_class("first")
    assert failures == [("first", "URLError")]


def test_a_probe_that_answered_reports_the_next_failure(ollama: _Ollama) -> None:
    failures: list[str] = []
    probe = OllamaProbe(on_unreachable=lambda name, exc: failures.append(name))
    ollama.up = True
    probe.model_class("answered")
    ollama.up = False
    probe.model_class("down_once")
    probe.model_class("down_again")
    ollama.up = True
    probe.model_class("back")
    ollama.up = False
    probe.model_class("down_twice")
    assert failures == ["down_once", "down_twice"]


def test_a_probe_with_no_callback_still_answers_the_default(ollama: _Ollama) -> None:
    assert OllamaProbe().model_class("unreachable") == OllamaProbe().model_class("another")
