# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What the four CLI sign-in pty routes answer today (sprint 653; connection refactor stage 1).

Stage 6 moves sign-in to the service host and proves the move changed nothing. This file is that proof's
other half: it states each answer as `server.py` gives it now, errors included, so a moved route that
answers differently fails here. Nothing is asserted that the code does not do today.

The routes, all under `/api/cli/<name>/pty/`: POST `start` (spawn the CLI's `login_command` in a
pseudo-terminal, answer `{"sid", "cli"}`), GET `stream/<sid>` (Server-Sent Events: each `data:` frame holds
the child's new bytes in base64; a last `event: exit` frame holds `{"exit_code"}`), POST `stdin/<sid>`
(the body's bytes go to the pty), POST `close/<sid>` (kill the child, drop the session).
`web/reveal/transcript/AuthPromptCard.tsx` is the one caller: it reads `sid` from the start answer, decodes
each frame's base64, ends on the `exit` event, posts each key as a raw stdin body, and posts close when the
card goes.

The CLI is a script the test writes on PATH under the test's own name (`tests/fixtures/fake_cli.py` behind a
one-line wrapper), registered in `cli_adapters.KNOWN_CLI_ADAPTERS` for the test and put back after. A server trace
of each refusal (API_REFUSED, area `cli`) is pinned beside its answer, because the service host takes the
refusals over with the routes.
"""

from __future__ import annotations

import base64
import http.client
import json
import os
import re
import shlex
import sys
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import pytest

import server
from daemon.drivers import cli_adapters
from daemon.drivers import login
from _serving import serving
from signals_gen import ApiRefusedArea

FAKE_CLI = Path(__file__).parent / "fixtures" / "fake_cli.py"
TRACE = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"
CLI = ApiRefusedArea.CLI
BUFFER_BYTES = 512 * 1024
SID = re.compile(r"[0-9a-f]{32}")


def _exit(code: int) -> tuple[int | None, int]:
    """What the exit frame may hold for a child that ended with `code`: null, or the code.

    The server's drain thread (`_cli_pty_start._drain`) ends on the pty's end-of-file and records
    `proc.returncode`, which is None until something calls `proc.poll()`; the thread polls only after a
    read that returned bytes. A child that exits after its last write ends the thread before any poll, so
    the frame carries `{"exit_code":null}`: 30 of 30 probe runs of `exit3` on the macOS development
    machine, and every stream in this file. The code appears only when the thread polls in the instant
    between the child's exit and the end-of-file. Both answers are today's; a test of either alone would
    pass or fail by that instant. The card reads the field as `exit_code ?? null`, so both draw.
    """
    return (None, code)


# ---------------------------------------------------------------- the trace


def _mark() -> int:
    return len(TRACE.read_text().splitlines()) if TRACE.exists() else 0


def _refusals(mark: int) -> list[tuple[str, int]]:
    """Each API_REFUSED since `mark` as (area, status). The `cause` (handler and line) is not pinned."""
    records = [json.loads(x) for x in TRACE.read_text().splitlines()[mark:]]
    return [
        (r["payload"]["area"], r["payload"]["status"])
        for r in records
        if r["name"] == server.Signal.API_REFUSED
    ]


def _wait_for(condition: Callable[[], bool], what: str, seconds: float = 10.0) -> None:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.02)
    raise AssertionError(f"never happened: {what}")


# ----------------------------------------------------------------- the wire


def _connect(base: str) -> http.client.HTTPConnection:
    parts = urlparse(base)
    return http.client.HTTPConnection(parts.hostname, parts.port, timeout=15)


def _post(base: str, path: str, body: bytes = b"") -> tuple[int, Any]:
    """One POST with `body` sent raw, as the card sends a key; the answer parsed as JSON."""
    conn = _connect(base)
    try:
        conn.request("POST", path, body=body)
        resp = conn.getresponse()
        return resp.status, json.loads(resp.read())
    finally:
        conn.close()


class Stream:
    """One GET of a pty stream, read a frame at a time as the server sends them."""

    def __init__(self, base: str, cli: str, sid: str) -> None:
        self._conn = _connect(base)
        self._conn.request("GET", f"/api/cli/{cli}/pty/stream/{sid}")
        self._resp = self._conn.getresponse()
        self.status = self._resp.status
        self.headers = {k.lower(): v for k, v in self._resp.getheaders()}
        self.bytes = b""
        self.events: list[tuple[str, str]] = []  # (event name, data line), in arrival order

    def __enter__(self) -> Stream:
        return self

    def __exit__(self, *exc: object) -> None:
        self._conn.close()

    def refusal(self) -> Any:
        """The JSON body of a stream the server refused."""
        return json.loads(self._resp.read())

    def next_frame(self) -> bool:
        """Read one frame; False at the end of the response. Every frame ends in a blank line."""
        event, data = "message", None
        while True:
            line = self._resp.readline()
            if not line:
                assert data is None, "the response ended inside a frame"
                return False
            assert line.endswith(b"\n")
            text = line[:-1].decode()
            if text == "":
                break
            if text.startswith("event: "):
                event = text[len("event: ") :]
            else:
                assert text.startswith("data: "), text
                data = text[len("data: ") :]
        assert data is not None
        self.events.append((event, data))
        if event == "message":
            self.bytes += base64.b64decode(data, validate=True)
        return True

    def read_until_bytes(self, suffix: bytes) -> None:
        while not self.bytes.endswith(suffix):
            assert self.next_frame(), f"the stream ended before {suffix!r}; got {self.bytes!r}"

    def read_to_end(self) -> bytes:
        while self.next_frame():
            pass
        return self.bytes

    def exit_code(self) -> int | None:
        """The `exit` frame's code. The frame is the last one, and the only one of its event."""
        names = [name for name, _ in self.events]
        assert names[-1] == "exit"
        assert names.count("exit") == 1
        assert set(names[:-1]) <= {"message"}
        frame = json.loads(self.events[-1][1])
        assert set(frame) == {"exit_code"}
        code = frame["exit_code"]
        assert code is None or isinstance(code, int)
        return code  # type: ignore[no-any-return]


# ------------------------------------------------------------ the daemon, the CLIs


@pytest.fixture
def base(app: server.App) -> Iterator[str]:
    with serving(app) as url:
        yield url


@pytest.fixture(autouse=True)
def _reap(app: server.App) -> Iterator[None]:
    """A test that fails halfway leaves its children running; end them."""
    yield
    for sid in list(app.cli_pty_sessions):
        login._cli_pty_close(app, sid)


@pytest.fixture
def cli(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Callable[..., str]:
    """`cli(name, mode)` writes an executable `name` on PATH that runs `fake_cli.py` in `mode`, registers
    it as an adapter with that `login_command`, and returns the name."""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    monkeypatch.setenv("PATH", f"{bin_dir}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.delenv("NO_OPEN_BROWSER", raising=False)

    def register(name: str, mode: str = "echo") -> str:
        script = bin_dir / name
        script.write_text(
            f"#!/bin/sh\nexec {shlex.quote(sys.executable)} {shlex.quote(str(FAKE_CLI))} {mode}\n"
        )
        script.chmod(0o755)
        monkeypatch.setitem(cli_adapters.KNOWN_CLI_ADAPTERS, name, {"login_command": [name]})
        return name

    return register


def _start(base: str, name: str) -> str:
    status, body = _post(base, f"/api/cli/{name}/pty/start")
    assert status == 200, body
    return str(body["sid"])


# ------------------------------------------------------------------- start


def test_start_answers_a_new_session_id_and_the_cli_name(
    base: str, cli: Callable[..., str]
) -> None:
    name = cli("fake-login")
    status, first = _post(base, f"/api/cli/{name}/pty/start")
    assert status == 200
    assert set(first) == {"sid", "cli"}
    assert first["cli"] == name
    assert SID.fullmatch(first["sid"])
    # A second start is a second session: each walk has its own pty.
    status, second = _post(base, f"/api/cli/{name}/pty/start")
    assert status == 200
    assert SID.fullmatch(second["sid"]) and second["sid"] != first["sid"]


def test_start_refuses_a_cli_it_cannot_spawn(
    base: str, cli: Callable[..., str], monkeypatch: pytest.MonkeyPatch
) -> None:
    mark = _mark()
    monkeypatch.setitem(cli_adapters.KNOWN_CLI_ADAPTERS, "no-login", {"command": ["no-login"]})
    monkeypatch.setitem(
        cli_adapters.KNOWN_CLI_ADAPTERS, "no-binary", {"login_command": ["fake-login-not-on-path"]}
    )
    monkeypatch.setitem(
        cli_adapters.KNOWN_CLI_ADAPTERS, "shell-string", {"login_command": "claude auth login"}
    )
    cases = [
        ("not-a-cli", 400, {"error": "unknown cli 'not-a-cli'"}),
        ("no-login", 400, {"error": "cli 'no-login' has no login_command"}),
        ("no-binary", 404, {"error": "cli 'no-binary' binary not found"}),
        # A login_command that is not an argv list is a catalog fault: the do_POST boundary answers 500.
        (
            "shell-string",
            500,
            {"error": "TypeError: cli 'shell-string': login_command must be an argv list"},
        ),
    ]
    for name, code, answer in cases:
        assert _post(base, f"/api/cli/{name}/pty/start") == (code, answer), name
    assert _refusals(mark) == [(CLI, code) for _, code, _ in cases]


def test_start_gives_cursor_agent_a_flag_that_keeps_its_login_url_in_the_terminal(
    base: str, cli: Callable[..., str]
) -> None:
    # `NO_OPEN_BROWSER=1` is set for cursor-agent alone; every other CLI inherits the server's environment.
    for name, shown in (
        ("cursor-agent", b"NO_OPEN_BROWSER=1\r\n"),
        ("fake-login", b"NO_OPEN_BROWSER=unset\r\n"),
    ):
        cli(name, "env")
        sid = _start(base, name)
        with Stream(base, name, sid) as stream:
            assert stream.read_to_end() == shown, name
            assert stream.exit_code() in _exit(0)


# ------------------------------------------------------------------ stream


def test_stream_sends_the_childs_bytes_in_base64_then_one_exit_frame(
    base: str, cli: Callable[..., str]
) -> None:
    name = cli("fake-login", "exit3")
    sid = _start(base, name)
    with Stream(base, name, sid) as stream:
        assert stream.status == 200
        assert stream.headers["content-type"] == "text/event-stream"
        assert stream.headers["cache-control"] == "no-cache"
        assert stream.headers["x-accel-buffering"] == "no"
        # The pty turns the child's newline into a carriage return and a newline.
        assert stream.read_to_end() == b"login failed\r\n"
        assert stream.exit_code() in _exit(3)
        # The exit frame's data is the JSON text the server encodes, compact.
        assert stream.events[-1] in (("exit", '{"exit_code":null}'), ("exit", '{"exit_code":3}'))
        assert stream.events[0][0] == "message"


def test_a_stream_that_connects_after_the_exit_still_gets_the_backlog_and_the_exit(
    base: str, cli: Callable[..., str]
) -> None:
    name = cli("fake-login", "exit3")
    sid = _start(base, name)
    with Stream(base, name, sid) as first:
        first.read_to_end()
    with Stream(base, name, sid) as late:
        assert late.status == 200
        assert late.read_to_end() == b"login failed\r\n"
        assert late.exit_code() in _exit(3)


def test_a_finished_session_leaves_the_table_after_its_linger(
    base: str, cli: Callable[..., str], monkeypatch: pytest.MonkeyPatch
) -> None:
    mark = _mark()
    monkeypatch.setattr(login, "_CLI_PTY_LINGER_S", 0.2)
    name = cli("fake-login", "exit3")
    sid = _start(base, name)
    with Stream(base, name, sid) as stream:
        stream.read_to_end()

    def gone() -> bool:
        with Stream(base, name, sid) as again:
            if again.status == 200:
                again.read_to_end()
                return False
            assert again.refusal() == {"error": f"unknown pty session {sid!r} for cli {name!r}"}
            return True

    _wait_for(gone, "the finished session leaves the table")
    assert (CLI, 404) in _refusals(mark)


def test_the_buffer_keeps_the_last_512_kib_and_drops_the_front(
    base: str, cli: Callable[..., str]
) -> None:
    name = cli("fake-login", "flood")
    sid = _start(base, name)
    with Stream(base, name, sid) as watcher:
        # A reader that keeps up sees every byte; what it must see is the end and the exit.
        assert watcher.read_to_end().endswith(b"x" * 100 + b"END")
        assert watcher.exit_code() in _exit(0)
    with Stream(base, name, sid) as late:
        kept = late.read_to_end()
    assert len(kept) == BUFFER_BYTES
    assert kept == b"x" * (BUFFER_BYTES - 3) + b"END"


def test_stream_refuses_a_session_it_does_not_hold(base: str, cli: Callable[..., str]) -> None:
    mark = _mark()
    name = cli("fake-login", "exit3")
    other = cli("other-login", "exit3")
    sid = _start(base, name)
    with Stream(base, name, "0" * 32) as unknown:
        assert unknown.status == 404
        assert unknown.refusal() == {"error": f"unknown pty session {'0' * 32!r} for cli {name!r}"}
    # A session id belongs to the CLI that started it.
    with Stream(base, other, sid) as wrong:
        assert wrong.status == 404
        assert wrong.refusal() == {"error": f"unknown pty session {sid!r} for cli {other!r}"}
    assert _refusals(mark) == [(CLI, 404), (CLI, 404)]


# ------------------------------------------------------------------- stdin


def test_stdin_bytes_reach_the_child_and_its_answer_comes_back_on_the_stream(
    base: str, cli: Callable[..., str]
) -> None:
    name = cli("fake-login", "echo")
    sid = _start(base, name)
    with Stream(base, name, sid) as stream:
        stream.read_until_bytes(b"Enter code: ")
        # The body is raw bytes, as the card posts a key; the answer counts them.
        assert _post(base, f"/api/cli/{name}/pty/stdin/{sid}", b"abc\n") == (
            200,
            {"ok": True, "wrote": 4},
        )
        stream.read_to_end()
        # The pty's own echo of the typed line comes first, then the child's reply.
        assert stream.bytes == b"Enter code: abc\r\ngot: abc\r\n"
        assert stream.exit_code() in _exit(0)


def test_stdin_to_a_finished_session_is_answered_not_written(
    base: str, cli: Callable[..., str]
) -> None:
    name = cli("fake-login", "exit3")
    sid = _start(base, name)
    with Stream(base, name, sid) as stream:
        stream.read_to_end()
    # The session lingers after its exit, so the route finds it; the pty is closed, so nothing is written.
    assert _post(base, f"/api/cli/{name}/pty/stdin/{sid}", b"abc\n") == (
        200,
        {"ok": False, "wrote": 0},
    )


def test_stdin_refuses_a_session_it_does_not_hold(base: str, cli: Callable[..., str]) -> None:
    mark = _mark()
    name = cli("fake-login", "exit3")
    other = cli("other-login", "exit3")
    sid = _start(base, name)
    assert _post(base, f"/api/cli/{name}/pty/stdin/{'0' * 32}", b"x") == (
        404,
        {"error": f"unknown pty session {'0' * 32!r} for cli {name!r}"},
    )
    assert _post(base, f"/api/cli/{other}/pty/stdin/{sid}", b"x") == (
        404,
        {"error": f"unknown pty session {sid!r} for cli {other!r}"},
    )
    assert _refusals(mark) == [(CLI, 404), (CLI, 404)]


# ------------------------------------------------------------------- close


def test_close_kills_the_child_and_a_stream_already_open_sees_the_exit(
    base: str, cli: Callable[..., str]
) -> None:
    name = cli("fake-login", "wait")
    sid = _start(base, name)
    with Stream(base, name, sid) as stream:
        stream.read_until_bytes(b"waiting\r\n")
        assert _post(base, f"/api/cli/{name}/pty/close/{sid}") == (200, {"ok": True})
        stream.read_to_end()
        # SIGTERM to the child's process group: the exit code is the negated signal number.
        assert stream.exit_code() in _exit(-15)


def test_close_removes_the_session_so_every_route_then_refuses_it(
    base: str, cli: Callable[..., str]
) -> None:
    mark = _mark()
    name = cli("fake-login", "exit3")
    sid = _start(base, name)
    with Stream(base, name, sid) as stream:
        stream.read_to_end()
    # Closing a finished session within its linger answers ok, as the card's unmount does.
    assert _post(base, f"/api/cli/{name}/pty/close/{sid}") == (200, {"ok": True})
    gone = {"error": f"unknown pty session {sid!r} for cli {name!r}"}
    assert _post(base, f"/api/cli/{name}/pty/close/{sid}") == (404, gone)
    assert _post(base, f"/api/cli/{name}/pty/stdin/{sid}", b"x") == (404, gone)
    with Stream(base, name, sid) as stream:
        assert stream.status == 404
        assert stream.refusal() == gone
    assert _refusals(mark) == [(CLI, 404)] * 3


def test_close_refuses_a_session_it_does_not_hold(base: str, cli: Callable[..., str]) -> None:
    mark = _mark()
    name = cli("fake-login", "wait")
    other = cli("other-login", "wait")
    sid = _start(base, name)
    assert _post(base, f"/api/cli/{other}/pty/close/{sid}") == (
        404,
        {"error": f"unknown pty session {sid!r} for cli {other!r}"},
    )
    assert _post(base, f"/api/cli/{name}/pty/close/{'0' * 32}") == (
        404,
        {"error": f"unknown pty session {'0' * 32!r} for cli {name!r}"},
    )
    assert _refusals(mark) == [(CLI, 404), (CLI, 404)]
    # The refused closes left the real session running: it still waits, and its own close ends it.
    with Stream(base, name, sid) as stream:
        stream.read_until_bytes(b"waiting\r\n")
        assert _post(base, f"/api/cli/{name}/pty/close/{sid}") == (200, {"ok": True})
        stream.read_to_end()
        assert stream.exit_code() in _exit(-15)
