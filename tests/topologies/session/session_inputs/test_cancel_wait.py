# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A cancel and its landing: the interrupt, then a wait on the record from a cursor read before the
interrupt was sent. The record of 10,000 events is read once however long the wait."""

from __future__ import annotations

from substrate_language_models.model_call import ModelRequest, ModelResponse
from substrate import LiveRecord
import asyncio
import json
import threading
import time
from pathlib import Path
from typing import Any

import pytest
from topologies.session.session_inputs import cancel_wait
from topologies.session.session_inputs.cancel_wait import cancel_and_wait
from topologies.session.session_inputs.interrupt import PENDING_INTERRUPT
from topologies.session.session_management.session_creation.claude_code_transcript import (
    claude_code_continuation,
)
from topologies.session.session_management.sessions import Sessions
from topologies.session.events import UserMessage
from substrate import read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_testing import runtime_faults
from support.registry_build import build_registry
from topologies.session.session_management.session_catalog.manifest import SessionManifest

SESSION_ID = "s_00000000000000c1"
TURNS_IMPORTED = 5100
SOFT_SIGNAL = {"kind": "signal", "instance": "soft", "parent": None}
NEVER_LANDS = {"kind": "model", "instance": "01M000000000000000000NEVER", "parent": None}


class Slow(DeterministicResponder):
    slow = False

    async def respond(self, request: ModelRequest) -> ModelResponse:
        if self.slow:
            await asyncio.sleep(30)
        return await super().respond(request)


class Interrupted:
    def __init__(self, reference: dict[str, Any] | None) -> None:
        self.reference = reference
        self.calls: list[tuple[str, str, str | None]] = []

    def interrupt(
        self, session_id: str, *, tier: str = "hard", record_root: str | None = None
    ) -> dict[str, Any] | None:
        self.calls.append((session_id, tier, record_root))
        return self.reference


def _imported_session(tmp_path: Path, turns: int) -> Path:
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
                "message": {"role": "user", "content": f"message {i} " + "word " * 20},
            },
            {
                "type": "assistant",
                "message": {
                    "role": "assistant",
                    "content": [{"type": "text", "text": f"reply {i}"}],
                },
            },
        ]
    source = tmp_path / "long-session.jsonl"
    source.write_text("\n".join(json.dumps(line) for line in lines) + "\n", encoding="utf-8")
    target = tmp_path / "continued.json"
    target.write_text(json.dumps(claude_code_continuation(source)), encoding="utf-8")
    return target


def _session(tmp_path: Path, turns: int) -> tuple[Sessions, Slow, Path]:
    responder = Slow(seed=0)
    registry = build_registry(tmp_path, responder)
    manifest = registry.catalog.create(
        session_id=SESSION_ID,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        continued_session=str(_imported_session(tmp_path, turns)),
        make_repository=False,
    )
    _turn(registry, "first")
    return registry, responder, Path(manifest.record_root)


def _turn(registry: Sessions, text: str) -> None:
    def build(_manifest: SessionManifest, _root: Path) -> UserMessage:
        return UserMessage(
            text=text,
            turn_index=registry.turn_queue.next_turn_index(SESSION_ID),
            assembled_prompt=text,
            slash_source="user",
        )

    registry.dispatcher.turn_sync(SESSION_ID, resume_event_builder=build, timeout_seconds=60)


def _wait_for_a_model_step(registry: Sessions) -> None:
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        handle = registry.running_turns.get(SESSION_ID)
        if handle is not None and handle.runtime is not None:
            if "model" in handle.runtime.live_instances().values():
                return
        time.sleep(0.01)
    raise AssertionError("the model step never started")


def _spy_on_reads(monkeypatch: pytest.MonkeyPatch) -> tuple[list[int], list[int]]:
    seqs: list[int] = []
    polls: list[int] = []
    attach = cancel_wait.attach

    def spying(root: Path | str, **keywords: object) -> LiveRecord:
        follower = attach(root, **keywords)
        read_new = follower.read_new

        def counted() -> list[dict[str, Any]]:
            batch = read_new()
            polls.append(len(batch))
            seqs.extend(int(envelope["seq"]) for envelope in batch)
            return batch

        follower.read_new = counted
        return follower

    monkeypatch.setattr(cancel_wait, "attach", spying)
    return seqs, polls


@pytest.mark.timeout(120)
def test_a_cancel_that_lands_at_once_is_seen_and_not_waited_out(tmp_path: Path) -> None:
    registry, responder, record_root = _session(tmp_path, TURNS_IMPORTED)
    responder.slow = True
    turn = threading.Thread(target=lambda: _turn(registry, "second"))
    turn.start()
    _wait_for_a_model_step(registry)
    started = time.monotonic()
    outcome = cancel_and_wait(registry.interrupter, SESSION_ID, "hard", record_root, 20.0)
    elapsed = time.monotonic() - started
    turn.join(60)
    assert outcome.landed and not outcome.pending and not outcome.signal
    assert outcome.reference is not None and outcome.reference["kind"] == "model"
    assert elapsed < 5.0, f"waited {elapsed:.1f} s for a cancel already on the record"
    cancelled = [e for e in read_record(record_root) if e["kind"] == "substrate.ProducerCancelled"]
    assert [e["payload"]["producer"]["instance"] for e in cancelled] == [
        outcome.reference["instance"]
    ]


@pytest.mark.timeout(120)
def test_a_wait_reads_the_record_of_ten_thousand_events_once(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    registry, _, record_root = _session(tmp_path, TURNS_IMPORTED)
    assert sum(1 for _ in read_record(record_root)) > 10_000
    seqs, polls = _spy_on_reads(monkeypatch)
    outcome = cancel_and_wait(Interrupted(NEVER_LANDS), SESSION_ID, "hard", record_root, 1.0)  # type: ignore[arg-type]
    assert not outcome.landed and outcome.reference == NEVER_LANDS
    assert len(polls) >= 10, f"only {len(polls)} reads in a one second wait"
    assert len(seqs) == len(set(seqs)), "an envelope was read twice"
    assert sum(polls[1:]) == 0


@pytest.mark.timeout(120)
def test_an_interrupt_the_loop_cannot_take_yet_lands_as_a_cancel_after_the_request(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    registry, _, record_root = _session(tmp_path, 3)
    runtime_faults.hold_resumed_run_start(monkeypatch, 2.0)
    outcomes: list[Any] = []

    def esc() -> None:
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            handle = registry.running_turns.get(SESSION_ID)
            if handle is not None and handle.loop is not None:
                break
            time.sleep(0.01)
        time.sleep(0.3)
        outcomes.append(
            cancel_and_wait(registry.interrupter, SESSION_ID, "hard", record_root, 30.0)
        )

    canceller = threading.Thread(target=esc)
    canceller.start()
    _turn(registry, "second")
    canceller.join(30)
    (outcome,) = outcomes
    assert outcome.pending and outcome.landed and not outcome.signal
    assert outcome.reference == PENDING_INTERRUPT


def test_a_soft_interrupt_counts_as_landed_without_a_wait(tmp_path: Path) -> None:
    started = time.monotonic()
    outcome = cancel_and_wait(
        Interrupted(SOFT_SIGNAL),
        SESSION_ID,
        "soft",
        tmp_path / "record",
        5.0,  # type: ignore[arg-type]
    )
    assert outcome.landed and outcome.signal and not outcome.pending
    assert time.monotonic() - started < 1.0


def test_a_wait_of_zero_does_not_wait_and_does_not_land_a_model_cancel(tmp_path: Path) -> None:
    interrupted = Interrupted(NEVER_LANDS)
    started = time.monotonic()
    outcome = cancel_and_wait(interrupted, SESSION_ID, "hard", tmp_path / "record", 0.0)  # type: ignore[arg-type]
    assert not outcome.landed and outcome.reference == NEVER_LANDS
    assert time.monotonic() - started < 0.5
    signal = cancel_and_wait(Interrupted(SOFT_SIGNAL), SESSION_ID, "soft", tmp_path / "record", 0.0)  # type: ignore[arg-type]
    assert signal.landed and signal.signal


def test_nothing_to_interrupt_answers_without_a_wait(tmp_path: Path) -> None:
    started = time.monotonic()
    outcome = cancel_and_wait(Interrupted(None), SESSION_ID, "hard", tmp_path / "record", 5.0)  # type: ignore[arg-type]
    assert outcome.reference is None and not outcome.landed and not outcome.pending
    assert time.monotonic() - started < 1.0


def test_a_descent_names_the_record_root_to_the_interrupter(tmp_path: Path) -> None:
    interrupted = Interrupted(None)
    child = tmp_path / "child" / "record"
    cancel_and_wait(interrupted, SESSION_ID, "soft", child, 0.0, in_descent=True)  # type: ignore[arg-type]
    cancel_and_wait(interrupted, SESSION_ID, "hard", child, 0.0)  # type: ignore[arg-type]
    assert interrupted.calls == [(SESSION_ID, "soft", str(child)), (SESSION_ID, "hard", None)]
