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

from substrate import Runtime, read_record
from substrate.agents.deterministic_responder import DeterministicResponder
from orchestration.vocabulary.events import UserMessage
from orchestration.session.topology import session_topology
from orchestration.inputs.interrupt import PENDING_INTERRUPT
from orchestration.sessions import Sessions
from orchestration.registry.manifest import SessionManifest
from support.session_build import session_config
from support.turn_threads import plant_before_worker
from support.registry_build import make_registry

SID = "s_00000000000000d1"


def _session(tmp_path: Path) -> tuple[Sessions, SessionManifest]:
    def factory(manifest: SessionManifest, first_turn_user_message: Any = None) -> Any:
        return session_topology(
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
    bootstrap = Runtime._resume_bootstrap

    def slow_bootstrap(self: Runtime, reg_: Any, resume_event: Any) -> None:
        time.sleep(2.0)
        bootstrap(self, reg_, resume_event)

    monkeypatch.setattr(Runtime, "_resume_bootstrap", slow_bootstrap)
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
