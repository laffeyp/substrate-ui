# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What `chat` prints of a turn: the last reply at the end of input and at `/exit`, the line for a
refused turn, and the limit on waiting for a stream that does not end."""

from __future__ import annotations

import builtins
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import pytest

from command_line import chat, daemon_client
from command_line.exceptions import DaemonError
from served_daemon import served_daemon

REPOSITORY = Path(__file__).resolve().parents[3]


def _run_chat_process(typed: str, workspace: Path) -> subprocess.CompletedProcess[str]:
    environment = {**os.environ, "PYTHONPATH": str(REPOSITORY)}
    return subprocess.run(
        [
            sys.executable,
            "-m",
            "command_line",
            "chat",
            "deterministic",
            "--workspace",
            str(workspace),
        ],
        input=typed,
        capture_output=True,
        text=True,
        timeout=60,
        cwd=REPOSITORY,
        env=environment,
        check=False,
    )


@pytest.fixture
def typed_hello(monkeypatch: pytest.MonkeyPatch) -> None:
    waiting = ["hello"]

    def read(_prompt: str) -> str:
        if not waiting:
            raise EOFError
        return waiting.pop()

    monkeypatch.setattr(builtins, "input", read)


@pytest.mark.timeout(120)
@pytest.mark.parametrize(
    "typed", ["hello there\n", "hello there\n/exit\n"], ids=["end-of-input", "exit"]
)
def test_piped_input_that_ends_at_once_prints_the_reply(tmp_path: Path, typed: str) -> None:
    with served_daemon(tmp_path / "sessions"):
        for _ in range(3):
            finished = _run_chat_process(typed, tmp_path)
            assert finished.returncode == 0
            assert "stub[" in finished.stdout


def test_turn_raises_for_a_refused_status(tmp_path: Path) -> None:
    with served_daemon(tmp_path / "sessions"):
        session = daemon_client.create_session(driver="deterministic", workspace=str(tmp_path))
        daemon_client.delete_session(session["session_id"])
        with pytest.raises(DaemonError) as raised:
            daemon_client.turn(session["session_id"], "hello", timeout=30.0)
    assert raised.value.status == 410
    assert raised.value.body["status"] == "ended"


def test_a_refused_turn_prints_its_status_and_error(
    tmp_path: Path, typed_hello: None, capsys: pytest.CaptureFixture[str]
) -> None:
    with served_daemon(tmp_path / "sessions"):
        session = daemon_client.create_session(driver="deterministic", workspace=str(tmp_path))
        daemon_client.delete_session(session["session_id"])
        chat.run_loop(session["session_id"], "deleted")
    assert "turn failed: HTTP 410" in capsys.readouterr().err


def _damage_line(record: Path, number: int) -> None:
    segment = next(record.glob("events-*.open.jsonl"))
    lines = segment.read_bytes().split(b"\n")
    damaged = bytearray(lines[number])
    damaged[len(damaged) // 2] ^= 1
    lines[number] = bytes(damaged)
    segment.write_bytes(b"\n".join(lines))


def test_a_turn_refused_for_a_damaged_record_prints_the_detail_in_words(
    tmp_path: Path, typed_hello: None, capsys: pytest.CaptureFixture[str]
) -> None:
    with served_daemon(tmp_path / "sessions"):
        session = daemon_client.create_session(driver="deterministic", workspace=str(tmp_path))
        daemon_client.turn(session["session_id"], "first", timeout=30.0)
        _damage_line(Path(session["record"]), 12)
        chat.run_loop(session["session_id"], "damaged")
    shown = capsys.readouterr().err
    assert "turn failed: HTTP 410: This session's record is damaged at seq 12." in shown
    assert "{" not in shown


@pytest.mark.timeout(30)
def test_the_loop_leaves_within_the_limit_when_the_stream_never_ends(
    tmp_path: Path, typed_hello: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: list[float] = []

    def leave_it_running(session_id: str, *, source: str) -> dict[str, Any]:
        asked.append(time.monotonic())
        return {}

    monkeypatch.setattr(daemon_client, "end_session", leave_it_running)
    monkeypatch.setattr(chat, "STREAM_DRAIN_SECONDS", 0.5)
    with served_daemon(tmp_path / "sessions"):
        session = daemon_client.create_session(driver="deterministic", workspace=str(tmp_path))
        daemon_client.turn(session["session_id"], "first", timeout=30.0)
        chat.run_loop(session["session_id"], "never-ends")
        waited = time.monotonic() - asked[0]
    assert 0.4 <= waited < 5
