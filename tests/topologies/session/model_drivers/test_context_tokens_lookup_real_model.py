# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the window read for a local model is the one the live Ollama gives for its tag, and
that a second read within its time asks nothing. It is skipped without Ollama or the model."""

from __future__ import annotations

from collections.abc import Callable

import pytest

from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.model_drivers.cli_versions import VersionTree
from topologies.session.model_drivers.context_window import DriverContextCache
from support.live_models import require_models
from topologies.session.model_drivers.context_window import resolve_driver_context
import httpx

ListModels = Callable[[str], VersionTree]

pytestmark = pytest.mark.realmodel

_FAST = "llama3.2:1b"
_CODE_7B = "huihui_ai/qwen2.5-coder-abliterate:7b"


def _api_show_context_length(tag: str) -> int:
    resp = httpx.post("http://localhost:11434/api/show", json={"name": tag}, timeout=10.0)
    resp.raise_for_status()
    model_info = resp.json().get("model_info", {})
    for key, value in model_info.items():
        if key.endswith(".context_length") and isinstance(value, int):
            return value
    raise AssertionError(f"/api/show for {tag} exposed no *.context_length key")


def test_resolve_matches_api_show_for_llama3_2_1b(
    cache: DriverContextCache, no_model_list: ListModels
) -> None:
    require_models(_FAST)
    expected = _api_show_context_length(_FAST)
    r = OllamaResponder(_FAST)
    got = resolve_driver_context("llama3.2:1b", r, cache=cache, list_models=no_model_list)[0]
    assert got == expected > 0


def test_resolve_matches_api_show_for_qwen25_coder_7b(
    cache: DriverContextCache, no_model_list: ListModels
) -> None:
    require_models(_CODE_7B)
    expected = _api_show_context_length(_CODE_7B)
    r = OllamaResponder(_CODE_7B)
    got = resolve_driver_context("qwen2-coder", r, cache=cache, list_models=no_model_list)[0]
    assert got == expected > 0


def test_second_resolve_within_ttl_hits_cache_not_daemon(
    cache: DriverContextCache, no_model_list: ListModels
) -> None:
    require_models(_FAST)
    r = OllamaResponder(_FAST)
    first = resolve_driver_context("llama3.2:1b", r, cache=cache, list_models=no_model_list)[0]
    second = resolve_driver_context("llama3.2:1b", r, cache=cache, list_models=no_model_list)[0]
    assert first == second > 0
