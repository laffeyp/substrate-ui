# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A delegate child: a session in the catalog that inherits its caller's settings, runs its task as
its first turn, and answers or fails in one of four classes; the caller's cancel hook interrupts
it."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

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


def _iter_record(record_root: Path) -> Any:
    return list(read_record(record_root, resolve_blobs=True))


def classify_failure(error: Any) -> str:
    if not isinstance(error, str):
        return "error"
    if "no_final_answer" in error:
        return "no_answer"
    if "session_create_failed" in error:
        return "create_failed"
    if "turn_failed" in error:
        return "turn_failed"
    return "error"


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
    finals = turn_replies(_iter_record(Path(record_root)))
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
