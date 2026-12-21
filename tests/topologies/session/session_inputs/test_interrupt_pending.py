# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""K355: an interrupt the turn cannot take yet is kept, and says so.

`Interrupter.interrupt` answered None, "no turn in flight", while a turn was in flight: when
the turn's loop was busy (a bootstrap reading the record, 9.4 s on a 4 MB record) its one-second
wait ran out, and when the turn's worker had not yet made its loop the cancel was dropped. It now
answers `PENDING_INTERRUPT` and the cancel runs once the loop is free, ending the turn `Returned`
`interrupted` (K354).
"""

from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import Any

import pytest

from substrate import PRODUCER_CANCELLED, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_testing import runtime_faults
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from substrate_tools import Tool
from topologies.session.session_inputs.interrupt import PENDING_INTERRUPT, Interrupter
from topologies.session.turn_execution import threads
from topologies.session.turn_execution.handles import RunningTurns, TurnHandle
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from support.session_build import session_config
from support.turn_threads import plant_before_worker
from support.registry_build import make_registry
from substrate import Topology

SID = "s_00000000000000d1"


def _session(tmp_path: Path) -> tuple[Sessions, SessionManifest]:
    def factory(
        manifest: SessionManifest, first_turn_user_message: UserMessage | None = None
    ) -> Topology:
        return SessionTopology(
            config=session_config(
                driver=DeterministicResponder(seed=0),
                driver_context_tokens=100_000,
                seed="SEED",
                tools={},
                turn_max_steps=4,
                session_id=manifest.session_id,
                workspace_path=manifest.workspace,
                first_turn_user_message=first_turn_user_message,
            )
        )

    reg = make_registry(base=tmp_path / "sessions", session_topology_factory=factory)
    manifest = reg.catalog.create(
        session_id=SID,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="SEED",
        make_repository=False,
    )
    reg.dispatcher.turn_sync(SID, resume_event_builder=_message(reg, "first"))
    return reg, manifest


def _message(reg: Sessions, text: str) -> Any:
    def build(_m: SessionManifest, _root: Path) -> UserMessage:
        return UserMessage(
            text=text,
            turn_index=reg.turn_queue.next_turn_index(SID),
            assembled_prompt=text,
            slash_source="user",
        )

    return build


def _ended_interrupted(manifest: SessionManifest) -> bool:
    events = list(read_record(manifest.record_root))
    return [e["kind"] for e in events[-2:]] == ["Returned", "substrate.TerminationMatched"] and (
        events[-2]["payload"]["reason"] == "interrupted"
    )


def test_an_interrupt_while_the_loop_is_busy_is_pending_and_lands(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    reg, manifest = _session(tmp_path)
    runtime_faults.hold_resumed_run_start(monkeypatch, 2.0)
    answers: list[Any] = []

    def esc() -> None:
        for _ in range(300):
            handle = reg.running_turns.get(SID)
            if handle is not None and handle.loop is not None:
                break
            time.sleep(0.01)
        time.sleep(0.3)
        answers.append(reg.interrupter.interrupt(SID))

    t = threading.Thread(target=esc)
    t.start()
    reg.dispatcher.turn_sync(SID, resume_event_builder=_message(reg, "second"), timeout_seconds=30)
    t.join()
    assert answers == [PENDING_INTERRUPT]
    assert _ended_interrupted(manifest)


def test_an_interrupt_before_the_loop_exists_is_kept(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    reg, manifest = _session(tmp_path)
    answers: list[Any] = []
    plant_before_worker(monkeypatch, lambda: answers.append(reg.interrupter.interrupt(SID)))
    reg.dispatcher.turn_sync(SID, resume_event_builder=_message(reg, "second"), timeout_seconds=30)
    assert answers == [PENDING_INTERRUPT]
    assert _ended_interrupted(manifest)


def test_an_idle_session_still_has_nothing_to_interrupt(tmp_path: Path) -> None:
    reg, _manifest = _session(tmp_path)
    assert reg.interrupter.interrupt(SID) is None


class _HeldTool:
    def __init__(self) -> None:
        self.has_begun = threading.Event()
        self.may_end = threading.Event()

    def run(self, _arguments: list[Any], _context: object = None) -> str:
        self.has_begun.set()
        assert self.may_end.wait(30)
        return "held"


def test_a_soft_interrupt_of_a_tool_is_recorded_and_cancels_nothing(tmp_path: Path) -> None:
    held = _HeldTool()
    session = SessionTopology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            tools={"hold": Tool("hold", "hold()", True, held.run)},
            script=[("hold", [])],
            session_id=SID,
            workspace_path=str(tmp_path),
            first_turn_user_message=UserMessage(
                text="hold", turn_index=0, assembled_prompt="", slash_source="user"
            ),
        )
    )
    turns, handle, record = RunningTurns(), TurnHandle(), tmp_path / "record"
    turns.enter(SID, handle)
    worker = threading.Thread(
        target=lambda: threads.run_on_worker(
            lambda runtime: runtime.run(session),
            record,
            verb="run",
            timeout_seconds=60,
            handle_out=handle,
            on_pending_interrupt=lambda *_arguments: None,
        )
    )
    worker.start()
    try:
        assert held.has_begun.wait(30)
        answer = Interrupter(turns).interrupt(SID, tier="soft")
    finally:
        held.may_end.set()
        worker.join(60)

    events = list(read_record(record))
    assert answer == {"kind": "signal", "instance": "soft", "parent": None}
    (request,) = [event for event in events if event["kind"] == "InterruptRequested"]
    assert request["producer"]["kind"] == "session_input"
    assert request["payload"]["source"] == "daemon:interrupt-soft"
    assert PRODUCER_CANCELLED not in [event["kind"] for event in events]
