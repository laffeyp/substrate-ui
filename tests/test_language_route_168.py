# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""UI sprint 168: GET /api/session/<id>/language returns the kernel's language view, cached until
the record grows."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest

import language_child
import server
from _language_stand_in import stand_in
from _serving import call, serving


@pytest.fixture(autouse=True)
def _compute_in_a_child(monkeypatch: pytest.MonkeyPatch) -> None:
    """These tests count launches of the language child, and their records are small: no record is
    computed in process (sprint 722, `LANGUAGE_IN_PROCESS_MAX_BYTES`)."""
    monkeypatch.setattr(language_child, "LANGUAGE_IN_PROCESS_MAX_BYTES", 0)


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> Iterator[str]:
    app.install_registry(base=tmp_path)
    with serving(app) as url:
        yield url


def test_a_session_with_turns_answers_its_language(app: server.App, base: str) -> None:
    _s, body = call("POST", base + "/api/session", {"driver": "deterministic"})
    sid = body["session_id"]
    for text in ("one", "two"):
        call("POST", base + f"/api/session/{sid}/turn", {"text": text}, timeout=60)
    status, body = call("GET", base + f"/api/session/{sid}/language")
    view = body
    assert status == 200
    assert [x["stream"] for x in view["lines"] if x["stream"] in ("user", "model")] == [
        "user",
        "model",
    ] * 2
    assert (
        set(view["lanes"]) == {"user", "model"}
        and len(view["lanes"]["model"]["words"]["points"]) == 2
    )
    # The live session records its own measurements (vocabulary v0.11 § W).
    assert view["last_seq"] > 0


def test_the_view_is_cached_until_the_record_grows(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _s, body = call("POST", base + "/api/session", {"driver": "deterministic"})
    sid = body["session_id"]
    call("POST", base + f"/api/session/{sid}/turn", {"text": "one"}, timeout=60)
    launches = stand_in(tmp_path)  # sprint 722: a launch of the language child is a computation
    monkeypatch.setattr(language_child, "child_command", launches.command)
    call("GET", base + f"/api/session/{sid}/language")
    call("GET", base + f"/api/session/{sid}/language")
    assert len(launches.pids()) == 1
    call("POST", base + f"/api/session/{sid}/turn", {"text": "two"}, timeout=60)
    call("GET", base + f"/api/session/{sid}/language")
    assert len(launches.pids()) == 2


def test_a_session_before_its_first_turn_and_an_unknown_one(app: server.App, base: str) -> None:
    _s, body = call("POST", base + "/api/session", {"driver": "deterministic"})
    sid = body["session_id"]
    status, body = call("GET", base + f"/api/session/{sid}/language")
    assert status == 200 and body["lines"] == []
    status, _ = call("GET", base + "/api/session/s_nope/language")
    assert status == 404
