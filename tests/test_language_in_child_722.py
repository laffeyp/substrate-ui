# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 722: the language view is computed in a child process.

What each test holds:
- the answer is the bytes the daemon's own interpreter gave (`msgspec.json.encode` of
  `language_view`), and a child failure answers what the in-process failure answered;
- the computation runs in another process, and a request for something else is not slowed while it
  runs (and the same check fails when the computation runs in the daemon's interpreter);
- the child ends when the daemon stops, when the request that started it hangs up with no other
  waiting, and not when another request still waits on it.
"""

from __future__ import annotations

import os
import socket
import struct
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import msgspec
import pytest

import server
from topologies.session.language_analysis import child_process
from topologies.session.language_analysis import views_cache
from backend import trace
from _language_stand_in import alive, busy_work, stand_in, wait_until
from _serving import call, call_raw, serving
from signals_gen import Signal
from topologies.session.language_analysis.view import language_view
from substrate_command_line.interpreter import own_interpreter_env

IDLE_SAMPLES = 40
SAMPLE_EVERY_S = 0.01
ALLOWED_SLOWDOWN_S = 0.05
SORTS = 2


SHIPPED_MAX_BYTES = child_process.LANGUAGE_IN_PROCESS_MAX_BYTES


@pytest.fixture(autouse=True)
def _compute_in_a_child(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(child_process, "LANGUAGE_IN_PROCESS_MAX_BYTES", 0)


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> Iterator[str]:
    app.install_registry(base=tmp_path)
    with serving(app) as url:
        yield url


def _session(base: str, turns: int = 1) -> str:
    _s, body = call("POST", base + "/api/session", {"driver": "deterministic"})
    sid = str(body["session_id"])
    for i in range(turns):
        call("POST", base + f"/api/session/{sid}/turn", {"text": f"message {i}"}, timeout=60)
    return sid


def _get_in_thread(url: str) -> tuple[threading.Thread, list[tuple[int, Any]]]:
    answer: list[tuple[int, Any]] = []
    thread = threading.Thread(target=lambda: answer.append(call("GET", url, timeout=120)))
    thread.start()
    return thread, answer


def test_the_answer_is_the_bytes_the_daemons_own_interpreter_gave(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base, turns=6)
    monkeypatch.chdir(tmp_path)
    manifest = app.sessions.catalog.get(sid) if app.sessions else None
    assert manifest is not None
    status, raw = call_raw("GET", base + f"/api/session/{sid}/language")
    assert status == 200
    assert raw == msgspec.json.encode(language_view(Path(manifest.record_root)))
    assert call_raw("GET", base + f"/api/session/{sid}/language") == (200, raw)


@pytest.mark.parametrize(
    ("raises", "answer", "error_type"),
    [
        ('RuntimeError("planted")', "RuntimeError: planted", "RuntimeError"),
        (
            'ValueError("outer") from KeyError("inner")',
            "ValueError: outer; caused by KeyError: 'inner'",
            "ValueError",
        ),
        ("OSError()", "OSError", "OSError"),
    ],
)
def test_a_failure_in_the_child_answers_what_the_same_failure_in_process_answered(
    app: server.App,
    base: str,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    raises: str,
    answer: str,
    error_type: str,
) -> None:
    sid = _session(base)
    failing = stand_in(tmp_path, raises=raises)
    monkeypatch.setattr(child_process, "child_command", failing.command)
    faults: list[dict[str, Any]] = []
    real_emit = trace.TRACE.emit

    def emit(tag: Signal, payload: dict[str, Any]) -> None:
        if tag == Signal.SERVER_FAULTED:
            faults.append(payload)
        real_emit(tag, payload)

    monkeypatch.setattr(trace.TRACE, "emit", emit)
    status, body = call("GET", base + f"/api/session/{sid}/language")
    assert (status, body) == (500, {"error": answer})
    assert faults == [{"area": "language", "error_type": error_type, "where": "_answer"}]
    assert call("GET", base + f"/api/session/{sid}/language") == (500, {"error": answer})
    assert len(failing.pids()) == 2


def test_a_child_that_ends_without_an_answer_is_a_500_that_says_so(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    monkeypatch.setattr(child_process, "child_command", stand_in(tmp_path, exit_code=3).command)
    status, body = call("GET", base + f"/api/session/{sid}/language")
    assert status == 500
    assert body["error"].startswith("ChildDiedError: the language child ended with code 3")


def _record_root(app: server.App, sid: str) -> Path:
    manifest = app.sessions.catalog.get(sid) if app.sessions else None
    assert manifest is not None
    return Path(manifest.record_root)


def _total_bytes(root: Path) -> int:
    return sum(f.stat().st_size for f in root.rglob("*") if f.is_file())


def test_a_record_at_or_under_the_threshold_is_computed_in_process_and_launches_no_child(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base, turns=2)
    root = _record_root(app, sid)
    assert _total_bytes(root) <= SHIPPED_MAX_BYTES
    launches = stand_in(tmp_path)
    monkeypatch.setattr(child_process, "child_command", launches.command)
    monkeypatch.setattr(child_process, "LANGUAGE_IN_PROCESS_MAX_BYTES", SHIPPED_MAX_BYTES)
    status, raw = call_raw("GET", base + f"/api/session/{sid}/language")
    assert status == 200 and raw == msgspec.json.encode(language_view(root))
    assert launches.pids() == []


def test_the_threshold_is_counted_in_all_the_records_bytes_and_a_record_at_it_stays_in_process(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    total = _total_bytes(_record_root(app, sid))
    launches = stand_in(tmp_path)
    monkeypatch.setattr(child_process, "child_command", launches.command)
    monkeypatch.setattr(child_process, "LANGUAGE_IN_PROCESS_MAX_BYTES", total)
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 200
    assert launches.pids() == []
    app.language_views = views_cache.LanguageViews(
        child_process.LanguageChildren(own_interpreter_env)
    )
    monkeypatch.setattr(child_process, "LANGUAGE_IN_PROCESS_MAX_BYTES", total - 1)
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 200
    assert len(launches.pids()) == 1


def test_a_record_over_the_threshold_launches_the_child_and_answers_the_same_bytes(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _s, body = call("POST", base + "/api/session", {"driver": "deterministic"})
    sid = str(body["session_id"])
    text = ("word " * 7).strip() + (" sentence of plain words." * 30_000)
    call("POST", base + f"/api/session/{sid}/turn", {"text": text}, timeout=120)
    root = _record_root(app, sid)
    assert _total_bytes(root) > SHIPPED_MAX_BYTES
    assert views_cache.record_bytes(root) < SHIPPED_MAX_BYTES
    launches = stand_in(tmp_path)
    monkeypatch.setattr(child_process, "child_command", launches.command)
    monkeypatch.setattr(child_process, "LANGUAGE_IN_PROCESS_MAX_BYTES", SHIPPED_MAX_BYTES)
    status, raw = call_raw("GET", base + f"/api/session/{sid}/language", timeout=120)
    assert status == 200 and raw == msgspec.json.encode(language_view(root))
    assert len(launches.pids()) == 1


def test_the_view_is_computed_by_another_process_that_is_gone_after(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    launches = stand_in(tmp_path)
    monkeypatch.setattr(child_process, "child_command", launches.command)
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 200
    (pid,) = launches.pids()
    assert pid != os.getpid()
    assert not alive(pid)


def _slowdown(base: str, sid: str) -> tuple[float, float, int]:
    url = base + f"/api/session/{sid}"

    def one() -> float:
        started = time.monotonic()
        time.sleep(SAMPLE_EVERY_S)
        assert call("GET", url)[0] == 200
        return time.monotonic() - started - SAMPLE_EVERY_S

    idle = max(one() for _ in range(IDLE_SAMPLES))
    thread, _answer = _get_in_thread(base + f"/api/session/{sid}/language")
    during = [one()]
    while thread.is_alive():
        during.append(one())
    thread.join()
    return idle, max(during), len(during)


def test_other_requests_are_not_slowed_while_a_view_is_computed(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    monkeypatch.setattr(child_process, "child_command", stand_in(tmp_path, sorts=SORTS).command)
    idle, during, sampled = _slowdown(base, sid)
    assert sampled >= 10, "the computation ended before the check could sample it"
    assert during <= idle + ALLOWED_SLOWDOWN_S, f"idle {idle:.3f} s, during {during:.3f} s"


class _InThisInterpreter:
    def view(self, record_root: Path, abandoned: Any, wait_seconds: float) -> dict[str, Any]:
        busy_work(SORTS)
        return language_view(record_root)  # type: ignore[no-any-return]

    def stop(self) -> int:
        return 0


def test_a_computation_in_the_daemons_interpreter_fails_the_latency_check(
    app: server.App, base: str
) -> None:
    sid = _session(base)
    app.language_views = _InThisInterpreter()  # type: ignore[assignment]
    idle, during, _sampled = _slowdown(base, sid)
    assert during > idle + ALLOWED_SLOWDOWN_S, f"idle {idle:.3f} s, during {during:.3f} s"


def test_stopping_the_daemon_kills_the_child_at_once(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    launches = stand_in(tmp_path, delay=60)
    monkeypatch.setattr(child_process, "child_command", launches.command)
    thread, answer = _get_in_thread(base + f"/api/session/{sid}/language")
    assert wait_until(lambda: bool(launches.pids()), 10)
    (pid,) = launches.pids()
    assert alive(pid)
    started = time.monotonic()
    app.program_stop.end_all_runs()
    elapsed = time.monotonic() - started
    assert elapsed < 3
    assert not alive(pid)
    thread.join(10)
    assert not thread.is_alive() and answer[0][0] == 500
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 500
    assert launches.pids() == [pid]


def _hold_open(base: str, path: str) -> socket.socket:
    parts = urlparse(base)
    sock = socket.create_connection((str(parts.hostname), int(parts.port or 80)))
    sock.sendall(f"GET {path} HTTP/1.1\r\nHost: {parts.netloc}\r\n\r\n".encode())
    return sock


def _hang_up(sock: socket.socket, reset: bool) -> None:
    if reset:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
    sock.close()


@pytest.mark.parametrize("reset", [False, True], ids=["closed", "reset"])
def test_a_request_that_hangs_up_with_no_other_waiting_ends_the_child(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, reset: bool
) -> None:
    sid = _session(base)
    slow = stand_in(tmp_path, delay=60)
    monkeypatch.setattr(child_process, "child_command", slow.command)
    sock = _hold_open(base, f"/api/session/{sid}/language")
    assert wait_until(lambda: bool(slow.pids()), 10)
    (pid,) = slow.pids()
    _hang_up(sock, reset)
    assert wait_until(lambda: not alive(pid), 5)
    fast = stand_in(tmp_path)
    monkeypatch.setattr(child_process, "child_command", fast.command)
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 200
    assert len(fast.pids()) == 1 and fast.pids() != [pid]


@pytest.mark.parametrize("reset", [False, True], ids=["closed", "reset"])
def test_the_child_goes_on_while_another_request_waits_on_it(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, reset: bool
) -> None:
    sid = _session(base)
    launches = stand_in(tmp_path, delay=3)
    monkeypatch.setattr(child_process, "child_command", launches.command)
    owner = _hold_open(base, f"/api/session/{sid}/language")
    assert wait_until(lambda: bool(launches.pids()), 10)
    (pid,) = launches.pids()
    joiner, answer = _get_in_thread(base + f"/api/session/{sid}/language")
    time.sleep(0.5)
    _hang_up(owner, reset)
    time.sleep(1.0)
    assert alive(pid)
    joiner.join(30)
    assert [status for status, _ in answer] == [200]
    assert launches.pids() == [pid]


def test_a_waiter_that_hangs_up_leaves_the_computation_to_the_request_that_started_it(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    launches = stand_in(tmp_path, delay=3)
    monkeypatch.setattr(child_process, "child_command", launches.command)
    owner, answer = _get_in_thread(base + f"/api/session/{sid}/language")
    assert wait_until(lambda: bool(launches.pids()), 10)
    waiter = _hold_open(base, f"/api/session/{sid}/language")
    time.sleep(0.5)
    waiter.close()
    owner.join(30)
    assert [status for status, _ in answer] == [200]
    assert len(launches.pids()) == 1
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 200
    assert len(launches.pids()) == 1
