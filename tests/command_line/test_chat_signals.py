# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The chat loop's signal handlers and `SUBSTRATE_SESSION`, driven against a daemon served in this
process. SIGINT during a turn posts an interrupt and an idle SIGINT only hints; end of input posts
`user_end`; SIGHUP leaves the session parked; the environment variable is set before every turn.
The signal tests send this process the real signal while the loop runs in the main thread."""

from __future__ import annotations

import builtins
import os
import signal
from collections.abc import Iterator
from pathlib import Path

import pytest
from click.testing import CliRunner

from command_line import daemon_client
from command_line.__main__ import main
from served_daemon import served_daemon


@pytest.fixture
def daemon(tmp_path: Path):
    with served_daemon(tmp_path) as (app, _base):
        yield app, tmp_path, daemon_client


def test_ctrl_d_ends_session(daemon) -> None:
    app, tmp_path, _daemon = daemon

    runner = CliRunner()
    result = runner.invoke(
        main,
        ["chat", "deterministic"],
        input="",
        catch_exceptions=False,
    )
    sid = result.output.splitlines()[0].strip()
    assert sid.startswith("s_")
    manifest = app.sessions.catalog.get(sid)
    assert manifest is not None
    assert manifest.status == "ended"


def test_substrate_session_env_set_after_first_turn(
    daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    app, tmp_path, _daemon = daemon
    monkeypatch.delenv("SUBSTRATE_SESSION", raising=False)

    runner = CliRunner()
    _result = runner.invoke(
        main,
        ["chat", "deterministic", "--name", "env-test-session"],
        input="say hi\n",
        catch_exceptions=False,
    )
    assert os.environ.get("SUBSTRATE_SESSION") == "env-test-session"
    monkeypatch.delenv("SUBSTRATE_SESSION", raising=False)


@pytest.fixture
def signal_handlers() -> Iterator[None]:
    before = {number: signal.getsignal(number) for number in (signal.SIGINT, signal.SIGHUP)}
    yield
    for number, handler in before.items():
        signal.signal(number, handler)


def _type(monkeypatch: pytest.MonkeyPatch, *steps: object) -> None:
    waiting = list(steps)

    def read(*_arguments: object) -> str:
        while waiting:
            step = waiting.pop(0)
            if isinstance(step, signal.Signals):
                os.kill(os.getpid(), step)
                continue
            return str(step)
        raise EOFError

    monkeypatch.setattr(builtins, "input", read)


def _interrupts(monkeypatch: pytest.MonkeyPatch, _daemon) -> list[str]:
    asked: list[str] = []
    real = _daemon.interrupt

    def interrupt(session_id: str, **options: object) -> dict:
        asked.append(session_id)
        return real(session_id, **options)

    monkeypatch.setattr(_daemon, "interrupt", interrupt)
    return asked


def _chat(name: str):
    return CliRunner().invoke(main, ["chat", "deterministic", "--name", name])


def test_sigint_during_a_turn_posts_an_interrupt(daemon, monkeypatch, signal_handlers) -> None:
    _app, _tmp_path, _daemon = daemon
    asked = _interrupts(monkeypatch, _daemon)
    real_turn = _daemon.turn

    def turn(*arguments: object, **options: object) -> dict:
        os.kill(os.getpid(), signal.SIGINT)
        return real_turn(*arguments, **options)

    monkeypatch.setattr(_daemon, "turn", turn)
    _type(monkeypatch, "say hi")
    result = _chat("interrupted-turn")
    assert asked == [result.output.splitlines()[0].strip()]


def test_sigint_between_turns_neither_interrupts_nor_ends(
    daemon, monkeypatch, signal_handlers
) -> None:
    app, _tmp_path, _daemon = daemon
    asked = _interrupts(monkeypatch, _daemon)
    _type(monkeypatch, signal.SIGINT, "say hi", signal.SIGHUP)
    result = _chat("idle-interrupt")
    assert asked == []
    assert app.sessions.catalog.get(result.output.splitlines()[0].strip()).status == "parked"


def test_sighup_exits_and_leaves_the_session_parked(daemon, monkeypatch, signal_handlers) -> None:
    app, _tmp_path, _daemon = daemon
    _type(monkeypatch, "say hi", signal.SIGHUP)
    result = _chat("hung-up")
    assert result.exit_code == 0
    assert app.sessions.catalog.get(result.output.splitlines()[0].strip()).status == "parked"
