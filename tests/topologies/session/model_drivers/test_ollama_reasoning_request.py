# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the reasoning setting reaches the request to Ollama."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest
from substrate_language_models.model_call import ModelRequest
from support.served_ollama import served_ollama

from topologies.session.model_drivers.responders import Responders


def _think_on_wire(
    responders: Responders, params: dict[str, Any] | None, monkeypatch: pytest.MonkeyPatch
) -> object:
    with served_ollama(monkeypatch, 40960) as recorded:
        responder = responders.responder("qwen3:8b", params)
        asyncio.run(responder.respond(ModelRequest(prompt="hi")))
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
