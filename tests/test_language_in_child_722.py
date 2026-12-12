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

import language_child
import server
from daemon.sessions import language, lifecycle
from daemon import trace
from _language_stand_in import alive, busy_work, stand_in, wait_until
from _serving import call, call_raw, serving
from signals_gen import Signal
from substrate_boundary import language_view

IDLE_SAMPLES = 40
SAMPLE_EVERY_S = 0.01
# The bound the card names: another request answers within its idle time plus this.
ALLOWED_SLOWDOWN_S = 0.05
# Seconds of the stand-in's CPU work (two sorts of three million numbers, about 1.5 s) the latency
# tests compute for.
SORTS = 2


# The threshold as shipped, kept before the fixture below sets it to zero for the other tests.
SHIPPED_MAX_BYTES = language_child.LANGUAGE_IN_PROCESS_MAX_BYTES


@pytest.fixture(autouse=True)
def _compute_in_a_child(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every record is computed in a child unless a test sets the threshold itself."""
    monkeypatch.setattr(language_child, "LANGUAGE_IN_PROCESS_MAX_BYTES", 0)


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
    """GET `url` on a thread; the list holds its `(status, body)` once the thread ends."""
    answer: list[tuple[int, Any]] = []
    thread = threading.Thread(target=lambda: answer.append(call("GET", url, timeout=120)))
    thread.start()
    return thread, answer


# ---------------------------------------------------------------- the answer


def test_the_answer_is_the_bytes_the_daemons_own_interpreter_gave(
    app: server.App, base: str
) -> None:
    sid = _session(base, turns=6)
    manifest = app.registry.get(sid) if app.registry else None
    assert manifest is not None
    status, raw = call_raw("GET", base + f"/api/session/{sid}/language")
    assert status == 200
    assert raw == msgspec.json.encode(language_view(Path(manifest.record_root)))
    # The cached answer, served the second time, is the same bytes.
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
    monkeypatch.setattr(language_child, "child_command", stand_in(tmp_path, raises=raises).command)
    faults: list[dict[str, Any]] = []
    real_emit = trace.TRACE.emit

    def emit(tag: Signal, payload: dict[str, Any]) -> None:
        if tag == Signal.SERVER_FAULTED:
            faults.append(payload)
        real_emit(tag, payload)

    monkeypatch.setattr(trace.TRACE, "emit", emit)
    status, body = call("GET", base + f"/api/session/{sid}/language")
    assert (status, body) == (500, {"error": answer})
    assert faults == [{"area": "language", "error_type": error_type, "where": "session_language"}]
    assert sid not in app.language_cache


def test_a_child_that_ends_without_an_answer_is_a_500_that_says_so(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    monkeypatch.setattr(language_child, "child_command", stand_in(tmp_path, exit_code=3).command)
    status, body = call("GET", base + f"/api/session/{sid}/language")
    assert status == 500
    assert body["error"].startswith("ChildDied: the language child ended with code 3")


# ---------------------------------------------------------------- in process or in a child


def _record_root(app: server.App, sid: str) -> Path:
    manifest = app.registry.get(sid) if app.registry else None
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
    monkeypatch.setattr(language_child, "child_command", launches.command)
    monkeypatch.setattr(language_child, "LANGUAGE_IN_PROCESS_MAX_BYTES", SHIPPED_MAX_BYTES)
    status, raw = call_raw("GET", base + f"/api/session/{sid}/language")
    assert status == 200 and raw == msgspec.json.encode(language_view(root))
    assert launches.pids() == []


def test_the_threshold_is_counted_in_all_the_records_bytes_and_a_record_at_it_stays_in_process(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    total = _total_bytes(_record_root(app, sid))
    launches = stand_in(tmp_path)
    monkeypatch.setattr(language_child, "child_command", launches.command)
    monkeypatch.setattr(language_child, "LANGUAGE_IN_PROCESS_MAX_BYTES", total)
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 200
    assert launches.pids() == []
    app.language_cache.clear()
    monkeypatch.setattr(language_child, "LANGUAGE_IN_PROCESS_MAX_BYTES", total - 1)
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 200
    assert len(launches.pids()) == 1


def test_a_record_over_the_threshold_launches_the_child_and_answers_the_same_bytes(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _s, body = call("POST", base + "/api/session", {"driver": "deterministic"})
    sid = str(body["session_id"])
    # One message past the threshold: the text is a blob, so the record's top-level files stay
    # small (the size the cache keys on) while all its bytes pass the threshold.
    text = ("word " * 7).strip() + (" sentence of plain words." * 30_000)
    call("POST", base + f"/api/session/{sid}/turn", {"text": text}, timeout=120)
    root = _record_root(app, sid)
    assert _total_bytes(root) > SHIPPED_MAX_BYTES
    assert language._record_bytes(root) < SHIPPED_MAX_BYTES
    launches = stand_in(tmp_path)
    monkeypatch.setattr(language_child, "child_command", launches.command)
    monkeypatch.setattr(language_child, "LANGUAGE_IN_PROCESS_MAX_BYTES", SHIPPED_MAX_BYTES)
    status, raw = call_raw("GET", base + f"/api/session/{sid}/language", timeout=120)
    assert status == 200 and raw == msgspec.json.encode(language_view(root))
    assert len(launches.pids()) == 1


# ---------------------------------------------------------------- another process


def test_the_view_is_computed_by_another_process_that_is_gone_after(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    launches = stand_in(tmp_path)
    monkeypatch.setattr(language_child, "child_command", launches.command)
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 200
    (pid,) = launches.pids()
    assert pid != os.getpid()
    assert not alive(pid)


def _slowdown(base: str, sid: str) -> tuple[float, float, int]:
    """The slowest answer of a cheap request (`GET /api/session/<id>`) with nothing running, the
    slowest while the language view of `sid` is being computed, and how many it sampled then."""
    url = base + f"/api/session/{sid}"

    def one() -> float:
        # Paced: a tight loop of connects (thousands a second) fills the daemon's accept queue, and
        # the kernel's retransmit of a dropped connect adds a second to one sample whatever runs.
        # The clock starts before the pause: the daemon shares this interpreter, so a stall that
        # begins during the pause holds this thread past it, and the sample counts that wait.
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
    monkeypatch.setattr(language_child, "child_command", stand_in(tmp_path, sorts=SORTS).command)
    idle, during, sampled = _slowdown(base, sid)
    assert sampled >= 10, "the computation ended before the check could sample it"
    assert during <= idle + ALLOWED_SLOWDOWN_S, f"idle {idle:.3f} s, during {during:.3f} s"


class _InThisInterpreter:
    """A planted fault: the same work and the same view, computed by the daemon's own
    interpreter."""

    def compute(self, record_root: Path, abandoned: Any) -> dict[str, Any]:
        busy_work(SORTS)
        return language_view(record_root)  # type: ignore[no-any-return]

    def stop_all(self) -> int:
        return 0


def test_a_computation_in_the_daemons_interpreter_fails_the_latency_check(
    app: server.App, base: str
) -> None:
    sid = _session(base)
    app.language_children = _InThisInterpreter()  # type: ignore[assignment]
    idle, during, _sampled = _slowdown(base, sid)
    assert during > idle + ALLOWED_SLOWDOWN_S, f"idle {idle:.3f} s, during {during:.3f} s"


# ---------------------------------------------------------------- the child ends


def test_stopping_the_daemon_kills_the_child_at_once(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    launches = stand_in(tmp_path, delay=60)
    monkeypatch.setattr(language_child, "child_command", launches.command)
    thread, answer = _get_in_thread(base + f"/api/session/{sid}/language")
    assert wait_until(lambda: bool(launches.pids()), 10)
    (pid,) = launches.pids()
    assert alive(pid)
    started = time.monotonic()
    lifecycle.shutdown_all_sessions(app)
    elapsed = time.monotonic() - started
    assert elapsed < 3
    assert not alive(pid)
    thread.join(10)
    assert not thread.is_alive() and answer[0][0] == 500
    # Nothing starts once the daemon is stopping.
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 500
    assert launches.pids() == [pid]


def _hold_open(base: str, path: str) -> socket.socket:
    """Send `GET path` on a socket the caller closes when it chooses."""
    parts = urlparse(base)
    sock = socket.create_connection((str(parts.hostname), int(parts.port or 80)))
    sock.sendall(f"GET {path} HTTP/1.1\r\nHost: {parts.netloc}\r\n\r\n".encode())
    return sock


def _hang_up(sock: socket.socket, reset: bool) -> None:
    """End the client's side: an orderly close, or a reset (a zero linger time sends RST)."""
    if reset:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
    sock.close()


@pytest.mark.parametrize("reset", [False, True], ids=["closed", "reset"])
def test_a_request_that_hangs_up_with_no_other_waiting_ends_the_child(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, reset: bool
) -> None:
    sid = _session(base)
    slow = stand_in(tmp_path, delay=60)
    monkeypatch.setattr(language_child, "child_command", slow.command)
    sock = _hold_open(base, f"/api/session/{sid}/language")
    assert wait_until(lambda: bool(slow.pids()), 10)
    (pid,) = slow.pids()
    _hang_up(sock, reset)
    assert wait_until(lambda: not alive(pid), 5)
    # The flight is gone with it: the next request starts a computation of its own and answers.
    fast = stand_in(tmp_path)
    monkeypatch.setattr(language_child, "child_command", fast.command)
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 200
    assert len(fast.pids()) == 1 and fast.pids() != [pid]


@pytest.mark.parametrize("reset", [False, True], ids=["closed", "reset"])
def test_the_child_goes_on_while_another_request_waits_on_it(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, reset: bool
) -> None:
    sid = _session(base)
    launches = stand_in(tmp_path, delay=3)
    monkeypatch.setattr(language_child, "child_command", launches.command)
    owner = _hold_open(base, f"/api/session/{sid}/language")
    assert wait_until(lambda: bool(launches.pids()), 10)
    (pid,) = launches.pids()
    joiner, answer = _get_in_thread(base + f"/api/session/{sid}/language")
    time.sleep(0.5)  # the joiner is waiting on the flight the owner started
    _hang_up(owner, reset)
    time.sleep(1.0)  # four of the daemon's checks of the owner's socket
    assert alive(pid)
    joiner.join(30)
    assert [status for status, _ in answer] == [200]
    assert launches.pids() == [pid]


def test_a_waiter_that_hangs_up_leaves_the_computation_to_the_request_that_started_it(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _session(base)
    launches = stand_in(tmp_path, delay=3)
    monkeypatch.setattr(language_child, "child_command", launches.command)
    owner, answer = _get_in_thread(base + f"/api/session/{sid}/language")
    assert wait_until(lambda: bool(launches.pids()), 10)
    waiter = _hold_open(base, f"/api/session/{sid}/language")
    time.sleep(0.5)
    waiter.close()
    owner.join(30)
    assert [status for status, _ in answer] == [200]
    assert len(launches.pids()) == 1
    # The answer is cached for the next request.
    assert call("GET", base + f"/api/session/{sid}/language")[0] == 200
    assert len(launches.pids()) == 1
