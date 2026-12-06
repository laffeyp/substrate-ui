# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language view computed in a child process (sprint 722).

`language_view` reads a record whole and measures every text in it: 19 s on a 8.3 MB record, 128 to
235 s on real ones. Run in the daemon's interpreter it holds the interpreter lock for the length of
each long call, and every other request in every window slows with it (Python `threading`
documentation: the GIL lets one thread run Python code at a time). Run in a child process the daemon's
interpreter stays free; the daemon's thread waits on a pipe, which holds no lock.

Two halves live here. `LanguageChildren` is the daemon's: it starts the child with the interpreter
the daemon runs under (`sys.executable`; in the packaged app the bundled one, with the `PYTHONHOME`
`release_python_home` set aside), reads its answer without holding any lock, and kills it when the
daemon stops, when the request that started it is gone, or when the daemon's thread leaves the wait.
`main` is the child's entry: it loads the record, calls the same `language_view`, and writes the view
as JSON on stdout (exit 0) or the exception, with its causes, as JSON on stdout (exit 1).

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

from substrate_boundary import language_view, own_interpreter_env

# A record whose files hold this many bytes or fewer, blobs included, is computed in the daemon's own
# interpreter: `language_view` keeps the interpreter for about 14 ms at a time there (median of 5
# runs: 14.3 ms at 435,398 bytes, 11.3 ms at 195,290; 20 ms is crossed between 1,075,414 and
# 1,235,427). 500,000 keeps a margin under 20 ms: at 993,909 bytes a request waited up to 45.2 ms
# against a 54.1 ms limit. Starting a child costs about 0.4 s, against a computation of 0.4 s or more
# above this size. A larger record goes to a child. The bytes are the record's
# files all told, because the largest text in a record is a blob and the keyed size the cache uses
# (top-level files) stays near 86,000 for a record holding a million-character message that keeps the
# interpreter 28 ms. Table: `runs/packaged/sprint-722/threshold.py` and `threshold.json`.
LANGUAGE_IN_PROCESS_MAX_BYTES = 500_000

# How often the daemon's thread asks whether the request that started the child is still there, and
# how often the child asks whether the daemon is.
POLL_S = 0.25
PARENT_POLL_S = 0.5
# `describe_error` names an exception and two causes, no more (kernel `kernel/errors.py`).
CAUSE_LEVELS = 3
# The most of a child's stderr a failure report carries.
STDERR_TAIL_BYTES = 2000


class ChildAbandoned(Exception):  # noqa: N818 — a signal to the caller, not an error to report
    """The request that started the child is gone and no other waits on its answer; the child was
    killed."""


class ChildrenStopped(Exception):  # noqa: N818 — as above: the daemon is stopping
    """The daemon is stopping: no child is started, and a running one was killed."""


class ChildDied(Exception):
    """The child ended without an answer (a signal, a crash, an exit code other than 0 or 1)."""


def child_command(record_root: Path) -> list[str]:
    """The command that runs one computation: this file, under the daemon's own interpreter."""
    return [sys.executable, str(Path(__file__).resolve()), str(record_root), str(os.getpid())]


def _holds_at_most(record_root: Path, limit: int) -> bool:
    """Whether the files under `record_root`, blobs included, hold `limit` bytes or fewer. Stops
    counting once they pass it, so a large record costs a few stats, not one per blob."""
    total = 0
    for _folder, _names, files in os.walk(record_root):
        for name in files:
            total += os.stat(os.path.join(_folder, name)).st_size
            if total > limit:
                return False
    return True


def _collect(proc: subprocess.Popen[bytes], abandoned: Callable[[], bool]) -> tuple[bytes, bytes]:
    """Everything the child writes on stdout and stderr, read as it comes until both close. Every
    `POLL_S` the caller's `abandoned` is asked; a True ends the wait with `ChildAbandoned`."""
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
    """The exception the child reported, as one with the same class name, text and causes, so
    `describe_error` and `type(exc).__name__` read as they did in the daemon's own interpreter."""
    exc: BaseException | None = None
    for item in reversed(chain):
        made = cast(BaseException, type(item["type"], (Exception,), {})(item["message"]))
        made.__cause__ = exc
        exc = made
    assert exc is not None  # noqa: S101 — the child writes at least the exception itself
    return exc


def _answer(code: int, stdout: bytes, stderr: bytes) -> dict[str, Any]:
    """The child's view, or the exception it reported, raised; `ChildDied` when it gave neither."""
    if code == 0:
        return cast(dict[str, Any], msgspec.json.decode(stdout))
    if code == 1:
        raise _rebuild(msgspec.json.decode(stdout))
    tail = stderr[-STDERR_TAIL_BYTES:].decode("utf-8", errors="replace").strip()
    raise ChildDied(f"the language child ended with code {code}: {tail}")


class LanguageChildren:
    """The language computations this daemon has running, as child processes."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._running: set[subprocess.Popen[bytes]] = set()
        self._stopped = False

    def compute(self, record_root: Path, abandoned: Callable[[], bool]) -> dict[str, Any]:
        """The language view of `record_root`. A record of `LANGUAGE_IN_PROCESS_MAX_BYTES` or fewer
        (all its files) is computed here, in this interpreter. A larger one
        is computed by a child process: the calling thread waits on the child's pipes and holds no
        lock, `abandoned` is asked every `POLL_S`, and a True kills the child and raises
        `ChildAbandoned`. The child is gone when this returns or raises."""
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
        """The daemon is stopping: no child starts after this, and each running one is killed and
        reaped. Returns how many were running."""
        with self._lock:
            self._stopped = True
            running = list(self._running)
        for proc in running:
            if proc.poll() is None:
                proc.kill()
        for proc in running:
            try:
                proc.wait(timeout=2.0)
            except subprocess.TimeoutExpired:
                pass
        return len(running)

    def _start(self, record_root: Path) -> subprocess.Popen[bytes]:
        with self._lock:
            if self._stopped:
                raise ChildrenStopped("the daemon is stopping")
            proc = subprocess.Popen(  # noqa: S603 — this daemon's own interpreter and this file
                child_command(record_root),
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=own_interpreter_env(),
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
    """`exc` and its explicit causes, class name and text each, at most `CAUSE_LEVELS`."""
    out: list[dict[str, str]] = []
    link: BaseException | None = exc
    while link is not None and len(out) < CAUSE_LEVELS:
        out.append({"type": type(link).__name__, "message": str(link)})
        link = link.__cause__
    return out


def _end_with_parent(parent: int) -> None:
    """End this process once the process that started it is gone."""

    def watch() -> None:
        while True:
            time.sleep(PARENT_POLL_S)
            if os.getppid() != parent:
                os._exit(1)

    threading.Thread(target=watch, daemon=True, name="parent-watch").start()


def main(argv: list[str]) -> int:
    """The child: `argv` is the script, the record's folder and the parent's pid. Writes the view,
    or the exception and its causes, as JSON on stdout; anything else a library prints goes to
    stderr."""
    record_root, parent = Path(argv[1]), int(argv[2])
    _end_with_parent(parent)
    answer = sys.stdout.buffer
    sys.stdout = sys.stderr
    try:
        body, code = msgspec.json.encode(language_view(record_root)), 0
    except Exception as exc:  # noqa: BLE001 — every failure is reported to the daemon, which answers it
        body, code = msgspec.json.encode(_chain(exc)), 1
    answer.write(body)
    answer.flush()
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv))
