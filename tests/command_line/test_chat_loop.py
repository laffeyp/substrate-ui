# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The chat loop's stream: how a record line is drawn, and a reader thread that follows a running
daemon's events while a turn runs."""

from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import Any

import pytest

from command_line import chat_stream, daemon_client
from served_daemon import served_daemon


def test_a_reply_goes_to_standard_output(capsys: pytest.CaptureFixture[str]) -> None:
    chat_stream.render_stream_line({"kind": "ModelReply", "payload": {"text": "hello"}})

    assert capsys.readouterr() == ("hello\n", "")


@pytest.mark.parametrize(
    ("event", "line"),
    [
        (
            {"kind": "ToolCall", "payload": {"tool": "read_file", "args": ["app.py"]}},
            "→ read_file('app.py')\n",
        ),
        ({"kind": "ToolResult", "payload": {"ok": True, "output": "abcdef"}}, "← ok (8 bytes)\n"),
        ({"kind": "ToolResult", "payload": {"ok": False, "error": "boom"}}, "← FAIL: boom\n"),
    ],
    ids=["call", "result", "failure"],
)
def test_a_tools_work_goes_to_standard_error(
    event: dict[str, Any], line: str, capsys: pytest.CaptureFixture[str]
) -> None:
    chat_stream.render_stream_line(event)

    assert capsys.readouterr() == ("", line)


@pytest.mark.parametrize("kind", ["FinalAnswer", "substrate.ProducerStarted"])
def test_a_final_answer_and_the_lifecycle_are_not_drawn(
    kind: str, capsys: pytest.CaptureFixture[str]
) -> None:
    chat_stream.render_stream_line({"kind": kind, "payload": {"text": "42"}})

    assert capsys.readouterr() == ("", "")


def test_verbose_names_the_lifecycle_events(capsys: pytest.CaptureFixture[str]) -> None:
    chat_stream.render_stream_line(
        {"kind": "substrate.ProducerStarted", "payload": {}}, verbose=True
    )

    assert capsys.readouterr() == ("", "[substrate] substrate.ProducerStarted\n")


def _drawn_within(capsys: pytest.CaptureFixture[str], seconds: float) -> str:
    deadline = time.monotonic() + seconds
    drawn = ""
    while not drawn and time.monotonic() < deadline:
        drawn = capsys.readouterr().out
        time.sleep(0.05)
    return drawn


@pytest.mark.timeout(30)
def test_the_reply_of_a_running_turn_is_drawn_from_the_stream(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    stop_event = threading.Event()
    with served_daemon(tmp_path):
        session = daemon_client.create_session(driver="deterministic", workspace=str(tmp_path))
        session_id = session["session_id"]
        stream = threading.Thread(
            target=chat_stream.sse_stream, args=(session_id, stop_event), daemon=True
        )
        stream.start()
        time.sleep(0.3)
        try:
            outcome = daemon_client.turn(session_id, "hello", timeout=30.0)
            drawn = _drawn_within(capsys, 5.0)
        finally:
            stop_event.set()
            stream.join(timeout=3)

    assert outcome["status"] == "parked"
    assert "stub[" in drawn
