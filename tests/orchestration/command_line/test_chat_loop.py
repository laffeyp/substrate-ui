# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The chat loop's stream: how a record line is drawn, and a reader thread that follows a running
daemon's events while a turn runs."""

from __future__ import annotations

import threading
import time
from pathlib import Path

import pytest

from served_daemon import served_daemon


def _capture_stdout_stderr(fn):
    import click

    from command_line import console as command_line_console

    stdout: list[str] = []
    stderr: list[str] = []
    orig_echo = click.echo
    orig_err = command_line_console.console.print

    def _cap_echo(msg, err=False, **kw):
        (stderr if err else stdout).append(str(msg))

    def _cap_err(msg, **kw):
        stderr.append(str(msg))

    click.echo = _cap_echo  # type: ignore[assignment]
    command_line_console.console.print = _cap_err  # type: ignore[method-assign]
    try:
        fn()
    finally:
        click.echo = orig_echo  # type: ignore[assignment]
        command_line_console.console.print = orig_err  # type: ignore[method-assign]
    return stdout, stderr


def test_render_stream_line_shapes() -> None:
    from command_line import chat_stream

    def _run() -> None:
        chat_stream.render_stream_line({"kind": "ModelReply", "payload": {"text": "hello"}})
        chat_stream.render_stream_line(
            {"kind": "ToolCall", "payload": {"tool": "read_file", "args": ["app.py"]}}
        )
        chat_stream.render_stream_line(
            {"kind": "ToolResult", "payload": {"ok": True, "output": "abcdef"}}
        )
        chat_stream.render_stream_line(
            {"kind": "ToolResult", "payload": {"ok": False, "error": "boom"}}
        )
        chat_stream.render_stream_line({"kind": "FinalAnswer", "payload": {"text": "42"}})
        chat_stream.render_stream_line(
            {"kind": "substrate.ProducerStarted", "payload": {"producer": {"kind": "model"}}}
        )

    stdout, stderr = _capture_stdout_stderr(_run)
    assert stdout == ["hello"]
    assert any("→ read_file" in line for line in stderr)
    assert any("'app.py'" in line for line in stderr)
    assert any("← ok (" in line and "bytes)" in line for line in stderr)
    assert any("← FAIL: boom" in line for line in stderr)
    joined = " ".join(stdout + stderr)
    assert "FinalAnswer" not in joined
    assert "substrate.ProducerStarted" not in joined


def test_render_stream_line_verbose_shows_substrate_events() -> None:
    from command_line import chat_stream

    def _run() -> None:
        chat_stream.render_stream_line(
            {"kind": "substrate.ProducerStarted", "payload": {}}, verbose=True
        )

    _stdout, stderr = _capture_stdout_stderr(_run)
    assert any("substrate.ProducerStarted" in line for line in stderr)


@pytest.mark.timeout(30)
def test_sse_stream_reads_turn_events_from_running_daemon(tmp_path: Path) -> None:
    from command_line import chat_stream, daemon_client

    with served_daemon(tmp_path):
        session = daemon_client.create_session(driver="deterministic", workspace=str(tmp_path))
        sid = session["session_id"]

        captured: list[str] = []
        import click as _click

        orig_echo = _click.echo

        def _cap(msg, err=False, **kw):
            captured.append(str(msg))

        _click.echo = _cap  # type: ignore[assignment]

        stop_event = threading.Event()
        stream_thread = threading.Thread(
            target=chat_stream.sse_stream, args=(sid, stop_event), daemon=True
        )
        stream_thread.start()

        time.sleep(0.3)

        try:
            result = daemon_client.turn(sid, "hello", timeout=30.0)
            assert result.get("status") in ("parked", "ended")

            for _ in range(50):
                if any(len(m) > 0 for m in captured):
                    break
                time.sleep(0.1)
        finally:
            stop_event.set()
            stream_thread.join(timeout=3)
            _click.echo = orig_echo  # type: ignore[assignment]

        assert captured, "SSE reader captured no ModelReply text"
