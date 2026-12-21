# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks, through the server and with nothing replaced, that an interrupt sent while a long session
is still loading ends the turn."""

from __future__ import annotations

import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import pytest
import server
from support.file_routes import open_session
from support.record_frames import frames_of_kind, read_frames
from support.serving import call

_WORDS = (
    "the window counts each turn before it sends the prompt and the record holds every event "
    "a session writes while the model reads files runs commands and replies to the person"
).split()


def _text(i: int, n: int) -> str:
    return " ".join(f"{_WORDS[(i + k) % len(_WORDS)]}{(i * 7 + k) % 101}" for k in range(n))


def _session_file(path: Path, turns: int) -> None:
    lines: list[dict[str, Any]] = [
        {"type": "system", "subtype": "compact_boundary", "content": "Conversation compacted"},
        {
            "type": "user",
            "isCompactSummary": True,
            "message": {"role": "user", "content": "SUMMARY: a long piece of work so far."},
        },
    ]
    for i in range(turns):
        lines += [
            {
                "type": "user",
                "message": {"role": "user", "content": f"message {i}: {_text(i, 30)}"},
            },
            {
                "type": "assistant",
                "message": {
                    "role": "assistant",
                    "content": [
                        {"type": "text", "text": f"Looking. {_text(i + 1, 10)}"},
                        {
                            "type": "tool_use",
                            "id": f"toolu_{i}",
                            "name": "Bash",
                            "input": {"command": f"grep -rn term{i} src"},
                        },
                    ],
                },
            },
            {
                "type": "user",
                "message": {
                    "role": "user",
                    "content": [
                        {
                            "type": "tool_result",
                            "tool_use_id": f"toolu_{i}",
                            "content": _text(i + 2, 60),
                        }
                    ],
                },
            },
            {
                "type": "assistant",
                "message": {
                    "role": "assistant",
                    "content": [{"type": "text", "text": f"reply {i}"}],
                },
            },
        ]
    path.write_text("\n".join(json.dumps(x) for x in lines) + "\n", encoding="utf-8")


def _open_long_session(base: str, tmp_path: Path) -> str:
    session_file = tmp_path / "long-session.jsonl"
    _session_file(session_file, turns=2500)
    workspace = tmp_path / "ws"
    workspace.mkdir()
    return open_session(
        base,
        workspace,
        make_repository=False,
        continue_from={"tool": "claude_code", "path": str(session_file)},
    )


def _status(session: str) -> str:
    return str(call("GET", session)[1].get("status"))


def _interrupt_while_running(session: str) -> tuple[Any, Any]:
    with ThreadPoolExecutor(max_workers=1) as threads:
        turn = threads.submit(call, "POST", session + "/turn", {"text": "second"}, timeout=240)
        deadline = time.monotonic() + 30
        while _status(session) != "running" and time.monotonic() < deadline:
            time.sleep(0.005)
        interrupt = call("POST", session + "/interrupt?max_wait_ms=60000", {}, timeout=90)
        return interrupt, turn.result(240)


def _frames_of_the_last_turn(record_root: Path) -> list[dict[str, Any]]:
    frames = read_frames(record_root)
    last = max(place for place, frame in enumerate(frames) if frame["kind"] == "UserMessage")
    return frames[last:]


def _assert_the_model_was_cancelled_while_it_loaded(frames: list[dict[str, Any]]) -> None:
    kinds = [frame["kind"] for frame in frames]
    cancelled = frames_of_kind(frames, "substrate.ProducerCancelled")
    assert len(cancelled) == 1, kinds
    model = cancelled[0]["payload"]["producer"]
    assert model["kind"] == "model"
    assert cancelled[0]["payload"]["caller"] == "daemon:interrupt-hard"
    started = next(
        place
        for place, frame in enumerate(frames)
        if frame["kind"] == "substrate.ProducerStarted"
        and frame["payload"]["producer"]["instance"] == model["instance"]
    )
    assert "PromptComposed" not in kinds[started : kinds.index("substrate.ProducerCancelled")]
    assert kinds[-2:] == ["Returned", "substrate.TerminationMatched"], kinds
    assert frames[-2]["payload"]["reason"] == "interrupted"


@pytest.mark.timeout(300)
def test_esc_while_a_long_session_loads(app: server.App, base: str, tmp_path: Path) -> None:
    session_id = _open_long_session(base, tmp_path)
    session = f"{base}/api/session/{session_id}"
    status, answer = call("POST", session + "/turn", {"text": "first"}, timeout=240)
    assert status == 200, answer
    record_root = Path(app.sessions.catalog.get(session_id).record_root)
    assert len(read_frames(record_root)) > 10_000

    (interrupt_status, interrupt), (turn_status, turn) = _interrupt_while_running(session)
    assert (interrupt_status, turn_status) == (200, 200), (interrupt, turn)
    assert interrupt["interrupted"] is True and interrupt["landed"] is True, interrupt
    _assert_the_model_was_cancelled_while_it_loaded(_frames_of_the_last_turn(record_root))
    assert _status(session) == "parked"

    status, answer = call("POST", session + "/turn", {"text": "third"}, timeout=240)
    assert status == 200, answer
    replies = frames_of_kind(read_frames(record_root), "ModelReply")
    assert replies[-1]["payload"]["turn_index"] == 2

    outcome = app.program_stop.end_all_runs()
    assert outcome.ended == 1 and outcome.busy == 0 and outcome.deferred == 0
