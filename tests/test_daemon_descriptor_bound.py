# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 702: the daemon watches descriptors numbered above 1024, and names a refused accept.

`select.select` raises `ValueError` for a descriptor of `FD_SETSIZE` (1024) or more, and the daemon
called it on a pty master (`cli_pty_start._drain`) and on a watch stream's socket
(`session_files_watch`). Sprint 698 capped the open-file limit at 1024 to keep every descriptor
below the bound; sprint 702 waits on `selectors.DefaultSelector` (`kqueue` on macOS) and lifts the
cap to 10240.

The first two tests open 1150 filler descriptors, so every descriptor the daemon then makes is
numbered above 1100, and run the pty drain and a watch stream in this process. Each prints the
descriptor number it watched. Each fails on the `select.select` code: the drain ends at once with no
output, the watch stream ends before its first event.

The last two cover the accept path. `socketserver` swallows an `OSError` from `accept()`, so a
daemon at its open-file limit dropped connections in silence (sprint 698: 52 of 300). The listener
now writes one line to stdout for a run of refused accepts, naming the errno and the soft limit. The
unit test drives `get_request` with accepts that fail and succeed; the process test starts the
daemon with its soft limit forced to 128 and holds 200 connections open.
"""

from __future__ import annotations

import contextlib
import errno
import json
import os
import re
import resource
import shlex
import socket
import socketserver
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

import server
from daemon import waits
from daemon.drivers import cli_adapters
from daemon.drivers import login
from _serving import call, serving

REPO = Path(__file__).resolve().parent.parent
FAKE_CLI = Path(__file__).parent / "fixtures" / "fake_cli.py"
TRACE = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"
FILLERS = 1150
ABOVE = 1100


def _wait_for(condition: Callable[[], bool], what: str, seconds: float = 15.0) -> None:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.02)
    raise AssertionError(f"never happened: {what}")


@pytest.fixture
def fillers() -> Iterator[None]:
    """1150 open descriptors, so the next ones the process makes are numbered above 1100. The soft
    limit is lifted for the test and put back after."""
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    want = min(4096, hard)
    if soft < want:
        resource.setrlimit(resource.RLIMIT_NOFILE, (want, hard))
    held: list[int] = []
    try:
        held = [os.open(os.devnull, os.O_RDONLY) for _ in range(FILLERS)]
        assert max(held) >= ABOVE, f"the fillers reached descriptor {max(held)} only"
        yield
    finally:
        for fd in held:
            with contextlib.suppress(OSError):
                os.close(fd)
        resource.setrlimit(resource.RLIMIT_NOFILE, (soft, hard))


@pytest.fixture
def watched(monkeypatch: pytest.MonkeyPatch) -> list[int]:
    """The descriptor number of each object `readable_within` is asked about, in order."""
    numbers: list[int] = []
    real = waits.readable_within

    def record(fileobj: Any, timeout: float) -> bool:
        numbers.append(fileobj if isinstance(fileobj, int) else fileobj.fileno())
        return real(fileobj, timeout)

    monkeypatch.setattr(waits, "readable_within", record)
    return numbers


# ------------------------------------------------------------------ the pty drain


def test_a_pty_master_numbered_above_1100_is_drained_to_its_end(
    app: server.App,
    fillers: None,
    watched: list[int],
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    script = bin_dir / "descriptor-login"
    script.write_text(
        f"#!/bin/sh\nexec {shlex.quote(sys.executable)} {shlex.quote(str(FAKE_CLI))} echo\n"
    )
    script.chmod(0o755)
    monkeypatch.setenv("PATH", f"{bin_dir}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setitem(
        cli_adapters.KNOWN_CLI_ADAPTERS, "descriptor-login", {"login_command": ["descriptor-login"]}
    )
    sid = login.cli_pty_start(app, "descriptor-login")
    session = app.cli_pty_sessions[sid]
    try:
        master_fd = session["master_fd"]
        print(f"\npty master descriptor: {master_fd}")
        assert master_fd > ABOVE
        _wait_for(lambda: bytes(session["output_bytes"]).endswith(b"Enter code: "), "the prompt")
        assert login.cli_pty_write(app, sid, b"hello\n")
        _wait_for(lambda: session["closed"], "the drain reaching the child's end")
        output = bytes(session["output_bytes"])
        assert b"got: hello" in output, output
        print(f"descriptors watched: {sorted(set(watched))[:3]} ({len(watched)} waits)")
        assert watched and set(watched) == {master_fd}
    finally:
        login.cli_pty_close(app, sid)


# ------------------------------------------------------------------ the watch stream


def _workspace_session(base: str, ws: Path) -> str:
    status, body = call(
        "POST", base + "/api/session", {"driver": "deterministic", "workspace": str(ws)}
    )
    assert status == 200, body
    return str(body["session_id"])


def _trace_tags_since(mark: int) -> list[dict[str, Any]]:
    lines = TRACE.read_text().splitlines()[mark:] if TRACE.exists() else []
    return [json.loads(line) for line in lines]


def test_a_watch_stream_on_a_socket_numbered_above_1100_reports_changes_and_ends_on_hangup(
    app: server.App, fillers: None, watched: list[int], tmp_path: Path
) -> None:
    ws = tmp_path / "ws"
    ws.mkdir()
    (ws / "a.txt").write_text("a\n")
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        sid = _workspace_session(base, ws)
        mark = len(TRACE.read_text().splitlines()) if TRACE.exists() else 0
        host, port = base.removeprefix("http://").split(":")
        sock = socket.create_connection((host, int(port)), timeout=15)
        stream = sock.makefile("rb")
        try:
            print(f"\nclient socket descriptor: {sock.fileno()}")
            assert sock.fileno() > ABOVE
            sock.sendall(
                f"GET /api/session/{sid}/files/watch HTTP/1.1\r\nHost: {host}:{port}\r\n\r\n".encode()
            )
            assert stream.readline().startswith(b"HTTP/1.1 200")
            while stream.readline() not in (b"\r\n", b""):
                pass
            assert stream.readline() == b"event: ready\n"
            stream.readline()
            stream.readline()
            (ws / "b.txt").write_text("b\n")
            changes: list[dict[str, str]] = []
            while not any(c["path"] == "b.txt" for c in changes):
                line = stream.readline()
                assert line != b"", "the stream ended before the change was reported"
                if line.startswith(b"data: "):
                    changes += json.loads(line[len(b"data: ") :])["changes"]
            assert {"path": "b.txt", "change": "created"} in changes
        finally:
            # `makefile` holds a reference to the socket: it is closed only when both are.
            stream.close()
            sock.close()
        # The hang-up is seen through the selector: the server's socket turns readable with nothing
        # to read.
        _wait_for(
            lambda: any(
                r["name"] == server.Signal.FILES_WATCH_CLOSED and r["payload"]["session_id"] == sid
                for r in _trace_tags_since(mark)
            ),
            "the watch noticing the client hung up",
        )
    server_side = sorted(set(watched))
    print(f"descriptors watched: {server_side[:3]} ({len(watched)} waits)")
    assert watched and min(watched) > ABOVE


# ------------------------------------------------------------------ the refused accept


def _line_count(text: str) -> int:
    return len([ln for ln in text.splitlines() if ln.startswith("accept refused:")])


def test_a_run_of_refused_accepts_writes_one_line_and_a_new_run_after_a_success_writes_another(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch, app: server.App
) -> None:
    def refuse(code: int) -> Callable[[Any], Any]:
        def get_request(self: Any) -> Any:
            raise OSError(code, os.strerror(code))

        return get_request

    srv = server.AppHTTPServer(("127.0.0.1", 0), app)
    try:
        soft = resource.getrlimit(resource.RLIMIT_NOFILE)[0]
        with monkeypatch.context() as patch:
            patch.setattr(socketserver.TCPServer, "get_request", refuse(errno.EMFILE))
            for _ in range(500):
                with pytest.raises(OSError):
                    srv.get_request()
        first = capsys.readouterr().out
        assert _line_count(first) == 1, first
        assert "EMFILE" in first and f"soft {soft}" in first, first
        # An accept that succeeds ends the run; the next failure starts another, and ENFILE is named
        # too.
        with monkeypatch.context() as patch:
            patch.setattr(
                socketserver.TCPServer, "get_request", lambda self: (object(), ("peer", 0))
            )
            srv.get_request()
        with monkeypatch.context() as patch:
            patch.setattr(socketserver.TCPServer, "get_request", refuse(errno.ENFILE))
            for _ in range(3):
                with pytest.raises(OSError):
                    srv.get_request()
        second = capsys.readouterr().out
        assert _line_count(second) == 1 and "ENFILE" in second, second
        # An accept that fails for another reason (the client left) is not named, and still raises.
        with monkeypatch.context() as patch:
            patch.setattr(socketserver.TCPServer, "get_request", refuse(errno.ECONNABORTED))
            with pytest.raises(OSError):
                srv.get_request()
        assert capsys.readouterr().out == ""
    finally:
        srv.server_close()


SOFT_LIMIT = 128
HELD = 200

# The daemon with its soft limit set by the shell and the raise removed, so it runs at 128
# descriptors.
_LAUNCHER = """\
import sys
sys.path.insert(0, {repo!r})
import server
server.raise_open_file_limit = lambda: "open-file limit: raise removed (planted)"
sys.argv = ["server.py", "--port", "0"]
server.main()
"""


class _Daemon:
    """The daemon in a child process at `SOFT_LIMIT`; its stdout is read by a thread into
    `lines`."""

    def __init__(self, tmp_path: Path) -> None:
        home = tmp_path / "home"
        home.mkdir()
        launcher = tmp_path / "launch.py"
        launcher.write_text(_LAUNCHER.format(repo=str(REPO)))
        env = {
            **os.environ,
            "SUBSTRATE_HOME": str(home),
            "SUBSTRATE_DAEMON_SOCK": str(tmp_path / "d.sock"),
        }
        # `ulimit -S -n` in the shell that execs the daemon: soft limit lowered, the hard limit
        # untouched.
        self.proc = subprocess.Popen(
            [
                "/bin/sh",
                "-c",
                f'ulimit -S -n {SOFT_LIMIT} && exec "$0" "$@"',
                sys.executable,
                str(launcher),
            ],
            cwd=tmp_path,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        self.lines: list[str] = []
        self._reader = threading.Thread(target=self._read, daemon=True)
        self._reader.start()
        _wait_for(lambda: self.port() != 0, "the daemon's port line", 60)
        # The boot scan lists the store's directories on its own thread after the port line, and
        # each listing opens and closes a descriptor; a close during a burst lets one accept through
        # and starts a second run of refusals. The daemon touches no descriptor once it has printed.
        _wait_for(
            lambda: any(ln.startswith("boot_scan:") for ln in self.lines), "the boot scan's end", 60
        )

    def _read(self) -> None:
        assert self.proc.stdout is not None
        for line in self.proc.stdout:
            self.lines.append(line.rstrip())

    def port(self) -> int:
        for line in list(self.lines):
            m = re.match(r"substrate-ui port=(\d+)", line)
            if m:
                return int(m.group(1))
        return 0

    def refusals(self) -> list[str]:
        return [ln for ln in list(self.lines) if ln.startswith("accept refused:")]

    def stop(self) -> None:
        if self.proc.poll() is None:
            self.proc.kill()
        self.proc.wait(timeout=15)
        self._reader.join(timeout=5)


def _hold(port: int, count: int) -> list[socket.socket]:
    held: list[socket.socket] = []
    for _ in range(count):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(5)
        s.connect(("127.0.0.1", port))
        held.append(s)
    return held


def _release(held: list[socket.socket]) -> None:
    for s in held:
        with contextlib.suppress(OSError):
            s.close()
    held.clear()


def _answers(port: int) -> bool:
    try:
        status, _ = call("GET", f"http://127.0.0.1:{port}/api/applications", timeout=3)
    except OSError:
        return False
    return status == 200


def test_with_the_limit_forced_low_a_burst_of_refused_accepts_writes_exactly_one_line(
    tmp_path: Path,
) -> None:
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    if soft < 1024:
        resource.setrlimit(resource.RLIMIT_NOFILE, (min(1024, hard), hard))
    daemon = _Daemon(tmp_path)
    held: list[socket.socket] = []
    try:
        port = daemon.port()
        held = _hold(port, HELD)
        _wait_for(lambda: bool(daemon.refusals()), "the daemon naming a refused accept")
        time.sleep(1.5)  # the accept loop fails thousands of times a second while the limit holds
        burst = daemon.refusals()
        print(f"\nlines naming a refused accept after burst 1 of {HELD}: {burst}")
        assert len(burst) == 1, burst
        assert "EMFILE" in burst[0] and f"soft {SOFT_LIMIT}" in burst[0], burst[0]
        # Let the daemon's descriptors go, show it accepts again, then a second burst gets its own
        # line.
        _release(held)
        _wait_for(lambda: _answers(port), "the daemon accepting again")
        held = _hold(port, HELD)
        _wait_for(lambda: len(daemon.refusals()) >= 2, "a second burst naming itself")
        time.sleep(1.5)
        print(f"lines naming a refused accept after burst 2: {daemon.refusals()}")
        assert len(daemon.refusals()) == 2, daemon.refusals()
    finally:
        _release(held)
        daemon.stop()
        resource.setrlimit(resource.RLIMIT_NOFILE, (soft, hard))
