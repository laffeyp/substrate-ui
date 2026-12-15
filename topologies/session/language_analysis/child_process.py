# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language view computed in a child process (sprint 722).

`language_view` reads a record whole and measures every text in it: 19 s on a 8.3 MB record, 128 to
235 s on real ones. Run in the daemon's interpreter it holds the interpreter lock for the length of
each long call, and every other request in every window slows with it (Python `threading`
documentation: the GIL lets one thread run Python code at a time). Run in a child process the
daemon's interpreter stays free; the daemon's thread waits on a pipe, which holds no lock.

Two halves live here. `LanguageChildren` is the daemon's: it starts the child as the module
`topologies.session.language_analysis.child_process` with the daemon's interpreter
(`sys.executable`;
in the packaged app the bundled one, whose environment the daemon hands in through
`child_environment`) and the program's root as its working directory, so the program's packages
import, reads its answer without holding any lock, and kills it when the daemon stops, when the
request that started it is gone, or when the daemon's thread leaves the wait. `main` is the child's
entry: it loads the record, calls the same `language_view`, and writes the view as JSON on stdout
(exit 0) or the exception, with its causes, as JSON on stdout (exit 1).

The child ends itself when its parent does (it polls `os.getppid`), so a daemon that exits with
`os._exit` or is killed leaves none behind.
"""

from __future__ import annotations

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
from substrate import CRCMismatchError, RecordGapError, SegmentDamagedError

from topologies.session.language_analysis.view import language_view

LANGUAGE_IN_PROCESS_MAX_BYTES = 500_000

PROGRAM_ROOT = Path(__file__).resolve().parents[3]
MODULE_NAME = "topologies.session.language_analysis.child_process"

POLL_S = 0.25
PARENT_POLL_S = 0.5
CAUSE_LEVELS = 3
STDERR_TAIL_BYTES = 2000
DAMAGED_EXIT = 2


class ChildAbandoned(Exception):  # noqa: N818 — a signal to the caller, not an error to report
    pass


class ChildrenStopped(Exception):  # noqa: N818 — as above: the daemon is stopping
    pass


class ChildDied(Exception):
    pass


def child_command(record_root: Path) -> list[str]:
    return [sys.executable, "-m", MODULE_NAME, str(record_root), str(os.getpid())]


def _holds_at_most(record_root: Path, limit: int) -> bool:
    total = 0
    for _folder, _names, files in os.walk(record_root):
        for name in files:
            total += os.stat(os.path.join(_folder, name)).st_size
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
                    raise ChildAbandoned("the request for the language view is gone")
    return bytes(stdout), bytes(stderr)


def _rebuild(chain: list[dict[str, str]]) -> BaseException:
    exc: BaseException | None = None
    for item in reversed(chain):
        made = cast(BaseException, type(item["type"], (Exception,), {})(item["message"]))
        made.__cause__ = exc
        exc = made
    assert exc is not None  # noqa: S101 — the child writes at least the exception itself
    return exc


def _damage_of(exc: BaseException) -> dict[str, Any]:
    return {
        "message": str(exc),
        "segment": getattr(exc, "segment", ""),
        "line": getattr(exc, "line", None),
        "expected_seq": getattr(exc, "expected_seq", None),
    }


def _rebuild_damage(said: dict[str, Any]) -> CRCMismatchError:
    if said["expected_seq"] is None:
        return CRCMismatchError(said["message"])
    return SegmentDamagedError(
        said["message"],
        frames=[],
        cut=0,
        segment=said["segment"],
        line=said["line"],
        expected_seq=said["expected_seq"],
    )


def _answer(code: int, stdout: bytes, stderr: bytes) -> dict[str, Any]:
    if code == 0:
        return cast(dict[str, Any], msgspec.json.decode(stdout))
    if code == DAMAGED_EXIT:
        raise _rebuild_damage(msgspec.json.decode(stdout))
    if code == 1:
        raise _rebuild(msgspec.json.decode(stdout))
    tail = stderr[-STDERR_TAIL_BYTES:].decode("utf-8", errors="replace").strip()
    raise ChildDied(f"the language child ended with code {code}: {tail}")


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
            raise ChildrenStopped("the daemon is stopping")
        return _answer(code, stdout, stderr)

    def stop_all(self) -> int:
        with self._lock:
            self._stopped = True
            started = list(self._running)
        for proc in started:
            if proc.poll() is None:
                proc.kill()
        for proc in started:
            try:
                proc.wait(timeout=2.0)
            except subprocess.TimeoutExpired:
                pass
        return len(started)

    def _start(self, record_root: Path) -> subprocess.Popen[bytes]:
        with self._lock:
            if self._stopped:
                raise ChildrenStopped("the daemon is stopping")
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


def _chain(exc: BaseException) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    link: BaseException | None = exc
    while link is not None and len(out) < CAUSE_LEVELS:
        out.append({"type": type(link).__name__, "message": str(link)})
        link = link.__cause__
    return out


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
        body, code = msgspec.json.encode(language_view(record_root)), 0
    except (RecordGapError, CRCMismatchError) as exc:
        body, code = msgspec.json.encode(_damage_of(exc)), DAMAGED_EXIT
    except Exception as exc:  # noqa: BLE001 — every failure is reported to the daemon, which answers it
        body, code = msgspec.json.encode(_chain(exc)), 1
    answer.write(body)
    answer.flush()
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv))
