# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks how the window of an Ollama model is read from `/api/show`, whatever its family, and that
the answer is kept for its time."""

from __future__ import annotations

from collections.abc import Callable
from types import SimpleNamespace
from typing import Any

import pytest

from substrate_language_models.exceptions import IntrospectionUnavailableError
from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.model_drivers.cli_versions import VersionTree
from topologies.session.model_drivers.context_window import DriverContextCache
from topologies.session.model_drivers.context_window import resolve_driver_context
import types
from pathlib import Path

ListModels = Callable[[str], VersionTree]


class _StubResponse:
    def __init__(self, payload: dict[str, Any]) -> None:
        self._payload = payload

    def raise_for_status(self) -> None:
        return None

    def json(self) -> dict[str, Any]:
        return self._payload


def _fake_httpx(
    payload: dict[str, Any] | Exception, calls: list[dict[str, Any]]
) -> SimpleNamespace:
    module = types.SimpleNamespace()

    class _HTTPError(Exception):
        pass

    def post(url: str, json: dict[str, Any], timeout: float) -> _StubResponse:
        calls.append({"url": url, "body": json, "timeout": timeout})
        if isinstance(payload, Exception):
            raise payload
        return _StubResponse(payload)

    module.post = post
    module.Timeout = lambda read, connect: {"read": read, "connect": connect}
    module.HTTPError = _HTTPError
    return module


def test_ttl_cache_returns_same_value_within_60_seconds(
    monkeypatch: pytest.MonkeyPatch,
    cache: DriverContextCache,
    no_model_list: ListModels,
) -> None:
    calls: list[dict[str, Any]] = []
    payload = {"model_info": {"llama.context_length": 131_072}}
    monkeypatch.setitem(__import__("sys").modules, "httpx", _fake_httpx(payload, calls))
    r = OllamaResponder("llama3.2:1b")
    assert (
        resolve_driver_context("llama3.2:1b", r, now=0.0, cache=cache, list_models=no_model_list)[0]
        == 131_072
    )
    assert (
        resolve_driver_context("llama3.2:1b", r, now=30.0, cache=cache, list_models=no_model_list)[
            0
        ]
        == 131_072
    )
    assert (
        resolve_driver_context(
            "llama3.2:1b", r, now=59.999, cache=cache, list_models=no_model_list
        )[0]
        == 131_072
    )
    assert len(calls) == 1


def test_ttl_expiry_re_fetches(
    monkeypatch: pytest.MonkeyPatch, cache: DriverContextCache, no_model_list: ListModels
) -> None:
    calls: list[dict[str, Any]] = []
    payload = {"model_info": {"llama.context_length": 131_072}}
    monkeypatch.setitem(__import__("sys").modules, "httpx", _fake_httpx(payload, calls))
    r = OllamaResponder("llama3.2:1b")
    resolve_driver_context("llama3.2:1b", r, now=0.0, cache=cache, list_models=no_model_list)
    resolve_driver_context("llama3.2:1b", r, now=61.0, cache=cache, list_models=no_model_list)
    assert len(calls) == 2


def test_introspection_failure_falls_back_to_config_default(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    cache: DriverContextCache,
    no_model_list: ListModels,
) -> None:
    calls: list[dict[str, Any]] = []
    fake = _fake_httpx({}, calls)
    err = fake.HTTPError("connection refused")

    def _raising_post(url: str, json: dict[str, Any], timeout: float) -> None:
        calls.append({"url": url, "body": json, "timeout": timeout})
        raise err

    fake.post = _raising_post
    monkeypatch.setitem(__import__("sys").modules, "httpx", fake)
    r = OllamaResponder("dead:1b")
    with pytest.raises(IntrospectionUnavailableError):
        r.context_tokens()
    value = resolve_driver_context(
        "dead:1b",
        r,
        config_path=tmp_path / "nope.toml",
        now=0.0,
        cache=cache,
        list_models=no_model_list,
    )[0]
    assert value == 100_000
    assert len(calls) >= 2


def test_probe_runs_once_per_key_per_window_and_caches_are_independent(
    monkeypatch: pytest.MonkeyPatch,
    no_model_list: ListModels,
) -> None:
    calls: list[dict[str, Any]] = []
    payload = {"model_info": {"llama.context_length": 131_072}}
    monkeypatch.setitem(__import__("sys").modules, "httpx", _fake_httpx(payload, calls))
    r = OllamaResponder("llama3.2:1b")
    one, two = DriverContextCache(), DriverContextCache()
    resolve_driver_context("llama3.2:1b", r, now=0.0, cache=one, list_models=no_model_list)
    resolve_driver_context("llama3.2:1b", r, now=59.0, cache=one, list_models=no_model_list)
    assert len(calls) == 1
    resolve_driver_context("llama3.2:1b", r, now=60.0, cache=one, list_models=no_model_list)
    assert len(calls) == 2
    resolve_driver_context("llama3.2:1b", r, now=60.0, cache=two, list_models=no_model_list)
    assert len(calls) == 3
