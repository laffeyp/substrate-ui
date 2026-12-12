# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 698: the daemon raises its open-file limit and refuses no connection at full load.

A process launchd starts has a soft limit of 256 (`launchctl limit maxfiles`). Every connection a
window host holds is a descriptor in the daemon, so 300 held at once need more than 256. The test
starts the real daemon as `ulimit -S -n 256` leaves it, holds 300 connections open against it and
sends a request on each. Planted: the same launch with `server.raise_open_file_limit` replaced by a
no-op (the raise removed), which must leave connections unanswered, so the test can fail.

The test process needs 300 descriptors of its own, so it raises its own soft limit for the run.
"""

from __future__ import annotations

import contextlib
import os
import re
import resource
import selectors
import socket
import subprocess
import sys
import time
from collections.abc import Iterator
from pathlib import Path

import pytest

import server
from daemon import process as daemon_process

REPO = Path(__file__).resolve().parent.parent
LAUNCHD_SOFT_LIMIT = 256
CONNECTIONS = 300
ANSWER_WITHIN_S = 8.0

# What `ulimit -S -n 256` then `server.main()` does, with or without the raise. The launcher prints
# the limit it started with, so the test reads the number the daemon began at from the daemon
# itself.
_LAUNCHER = """\
import resource, sys
sys.path.insert(0, {repo!r})
import server
print("launcher soft limit:", resource.getrlimit(resource.RLIMIT_NOFILE)[0], flush=True)
if {plant!r}:
    server.raise_open_file_limit = lambda: "open-file limit: raise removed (planted)"
# `socketserver` drops an `OSError` from `accept()` without a word (`_handle_request_noblock`: `except
# OSError: return`), so the plant's one observer names the first one, once: a line per failure would
# fill the pipe and block the daemon.
_accept = server.AppHTTPServer.get_request
_named = []
def _get_request_naming_the_error(self):
    try:
        return _accept(self)
    except OSError as exc:
        if not _named:
            _named.append(exc)
            print("accept failed:", repr(exc), flush=True)
        raise
server.AppHTTPServer.get_request = _get_request_naming_the_error
sys.argv = ["server.py", "--port", "0"]
server.main()
"""


@pytest.fixture
def test_process_limit() -> Iterator[None]:
    """Hold 300 client sockets here: lift this process's soft limit, put it back after."""
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    want = min(2048, hard)
    if soft < want:
        resource.setrlimit(resource.RLIMIT_NOFILE, (want, hard))
    try:
        yield
    finally:
        resource.setrlimit(resource.RLIMIT_NOFILE, (soft, hard))


