# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A delegate child: a session in the registry that inherits its caller's settings, runs its task as
its first turn, and answers or fails in one of four classes; the caller's cancel hook interrupts
it."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any

from substrate import describe_error, read_record
from orchestration.records.session_record import turn_replies
from orchestration.registry.manifest import SessionManifest
from orchestration.session.registry import SessionRegistry
from orchestration.vocabulary.events import UserMessage
from orchestration.vocabulary.kinds import DELEGATE_SLASH_SOURCE


def register_nothing(hook: Callable[[], None]) -> None:
    pass


def interrupter(registry: SessionRegistry, session_id: str) -> Callable[[], None]:

    def stop() -> None:
        registry.interrupt(session_id, tier="hard")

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
    registry: SessionRegistry,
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
) -> dict[str, Any]:
    session_id = f"s_{uuid.uuid4().hex[:24]}"
    try:
        manifest = registry.create(
            session_id=session_id,
            name=name,
            driver=driver,
            workspace=workspace,
            workspace_shape=workspace_shape,
            bundle=bundle,
            seed="",
            role="default",
            tools=tools,
            composite_of=parent.session_id,
            driver_params=None,
            length=parent.length,
            tone=parent.tone,
            handoff=parent.handoff,
        )
    except Exception as exc:  # noqa: BLE001 — surfaced as this child's failure
        return {
            "ok": False,
            "error": f"session_create_failed: {describe_error(exc)}",
            "session_id": session_id,
            "child_root": "",
        }

    register_cancel(interrupter(registry, session_id))
    try:
        _final, record_root = registry.turn_sync(
            session_id,
            UserMessage(
                text=task, turn_index=0, assembled_prompt="", slash_source=DELEGATE_SLASH_SOURCE
            ),
            timeout_seconds=timeout_seconds,
        )
    except Exception as exc:  # noqa: BLE001 — surfaced as this child's failure
        return {
            "ok": False,
            "error": f"turn_failed: {describe_error(exc)}",
            "session_id": session_id,
            "child_root": str(manifest.record_root),
        }
    finals = turn_replies(_iter_record(Path(record_root)))
    if not finals:
        return {
            "ok": False,
            "error": "no_final_answer",
            "session_id": session_id,
            "child_root": str(record_root),
        }
    return {
        "ok": True,
        "answer": finals[-1][1],
        "session_id": session_id,
        "child_root": str(record_root),
    }


__all__ = [
    "classify_failure",
    "interrupter",
    "register_nothing",
    "session_child",
]
