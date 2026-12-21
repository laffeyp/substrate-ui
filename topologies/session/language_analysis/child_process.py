# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language view of a large record, computed in a process of its own.

`language_view` holds the interpreter for as long as a record is long. In a child process it leaves
the daemon's interpreter free, and the daemon's thread waits on a pipe. `LanguageChildren` is the
daemon's half: it starts a child, reads its answer, and ends it when the daemon stops or the request
is gone. `main` is the child's half: it writes the view as JSON, or says why there is none. The
child ends itself when its parent has ended.
"""

from __future__ import annotations

import contextlib
import os
import selectors
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any, cast

import msgspec
from msgspec import Struct
from substrate import CRCMismatchError, RecordGapError, SegmentDamagedError

from topologies.session.language_analysis.exceptions import (
    ChildAbandonedError,
    ChildDiedError,
    ChildrenStoppedError,
)
from topologies.session.language_analysis.view import language_view

LANGUAGE_IN_PROCESS_MAX_BYTES = 500_000

PROGRAM_ROOT = Path(__file__).resolve().parents[3]
MODULE_NAME = "topologies.session.language_analysis.child_process"

POLL_S = 0.25
PARENT_POLL_S = 0.5
CAUSE_LEVELS = 3
STDERR_TAIL_BYTES = 2000
STOP_SECONDS = 2.0

VIEW_EXIT = 0
FAILED_EXIT = 1
DAMAGED_EXIT = 2


class _Cause(Struct, frozen=True):
    type: str
    message: str


class _Damage(Struct, frozen=True):
    message: str
    segment: str = ""
    line: int | None = None
    expected_seq: int | None = None


def child_command(record_root: Path) -> list[str]:
    return [sys.executable, "-m", MODULE_NAME, str(record_root), str(os.getpid())]


def _holds_at_most(record_root: Path, limit: int) -> bool:
    total = 0
    for folder, _, files in os.walk(record_root):
        for name in files:
            total += os.stat(os.path.join(folder, name)).st_size
            if total > limit:
                return False
    return True


def _collect(proc: subprocess.Popen[bytes], abandoned: Callable[[], bool]) -> tuple[bytes, bytes]:
    stdout, stderr = bytearray(), bytearray()
    asked = time.monotonic()
    with selectors.DefaultSelector() as selector:
        selector.register(cast(Any, proc.stdout), selectors.EVENT_READ, stdout)
        selector.register(cast(Any, proc.stderr), selectors.EVENT_READ, stderr)
        while selector.get_map():
            for key, _ in selector.select(POLL_S):
                chunk = os.read(key.fd, 1 << 20)
                if chunk:
                    key.data.extend(chunk)
                else:
                    selector.unregister(key.fileobj)
            if time.monotonic() - asked >= POLL_S:
                asked = time.monotonic()
                if abandoned():
                    raise ChildAbandonedError("the request for the language view is gone")
    return bytes(stdout), bytes(stderr)


def _failure_of(causes: list[_Cause]) -> Exception:
    first, *below = [
        cast(Exception, type(cause.type, (Exception,), {})(cause.message)) for cause in causes
    ]
    raised = first
    for cause in below:
        raised.__cause__ = cause
        raised = cause
    return first


def _damage_of(error: RecordGapError | CRCMismatchError) -> _Damage:
    if not isinstance(error, SegmentDamagedError):
        return _Damage(str(error))
    return _Damage(str(error), error.segment, error.line, error.expected_seq)


def _error_of(damage: _Damage) -> CRCMismatchError:
    if damage.expected_seq is None:
        return CRCMismatchError(damage.message)
    return SegmentDamagedError(
        damage.message,
        frames=[],
        cut=0,
        segment=damage.segment,
        line=damage.line,
        expected_seq=damage.expected_seq,
    )


def _answer(code: int, stdout: bytes, stderr: bytes) -> dict[str, Any]:
    if code == VIEW_EXIT:
        return msgspec.json.decode(stdout, type=dict[str, Any])
    if code == DAMAGED_EXIT:
        raise _error_of(msgspec.json.decode(stdout, type=_Damage))
    if code == FAILED_EXIT:
        raise _failure_of(msgspec.json.decode(stdout, type=list[_Cause]))
    tail = stderr[-STDERR_TAIL_BYTES:].decode("utf-8", errors="replace").strip()
    raise ChildDiedError(f"the language child ended with code {code}: {tail}")


class LanguageChildren:
    def __init__(self, child_environment: Callable[[], dict[str, str]]) -> None:
        self._child_environment = child_environment
        self._lock = threading.Lock()
        self._running: set[subprocess.Popen[bytes]] = set()
        self._stopped = False

    def compute(self, record_root: Path, abandoned: Callable[[], bool]) -> dict[str, Any]:
        if _holds_at_most(record_root, LANGUAGE_IN_PROCESS_MAX_BYTES):
            return language_view(record_root)
        proc = self._start(record_root)
        try:
            stdout, stderr = _collect(proc, abandoned)
            code = proc.wait()
        finally:
            self._finish(proc)
        if code < 0 and self._stopped:
            raise ChildrenStoppedError("the daemon is stopping")
        return _answer(code, stdout, stderr)

    def stop_all(self) -> int:
        with self._lock:
            self._stopped = True
            started = list(self._running)
        for proc in started:
            if proc.poll() is None:
                proc.kill()
        for proc in started:
            with contextlib.suppress(subprocess.TimeoutExpired):
                proc.wait(timeout=STOP_SECONDS)
        return len(started)

    def _start(self, record_root: Path) -> subprocess.Popen[bytes]:
        with self._lock:
            if self._stopped:
                raise ChildrenStoppedError("the daemon is stopping")
            proc = subprocess.Popen(  # noqa: S603 — this daemon's own interpreter and this file
                child_command(record_root),
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=self._child_environment(),
                cwd=PROGRAM_ROOT,
            )
            self._running.add(proc)
        return proc

    def _finish(self, proc: subprocess.Popen[bytes]) -> None:
        if proc.poll() is None:
            proc.kill()
        proc.wait()
        for pipe in (proc.stdout, proc.stderr):
            if pipe is not None:
                pipe.close()
        with self._lock:
            self._running.discard(proc)


def _causes_of(error: BaseException) -> list[_Cause]:
    causes: list[_Cause] = []
    link: BaseException | None = error
    while link is not None and len(causes) < CAUSE_LEVELS:
        causes.append(_Cause(type(link).__name__, str(link)))
        link = link.__cause__
    return causes


def _end_with_parent(parent: int) -> None:

    def watch() -> None:
        while True:
            time.sleep(PARENT_POLL_S)
            if os.getppid() != parent:
                os._exit(1)

    threading.Thread(target=watch, daemon=True, name="parent-watch").start()


def main(argv: list[str]) -> int:
    record_root, parent = Path(argv[1]), int(argv[2])
    _end_with_parent(parent)
    answer = sys.stdout.buffer
    sys.stdout = sys.stderr
    try:
        body, code = msgspec.json.encode(language_view(record_root)), VIEW_EXIT
    except (RecordGapError, CRCMismatchError) as exc:
        body, code = msgspec.json.encode(_damage_of(exc)), DAMAGED_EXIT
    except Exception as exc:  # noqa: BLE001 — every failure is reported to the daemon, which answers it
        body, code = msgspec.json.encode(_causes_of(exc)), FAILED_EXIT
    answer.write(body)
    answer.flush()
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv))
