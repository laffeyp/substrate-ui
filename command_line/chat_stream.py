# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's event stream on a terminal: how a record line is drawn and how the stream is read."""

from __future__ import annotations

import contextlib
import http.client
import json
import threading
from collections.abc import Callable, Iterable, Iterator
from typing import Any

import click

from command_line import daemon_client
from command_line.console import console
from command_line.exceptions import DaemonNotRunningError
from substrate import RUN_FINALISED
from topologies.session.events import ModelReply, ToolCall, ToolResult

READ_BYTES = 65536
DATA_FIELD = b"data: "


def _draw_reply(payload: dict[str, Any]) -> None:
    text = str(payload.get("text", ""))
    if text:
        click.echo(text)


def _draw_tool_call(payload: dict[str, Any]) -> None:
    given = payload.get("args", [])
    shown = ", ".join(repr(value) for value in given) if isinstance(given, list) else str(given)
    console.print(f"→ {payload.get('tool', '?')}({shown})")


def _draw_tool_result(payload: dict[str, Any]) -> None:
    if payload.get("ok", True):
        console.print(f"← ok ({len(json.dumps(payload.get('output', '')))} bytes)")
    else:
        console.print(f"← FAIL: {payload.get('error', 'unknown')}")


_DRAW: dict[str, Callable[[dict[str, Any]], None]] = {
    ModelReply.__name__: _draw_reply,
    ToolCall.__name__: _draw_tool_call,
    ToolResult.__name__: _draw_tool_result,
}


def render_stream_line(event: dict[str, Any], *, verbose: bool = False) -> None:
    kind = str(event.get("kind", ""))
    payload = event.get("payload") or {}
    if not isinstance(payload, dict):
        return
    if kind in _DRAW:
        _DRAW[kind](payload)
    elif verbose and kind.startswith("substrate."):
        console.print(f"[substrate] {kind}")


def _event_blocks(
    connection: http.client.HTTPConnection, session_id: str, stop_event: threading.Event
) -> Iterator[bytes]:
    waiting = b""
    try:
        connection.request("GET", f"/api/session/{session_id}/events?since_seq=-1")
        with connection.getresponse() as response:
            while not stop_event.is_set() and (chunk := response.read1(READ_BYTES)):
                *blocks, waiting = (waiting + chunk).split(b"\n\n")
                yield from blocks
    except (OSError, http.client.HTTPException):
        return


def _events(blocks: Iterable[bytes]) -> Iterator[dict[str, Any]]:
    for block in blocks:
        for line in block.splitlines():
            if not line.startswith(DATA_FIELD):
                continue
            try:
                event = json.loads(line.removeprefix(DATA_FIELD))
            except ValueError:
                continue
            yield event


def sse_stream(session_id: str, stop_event: threading.Event, *, verbose: bool = False) -> None:
    try:
        connection = daemon_client.connect(timeout=None)
    except DaemonNotRunningError:
        return
    with contextlib.closing(connection):
        for event in _events(_event_blocks(connection, session_id, stop_event)):
            render_stream_line(event, verbose=verbose)
            if event.get("kind") == RUN_FINALISED:
                stop_event.set()
                return
