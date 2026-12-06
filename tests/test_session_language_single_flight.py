# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 648: concurrent GET /api/session/<id>/language requests for one record size share one
`language_view` computation; an exception reaches every waiter and leaves no cache entry.

Sprint 722: the computation is a child process, so a launch of the child is the computation counted
(`_language_stand_in` records each launch, then runs the real child); the assertions are unchanged."""

from __future__ import annotations

import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

import language_child
import server
from _language_stand_in import stand_in
from _serving import call, serving

THREADS = 10
COMPUTE_SECONDS = 0.5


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


def _session_with_a_turn(base: str) -> str:
    _s, body = call("POST", base + "/api/session", {"driver": "deterministic"})
    sid = str(body["session_id"])
    call("POST", base + f"/api/session/{sid}/turn", {"text": "one"}, timeout=60)
    return sid


def _get_concurrently(url: str) -> list[tuple[int, Any]]:
    """`THREADS` GETs of `url` released together; their answers in start order."""
    answers: list[tuple[int, Any]] = [(0, None)] * THREADS
    start = threading.Barrier(THREADS)

    def one(i: int) -> None:
        start.wait()
        answers[i] = call("GET", url, timeout=60)

    threads = [threading.Thread(target=one, args=(i,)) for i in range(THREADS)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return answers


def test_ten_concurrent_requests_compute_the_view_once(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session_with_a_turn(base)
    launches = stand_in(tmp_path, delay=COMPUTE_SECONDS)
    monkeypatch.setattr(language_child, "child_command", launches.command)
    answers = _get_concurrently(base + f"/api/session/{sid}/language")
    assert len(launches.pids()) == 1
    assert [status for status, _ in answers] == [200] * THREADS
    first = answers[0][1]
    assert first["last_seq"] > 0 and first["lines"]
    assert all(body == first for _, body in answers)
    # The one answer is the cached one: a later request computes nothing.
    assert call("GET", base + f"/api/session/{sid}/language") == (200, first)
    assert len(launches.pids()) == 1


def test_an_exception_reaches_every_waiter_and_leaves_no_cache_entry(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session_with_a_turn(base)
    launches = stand_in(
        tmp_path, delay=COMPUTE_SECONDS, raises='RuntimeError("planted language failure")'
    )
    real = language_child.child_command
    monkeypatch.setattr(language_child, "child_command", launches.command)
    answers = _get_concurrently(base + f"/api/session/{sid}/language")
    assert len(launches.pids()) == 1
    assert [status for status, _ in answers] == [500] * THREADS
    assert all("planted language failure" in str(body) for _, body in answers)
    assert sid not in app.language_cache
    # No entry and no flight left behind: the next request computes again and succeeds.
    monkeypatch.setattr(language_child, "child_command", real)
    status, body = call("GET", base + f"/api/session/{sid}/language")
    assert status == 200 and body["last_seq"] > 0
    assert app.language_cache[sid][1] == body