class _Daemon:
    def __init__(self, tmp_path: Path, plant: bool) -> None:
        home = tmp_path / "home"
        home.mkdir()
        launcher = tmp_path / "launch.py"
        launcher.write_text(_LAUNCHER.format(repo=str(REPO), plant=plant))
        env = {
            **os.environ,
            "SUBSTRATE_HOME": str(home),
            "SUBSTRATE_DAEMON_SOCK": str(tmp_path / "d.sock"),
        }
        # `ulimit -S -n 256` in the shell that execs the daemon: soft 256 and the hard limit
        # untouched, the state launchd hands a process. sh's plain `ulimit -n` would lower the hard
        # limit too.
        self.proc = subprocess.Popen(
            [
                "/bin/sh",
                "-c",
                f'ulimit -S -n {LAUNCHD_SOFT_LIMIT} && exec "$0" "$@"',
                sys.executable,
                str(launcher),
            ],
            cwd=tmp_path,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        assert self.proc.stdout is not None
        self.lines: list[str] = []
        self.port = 0
        self.limit_line = ""
        self.rest = ""
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            line = self.proc.stdout.readline()
            if not line:
                break
            self.lines.append(line.rstrip())
            m = re.match(r"substrate-ui port=(\d+)", line)
            if m:
                self.port = int(m.group(1))
            if line.startswith("open-file limit:"):
                self.limit_line = line.rstrip()
                break
        assert self.port, f"the daemon never reported its port: {self.lines}"
        assert self.limit_line, f"the daemon never logged its open-file limit: {self.lines}"

    def started_at(self) -> int:
        """The soft limit the daemon process began with, as it printed it."""
        for line in self.lines:
            m = re.match(r"launcher soft limit: (\d+)", line)
            if m:
                return int(m.group(1))
        raise AssertionError(f"no launcher line in {self.lines}")

    def stop(self) -> None:
        # SIGKILL: a daemon at its descriptor limit cannot run its shutdown path. Everything it
        # wrote is already in the pipe (the launcher's observers flush).
        if self.proc.poll() is None:
            self.proc.kill()
        self.proc.wait(timeout=15)
        assert self.proc.stdout is not None
        self.rest = self.proc.stdout.read()  # what the daemon wrote after its limit line
        self.proc.stdout.close()


def _emfile_lines(daemon: _Daemon) -> list[str]:
    return [ln for ln in daemon.rest.splitlines() if "Too many open files" in ln]


def _hold_connections(port: int, count: int) -> tuple[int, int, list[str]]:
    """Open `count` connections to the daemon and keep them all open; send `GET /api/applications`
    on each; wait up to ANSWER_WITHIN_S for the answers. Returns (connected, answered with 200,
    error kinds)."""
    held: list[socket.socket] = []
    errors: list[str] = []
    try:
        for _ in range(count):
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            s.settimeout(5)
            try:
                s.connect(("127.0.0.1", port))
            except OSError as exc:
                errors.append(f"connect: {type(exc).__name__} {exc}")
                s.close()
                continue
            held.append(s)
        # The daemon answers 403 to a Host header that is not its own address.
        request = (
            f"GET /api/applications HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
            "Connection: keep-alive\r\n\r\n"
        ).encode()
        for s in held:
            s.sendall(request)
        sel = selectors.DefaultSelector()
        buffers: dict[socket.socket, bytes] = {}
        for s in held:
            s.setblocking(False)
            buffers[s] = b""
            sel.register(s, selectors.EVENT_READ)
        answered = 0
        done: set[socket.socket] = set()
        deadline = time.monotonic() + ANSWER_WITHIN_S
        while len(done) < len(held) and time.monotonic() < deadline:
            for key, _ in sel.select(timeout=0.2):
                s = key.fileobj
                assert isinstance(s, socket.socket)
                try:
                    chunk = s.recv(65536)
                except BlockingIOError:
                    continue
                except OSError as exc:
                    errors.append(f"recv: {type(exc).__name__} {exc}")
                    done.add(s)
                    sel.unregister(s)
                    continue
                if not chunk:
                    errors.append("recv: closed before an answer")
                    done.add(s)
                    sel.unregister(s)
                    continue
                buffers[s] += chunk
                if b"\r\n\r\n" in buffers[s]:
                    done.add(s)
                    sel.unregister(s)  # one answer per connection: later chunks are its body
                    if buffers[s].startswith(b"HTTP/1.1 200"):
                        answered += 1
        return len(held), answered, errors
    finally:
        for s in held:
            with contextlib.suppress(OSError):
                s.close()


def test_the_raise_is_a_function_of_the_limits_it_finds() -> None:
    """In this process, whatever it started with: the call never lowers the soft limit, never passes
    the cap, the hard limit or kern.maxfilesperproc, and its line names both limits."""
    before, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    try:
        line = server.raise_open_file_limit()
        after, _ = resource.getrlimit(resource.RLIMIT_NOFILE)
    finally:
        resource.setrlimit(resource.RLIMIT_NOFILE, (before, hard))
    assert after >= before
    ceilings = [daemon_process.OPEN_FILE_LIMIT_CAP]
    per_proc = daemon_process._kern_maxfilesperproc()
    if per_proc is not None:
        ceilings.append(per_proc)
    if hard != resource.RLIM_INFINITY:
        ceilings.append(hard)
    assert after <= max(before, min(ceilings))
    assert line.startswith("open-file limit:") and "hard" in line


def test_launched_at_256_the_daemon_raises_its_limit_and_answers_300_held_connections(
    tmp_path: Path, test_process_limit: None
) -> None:
    daemon = _Daemon(tmp_path, plant=False)
    try:
        started = daemon.started_at()
        connected, answered, errors = _hold_connections(daemon.port, CONNECTIONS)
        print(f"\nsoft limit before: {started}; daemon's line: {daemon.limit_line}")
        print(f"connections held: {connected}; answered 200: {answered}; errors: {errors[:3]}")
    finally:
        daemon.stop()
    assert started == LAUNCHD_SOFT_LIMIT
    m = re.match(r"open-file limit: soft (\d+) -> (\d+) ", daemon.limit_line)
    assert m, daemon.limit_line
    assert int(m.group(1)) == LAUNCHD_SOFT_LIMIT
    assert int(m.group(2)) == daemon_process.OPEN_FILE_LIMIT_CAP > CONNECTIONS
    assert (connected, answered) == (CONNECTIONS, CONNECTIONS), errors[:3]
    assert not _emfile_lines(daemon), daemon.rest[-600:]


def test_with_the_raise_removed_connections_go_unanswered(
    tmp_path: Path, test_process_limit: None
) -> None:
    daemon = _Daemon(tmp_path, plant=True)
    try:
        started = daemon.started_at()
        connected, answered, errors = _hold_connections(daemon.port, CONNECTIONS)
        print(f"\nsoft limit before: {started}; daemon's line: {daemon.limit_line}")
        print(f"connections held: {connected}; answered 200: {answered}; errors: {errors[:3]}")
    finally:
        daemon.stop()
    assert started == LAUNCHD_SOFT_LIMIT
    assert "planted" in daemon.limit_line
    emfile = _emfile_lines(daemon)
    print(f"daemon lines naming EMFILE: {len(emfile)}; first: {emfile[:1]}")
    assert emfile, f"the daemon never named EMFILE: {daemon.rest[-600:]}"
    assert answered < CONNECTIONS, (
        "300 connections all answered at a soft limit of 256: the test cannot fail"
    )
