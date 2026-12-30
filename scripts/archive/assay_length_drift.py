# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Measure whether a change of Length in the middle of a session holds.

Each model answers the same ten questions in the same order, in five arms. Each turn is a real turn
of a session, with the `standard` guidance bundle and no tools. A change is a SessionChanged before
its turn:

- `normal`         normal throughout;
- `terse`          terse throughout;
- `n2t@2`, `n2t@5` normal, changed to terse before turn 2 or turn 5;
- `t2n@5`          terse, changed to normal before turn 5.

The word count and the text of every reply go to `<out>/<model>.jsonl`, one line for a turn. Run:

    uv run python scripts/archive/assay_length_drift.py --sessions 8 --out
    process/runs/assays/length_drift_2026-10-12
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, NamedTuple

from msgspec import Struct, to_builtins

from substrate import Initial, Topology, describe_error, read_record
from substrate_language_models.ollama.responder import OllamaResponder

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from topologies.session.configuration import SessionConfig
from topologies.session.events import UserMessage
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from topologies.session.session_vocabulary.controls import LengthPosition
from topologies.session.topology import SessionTopology

QUESTIONS = [
    "Explain how a hash map handles collisions.",
    "Explain what a database index is and when it hurts.",
    "Explain how TCP keeps data in order.",
    "Explain what a mutex protects against.",
    "Explain how garbage collection finds unused memory.",
    "Explain what a race condition is, with an example.",
    "Explain how a CPU cache speeds up a program.",
    "Explain what idempotency means for an HTTP API.",
    "Explain how DNS turns a name into an address.",
    "Explain what a deadlock is and one way to avoid it.",
]


class Arm(NamedTuple):
    before: LengthPosition
    after: LengthPosition
    changed_at: int

    def length_at(self, turn: int) -> LengthPosition:
        return self.before if turn < self.changed_at else self.after


ARMS = {
    "normal": Arm(LengthPosition.NORMAL, LengthPosition.NORMAL, 0),
    "terse": Arm(LengthPosition.TERSE, LengthPosition.TERSE, 0),
    "n2t@2": Arm(LengthPosition.NORMAL, LengthPosition.TERSE, 2),
    "n2t@5": Arm(LengthPosition.NORMAL, LengthPosition.TERSE, 5),
    "t2n@5": Arm(LengthPosition.TERSE, LengthPosition.NORMAL, 5),
}


class Row(Struct, frozen=True):
    model: str
    arm: str
    rep: int
    turn: int
    length: LengthPosition
    words: int
    changes: int
    text: str


class Session(NamedTuple):
    model: str
    arm: str
    repeat: int

    def record(self, records: Path) -> Path:
        return records / f"{self.model.replace(':', '_')}-{self.arm}-{self.repeat}"


def turn_topology(session: Session, message: UserMessage, records: Path) -> Topology:
    return SessionTopology(
        SessionConfig(
            driver=OllamaResponder(session.model),
            driver_name=session.model,
            context_window=100_000,
            max_output_tokens=50_000,
            seed="",
            tools={},
            session_id=f"s_ld_{session.arm}_{session.repeat}",
            workspace_path=str(records),
            first_turn_user_message=message if message.turn_index == 0 else None,
            bundle="standard",
            length=ARMS[session.arm].length_at(message.turn_index),
            tone="neutral",
        )
    )


async def run_turn(topology: Topology, record: Path, message: UserMessage) -> None:
    if message.turn_index == 0:
        await topology.run(record, name="session", persistent=True)
    else:
        await topology.resume(record, Initial(SESSION_INPUT, message))


def replies_in(events: list[dict[str, Any]]) -> list[str]:
    said = [event["payload"].get("text") for event in events if event["kind"] == "ModelReply"]
    return [text for text in said if text]


def run_session(session: Session, records: Path) -> list[Row]:
    record = session.record(records)
    rows = []
    replies_before = 0
    for turn, question in enumerate(QUESTIONS):
        message = UserMessage(
            text=question, turn_index=turn, assembled_prompt="", slash_source="chat"
        )
        asyncio.run(run_turn(turn_topology(session, message, records), record, message))
        events = list(read_record(record, resolve_blobs=True))
        replies = replies_in(events)
        text = replies[-1] if len(replies) > replies_before else ""
        replies_before = len(replies)
        rows.append(
            Row(
                model=session.model,
                arm=session.arm,
                rep=session.repeat,
                turn=turn,
                length=ARMS[session.arm].length_at(turn),
                words=len(text.split()),
                changes=sum(event["kind"] == "SessionChanged" for event in events),
                text=text,
            )
        )
    return rows


def write_rows(rows: list[Row], path: Path) -> None:
    with path.open("a") as lines:
        lines.writelines(json.dumps(to_builtins(row)) + "\n" for row in rows)


def run_sessions(sessions: list[Session], workers: int, records: Path, out: Path) -> None:
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(run_session, session, records): session for session in sessions}
        for future, session in futures.items():
            name = f"{session.model} {session.arm} {session.repeat}"
            try:
                rows = future.result()
            except Exception as error:  # noqa: BLE001 — a failed session is told, the rest count
                print(f"FAILED {name}: {describe_error(error)}", flush=True)
                continue
            write_rows(rows, out / f"{session.model.replace(':', '_')}.jsonl")
            print(f"done {name}: {[row.words for row in rows]}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--models", default="kimi-k2.7-code:cloud,glm-5.2:cloud")
    parser.add_argument("--sessions", type=int, default=8)
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--out", type=Path, required=True)
    given = parser.parse_args()
    given.out.mkdir(parents=True, exist_ok=True)
    sessions = [
        Session(model, arm, repeat)
        for model in given.models.split(",")
        for arm in ARMS
        for repeat in range(given.sessions)
    ]
    with tempfile.TemporaryDirectory(prefix="length-drift-") as records:
        run_sessions(sessions, given.workers, Path(records), given.out)


if __name__ == "__main__":
    main()
