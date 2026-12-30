# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the context window and the reply limit sent to Ollama, and how a driver setting lowers
them."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import server
from support.record_frames import frames_of_kind, read_frames
from support.served_ollama import served_ollama

from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.build_and_review_runs.start import run_driver
from topologies.session.events import UserMessage
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders


def _options_sent(
    responders: Responders, model: str, settings: dict[str, Any] | None = None
) -> dict[str, Any]:
    responder = responders.responder(model, settings)
    assert isinstance(responder, OllamaResponder)
    _, payload = responder.chat_request("hi")
    options = payload["options"]
    assert isinstance(options, dict)
    return options


@pytest.mark.parametrize(("reported", "reply_limit"), [(2_097_152, 128_000), (8_192, 4_096)])
def test_a_model_is_sent_the_window_it_reports_and_the_reply_limit(
    reported: int, reply_limit: int, responders: Responders, monkeypatch: pytest.MonkeyPatch
) -> None:
    with served_ollama(monkeypatch, reported):
        options = _options_sent(responders, "qwen3:8b")

    assert (options["num_ctx"], options["num_predict"]) == (reported, reply_limit)


@pytest.mark.parametrize(
    ("settings", "window", "reply_limit"),
    [
        ({"num_ctx": 32_768}, 32_768, 16_384),
        ({"num_ctx": 1_000_000}, 131_072, 65_536),
        ({"max_tokens": 1_000}, 131_072, 1_000),
        ({"max_tokens": 100_000}, 131_072, 65_536),
        ({"max_tokens": 0}, 131_072, 65_536),
    ],
)
def test_a_driver_setting_only_lowers_what_is_sent(
    settings: dict[str, Any],
    window: int,
    reply_limit: int,
    responders: Responders,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with served_ollama(monkeypatch, 131_072):
        options = _options_sent(responders, "qwen3:8b", settings)

    assert (options["num_ctx"], options["num_predict"]) == (window, reply_limit)


@pytest.mark.parametrize(
    ("settings", "sent"),
    [
        (None, {}),
        ({"num_ctx": 32_768}, {}),
        ({"max_tokens": 64}, {"num_predict": 64}),
    ],
)
def test_a_cloud_model_is_sent_no_window_and_only_a_cap_that_is_set(
    settings: dict[str, Any] | None,
    sent: dict[str, int],
    responders: Responders,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with served_ollama(monkeypatch, 131_072):
        options = _options_sent(responders, "glm-5.2:cloud", settings)

    assert options == {"temperature": 0.0, **sent}


def test_a_session_records_and_sends_the_lowered_window(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    manifest = app.sessions.catalog.create(
        session_id="s_lowered",
        name=None,
        driver="qwen3:8b",
        driver_params={"num_ctx": 32_768},
        workspace=str(tmp_path),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    hello = UserMessage(text="hello", turn_index=0, assembled_prompt="", slash_source=None)

    with served_ollama(monkeypatch, 131_072) as recorded:
        app.sessions.dispatcher.turn_sync("s_lowered", hello)

    started = frames_of_kind(read_frames(Path(manifest.record_root)), "SessionStarted")
    assert started[0]["payload"]["context_window"] == 32_768
    assert started[0]["payload"]["max_output_tokens"] == 16_384
    assert recorded[0]["options"]["num_ctx"] == 32_768
    assert recorded[0]["options"]["num_predict"] == 16_384


def test_a_run_a_session_starts_takes_the_lowered_window(
    app: server.App,
    responders: Responders,
    probe: OllamaProbe,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    manifest = app.sessions.catalog.create(
        session_id="s_lowered_run",
        name=None,
        driver="qwen3:8b",
        driver_params={"num_ctx": 32_768},
        workspace=str(tmp_path),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )

    with served_ollama(monkeypatch, 131_072):
        window = run_driver(manifest, responders, probe).window

    assert (window.context_window, window.max_output_tokens) == (32_768, 16_384)
