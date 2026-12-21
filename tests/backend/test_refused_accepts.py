# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the server says when it must refuse a connection: one line for a run of refusals, and
another for a new run after a success. One test gives the listener its errors; the other starts a
server with a limit of 128 open files and holds 200 connections."""

from __future__ import annotations

import contextlib
import errno
import os
import re
import resource
import socket
import socketserver
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import NoReturn

import pytest
import server
from support.file_routes import wait_for
from support.serving import call

REPOSITORY = Path(__file__).resolve().parents[2]
SOFT_LIMIT = 128
HELD = 200
LAUNCHER = """\
import sys
sys.path.insert(0, {repository!r})
import server
server.raise_open_file_limit = lambda: "open-file limit: raise removed (planted)"
sys.argv = ["server.py", "--port", "0"]
server.main()
"""


def _failing_accept(code: int) -> Callable[[socketserver.TCPServer], NoReturn]:
    def get_request(_server: socketserver.TCPServer) -> NoReturn:
        raise OSError(code, os.strerror(code))

    return get_request


def _refuse_accepts(
    listener: server.AppHTTPServer, monkeypatch: pytest.MonkeyPatch, code: int, times: int
) -> None:
    with monkeypatch.context() as patch:
        patch.setattr(socketserver.TCPServer, "get_request", _failing_accept(code))
        for _ in range(times):
            with pytest.raises(OSError, match=os.strerror(code)):
                listener.get_request()


def _accept_once(listener: server.AppHTTPServer, monkeypatch: pytest.MonkeyPatch) -> None:
    with monkeypatch.context() as patch:
        patch.setattr(
            socketserver.TCPServer, "get_request", lambda _server: (object(), ("peer", 0))
        )
        listener.get_request()


def _line_count(printed: str) -> int:
    return len([line for line in printed.splitlines() if line.startswith("accept refused:")])


def test_a_run_of_refused_accepts_writes_one_line_and_a_new_run_after_a_success_writes_another(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch, app: server.App
) -> None:
    soft = resource.getrlimit(resource.RLIMIT_NOFILE)[0]
    listener = server.AppHTTPServer(("127.0.0.1", 0), app)
    try:
        _refuse_accepts(listener, monkeypatch, errno.EMFILE, 500)
        first = capsys.readouterr().out
        assert _line_count(first) == 1, first
        assert "EMFILE" in first and f"soft {soft}" in first, first

        _accept_once(listener, monkeypatch)
        _refuse_accepts(listener, monkeypatch, errno.ENFILE, 3)
        second = capsys.readouterr().out
        assert _line_count(second) == 1 and "ENFILE" in second, second

        _refuse_accepts(listener, monkeypatch, errno.ECONNABORTED, 1)
        assert capsys.readouterr().out == ""
    finally:
        listener.server_close()


class LimitedServer:
    def __init__(self, folder: Path) -> None:
        home = folder / "home"
        home.mkdir()
        launcher = folder / "launch.py"
        launcher.write_text(LAUNCHER.format(repository=str(REPOSITORY)))
        self._lines: list[str] = []
        self._process = subprocess.Popen(
            [
                "/bin/sh",
                "-c",
                f'ulimit -S -n {SOFT_LIMIT} && exec "$0" "$@"',
                sys.executable,
                str(launcher),
            ],
            cwd=folder,
            env={
                **os.environ,
                "SUBSTRATE_HOME": str(home),
                "SUBSTRATE_DAEMON_SOCK": str(folder / "d.sock"),
            },
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        self._reader = threading.Thread(target=self._read, daemon=True)
        self._reader.start()

    def _read(self) -> None:
        assert self._process.stdout is not None
        for line in self._process.stdout:
            self._lines.append(line.rstrip())

    def lines_from(self, opening: str) -> list[str]:
        return [line for line in list(self._lines) if line.startswith(opening)]

    def refusals(self) -> list[str]:
        return self.lines_from("accept refused:")

    def port(self) -> int:
        found = re.match(r"substrate-ui port=(\d+)", self.lines_from("substrate-ui port=")[0])
        assert found is not None
        return int(found.group(1))

    def answers(self) -> bool:
        try:
            status, _ = call("GET", f"http://127.0.0.1:{self.port()}/api/applications", timeout=3)
        except OSError:
            return False
        return status == 200

    def stop(self) -> None:
        if self._process.poll() is None:
            self._process.kill()
        self._process.wait(timeout=15)
        self._reader.join(timeout=5)


@pytest.fixture
def room_for_connections() -> Iterator[None]:
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    if soft < 1024:
        resource.setrlimit(resource.RLIMIT_NOFILE, (min(1024, hard), hard))
    yield
    resource.setrlimit(resource.RLIMIT_NOFILE, (soft, hard))


@pytest.fixture
def limited_server(tmp_path: Path) -> Iterator[LimitedServer]:
    started = LimitedServer(tmp_path)
    try:
        wait_for(lambda: bool(started.lines_from("substrate-ui port=")), "the port line", 60)
        wait_for(lambda: bool(started.lines_from("boot_scan:")), "the boot scan's end", 60)
        yield started
    finally:
        started.stop()


@contextlib.contextmanager
def _held_connections(port: int) -> Iterator[None]:
    held: list[socket.socket] = []
    try:
        for _ in range(HELD):
            held.append(socket.create_connection(("127.0.0.1", port), timeout=5))
        yield
    finally:
        for connection in held:
            connection.close()


@pytest.mark.usefixtures("room_for_connections")
def test_with_the_limit_forced_low_a_burst_of_refused_accepts_writes_exactly_one_line(
    limited_server: LimitedServer,
) -> None:
    port = limited_server.port()
    with _held_connections(port):
        wait_for(
            lambda: bool(limited_server.refusals()), "the daemon naming a refused accept", 15.0
        )
        time.sleep(1.5)
        burst = limited_server.refusals()
        assert len(burst) == 1, burst
        assert "EMFILE" in burst[0] and f"soft {SOFT_LIMIT}" in burst[0], burst[0]
    wait_for(limited_server.answers, "the daemon accepting again", 15.0)
    with _held_connections(port):
        wait_for(lambda: len(limited_server.refusals()) >= 2, "a second burst naming itself", 15.0)
        time.sleep(1.5)
        assert len(limited_server.refusals()) == 2, limited_server.refusals()
