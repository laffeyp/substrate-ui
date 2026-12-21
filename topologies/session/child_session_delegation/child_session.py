# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Runs a task in a child session, which inherits its caller's settings and answers or fails.

The child stands in the catalog like any session, the task is its first turn, and a cancel of the
caller's tool interrupts it.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from substrate import describe_error, read_record
from topologies.session.session_inputs.interrupt import Interrupter
from topologies.session.session_records.session_record import turn_replies
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_records.run_lineage.run_record import RunRecord
from topologies.session.turn_execution.dispatcher import TurnDispatcher
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import DELEGATE_SLASH_SOURCE


@dataclass(frozen=True)
class ChildOutcome:
    session_id: str
    run_record: RunRecord | None
    answer: str | None = None
    error: str | None = None


def register_nothing(hook: Callable[[], None]) -> None:
    pass


def interrupt_hook(interrupter: Interrupter, session_id: str) -> Callable[[], None]:

    def stop() -> None:
        interrupter.interrupt(session_id, tier="hard")

    return stop


_FAILURE_CLASSES = {
    "no_final_answer": "no_answer",
    "session_create_failed": "create_failed",
    "turn_failed": "turn_failed",
}


def classify_failure(error: str | None) -> str:
    said = error or ""
    return next((name for mark, name in _FAILURE_CLASSES.items() if mark in said), "error")


def session_child(
    catalog: SessionCatalog,
    dispatcher: TurnDispatcher,
    interrupter: Interrupter,
    parent: SessionManifest,
    *,
    task: str,
    driver: str,
    workspace: str,
    workspace_shape: str,
    bundle: str | None,
    tools: tuple[str, ...] | None,
    name: str | None,
    timeout_seconds: float | None,
    register_cancel: Callable[[Callable[[], None]], None],
) -> ChildOutcome:
    session_id = f"s_{uuid.uuid4().hex[:24]}"
    try:
        manifest = catalog.create(
            session_id=session_id,
            name=name,
            driver=driver,
            workspace=workspace,
            workspace_shape=workspace_shape,
            bundle=bundle,
            seed="",
            role="default",
            tools=tools,
            parent=ParentLink(parent.session_id),
            driver_params=None,
            length=parent.length,
            tone=parent.tone,
            handoff=parent.handoff,
        )
    except Exception as exc:  # noqa: BLE001 — surfaced as this child's failure
        return ChildOutcome(session_id, None, error=f"session_create_failed: {describe_error(exc)}")

    register_cancel(interrupt_hook(interrupter, session_id))
    try:
        _final, record_root = dispatcher.turn_sync(
            session_id,
            UserMessage(
                text=task, turn_index=0, assembled_prompt="", slash_source=DELEGATE_SLASH_SOURCE
            ),
            timeout_seconds=timeout_seconds,
        )
    except Exception as exc:  # noqa: BLE001 — surfaced as this child's failure
        return ChildOutcome(
            session_id, manifest.run_record, error=f"turn_failed: {describe_error(exc)}"
        )
    finals = turn_replies(read_record(Path(record_root), resolve_blobs=True))
    if not finals:
        return ChildOutcome(session_id, manifest.run_record, error="no_final_answer")
    return ChildOutcome(session_id, manifest.run_record, answer=finals[-1][1])


__all__ = [
    "ChildOutcome",
    "classify_failure",
    "interrupt_hook",
    "register_nothing",
    "session_child",
]
