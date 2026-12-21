# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a turn answers to a body it cannot take, text by text, and which refusal comes first."""

from __future__ import annotations

import json
import os
import socket
import struct
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import pytest
from support.serving import call, serving
from signals_gen import Signal

import server

TRACE = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"
NO_TEXT = "POST /api/session/<id>/turn requires body {'text': '...'}"
BAD_RANGE = "context.parent_seq_range must be [lo, hi] with two integers"
BAD_KINDS = "context.kinds must be a list of strings"
NO_SKILL = "skill must be a non-empty string or absent"


@pytest.fixture
def turn(app: server.App, tmp_path: Path) -> Iterator[str]:
    with serving(app) as base:
        asked = {"driver": "deterministic", "workspace": str(tmp_path / "workspace")}
        created = call("POST", f"{base}/api/session", asked)[1]
        yield f"{base}/api/session/{created['session_id']}/turn"


@pytest.mark.parametrize(
    ("body", "refusal"),
    [
        ({}, NO_TEXT),
        ({"text": ""}, NO_TEXT),
        ({"context": 5}, NO_TEXT),
        ({"text": "a", "context": 5}, "context must be an object or absent"),
        ({"text": "a", "context": {}}, BAD_RANGE),
        ({"text": "a", "context": {"parent_seq_range": [1]}}, BAD_RANGE),
        ({"text": "a", "context": {"parent_seq_range": [1, "2"]}}, BAD_RANGE),
        ({"text": "a", "context": {"parent_seq_range": [1, 2], "kinds": "x"}}, BAD_KINDS),
        ({"text": "a", "context": {"parent_seq_range": [1, 2], "kinds": [1]}}, BAD_KINDS),
        ({"text": "a", "skill": ""}, NO_SKILL),
        ({"text": "a", "skill": 5}, NO_SKILL),
        ({"text": "a", "context": {}, "skill": ""}, BAD_RANGE),
        (
            {"text": "a", "skill": "two words"},
            "skill name 'two words' must be letters, digits, '-' or '_'",
        ),
        (
            {"text": "/a", "driver_command": True},
            "This driver has no slash commands (deterministic).",
        ),
        ({"text": "a", "skill": "", "driver_command": True}, NO_SKILL),
        ({"text": "a", "attachments": "x"}, "attachments must be a list or absent"),
    ],
)
def test_a_turn_names_what_it_cannot_take(turn: str, body: dict[str, Any], refusal: str) -> None:
    assert call("POST", turn, body) == (400, {"error": refusal})


def test_a_driver_command_begins_with_a_slash(app: server.App, turn: str) -> None:
    session_id = turn.split("/")[-2]
    app.sessions.manifest_edits.set_driver(session_id, "claude")
    asked = {"text": "a", "driver_command": True}
    assert call("POST", turn, asked) == (400, {"error": "a driver command starts with /"})


def _hang_up_in_the_body(turn: str) -> None:
    address = urlparse(turn)
    head = (
        f"POST {address.path} HTTP/1.1\r\nHost: {address.netloc}\r\n"
        "Content-Length: 100\r\nExpect: 100-continue\r\n\r\n"
    )
    with socket.create_connection((str(address.hostname), address.port), timeout=10) as client:
        client.sendall(head.encode())
        assert client.recv(64).startswith(b"HTTP/1.1 100 ")
        client.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))


def _traced_since(mark: int) -> list[tuple[str, dict[str, Any]]]:
    records = [json.loads(line) for line in TRACE.read_text().splitlines()[mark:]]
    names = (Signal.SERVER_FAULTED, Signal.API_REFUSED)
    return [(row["name"], row["payload"]) for row in records if row["name"] in names]


def test_a_body_that_cannot_be_read_is_a_fault_and_no_refusal(turn: str) -> None:
    mark = len(TRACE.read_text().splitlines())
    _hang_up_in_the_body(turn)
    deadline = time.monotonic() + 10
    while len(_traced_since(mark)) < 2 and time.monotonic() < deadline:
        time.sleep(0.02)
    [(fault, faulted), (answer, answered)] = _traced_since(mark)
    assert (fault, faulted["error_type"]) == (Signal.SERVER_FAULTED, "ConnectionResetError")
    assert (answer, answered["status"]) == (Signal.API_REFUSED, 500)
