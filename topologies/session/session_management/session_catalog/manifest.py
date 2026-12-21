# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session manifest: its fields, its dict form and the check of its controls."""

from __future__ import annotations

from enum import StrEnum
from pathlib import Path
from typing import Any

from msgspec import Struct

from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_records.run_lineage.run_record import RunRecord
from topologies.session.session_vocabulary.controls import Control
from topologies.session.session_vocabulary.controls import HandoffPosition
from topologies.session.session_vocabulary.controls import LengthPosition
from topologies.session.session_vocabulary.controls import TonePosition


class SessionStatus(StrEnum):
    RUNNING = "running"
    PARKED = "parked"
    INTERRUPTED = "interrupted"
    ENDED = "ended"


class WorkspaceShape(StrEnum):
    FLAT = "flat"
    WORKTREE = "worktree"
    ISOLATE = "isolate"


class SessionManifest(Struct, frozen=True):
    session_id: str
    name: str | None
    created_at: float
    driver: str
    workspace: str
    workspace_shape: str
    record_root: str
    status: SessionStatus
    bundle: str | None
    seed: str
    tools: tuple[str, ...] | None = None
    role: str = "default"
    per_turn: str = ""
    parent: ParentLink | None = None
    driver_params: dict[str, Any] | None = None
    length: str | None = None
    tone: str | None = None
    handoff: str | None = None
    continued_session: str | None = None
    language: bool = True

    @property
    def run_record(self) -> RunRecord:
        return RunRecord(record_root=Path(self.record_root), parent=self.parent)


def _check_position(control: Control, positions: type[StrEnum], given: str | None) -> None:
    if given is None:
        return
    try:
        positions(given)
    except ValueError as exc:
        raise ValueError(
            f"{control} must be one of {[position.value for position in positions]}; got {given!r}"
        ) from exc


def check_controls(length: str | None, tone: str | None, handoff: str | None = None) -> None:
    _check_position(Control.HANDOFF, HandoffPosition, handoff)
    _check_position(Control.LENGTH, LengthPosition, length)
    _check_position(Control.TONE, TonePosition, tone)


def manifest_to_dict(m: SessionManifest) -> dict[str, Any]:
    return {
        "session_id": m.session_id,
        "name": m.name,
        "created_at": m.created_at,
        "driver": m.driver,
        "workspace": m.workspace,
        "workspace_shape": m.workspace_shape,
        "record_root": m.record_root,
        "status": m.status,
        "bundle": m.bundle,
        "seed": m.seed,
        "tools": list(m.tools) if m.tools is not None else None,
        "role": m.role,
        "per_turn": m.per_turn,
        "composite_of": m.parent.session_id if m.parent is not None else None,
        "driver_params": dict(m.driver_params) if m.driver_params is not None else None,
        Control.LENGTH: m.length,
        Control.TONE: m.tone,
        Control.HANDOFF: m.handoff,
        "language": m.language,
        **({"continued_session": m.continued_session} if m.continued_session is not None else {}),
    }


def _status_of(raw: str) -> SessionStatus:
    try:
        return SessionStatus(raw)
    except ValueError as exc:
        raise ValueError(
            f"manifest status={raw!r} not in {sorted(SessionStatus)}; manifest is corrupt"
        ) from exc


def _tools_of(raw: object) -> tuple[str, ...] | None:
    if raw is None:
        return None
    if not isinstance(raw, (list, tuple)):
        raise ValueError(f"manifest tools={raw!r} must be a list of strings or absent")
    return tuple(str(tool) for tool in raw)


def _text_or_none(value: object) -> str | None:
    return None if value is None else str(value)


def manifest_from_dict(d: dict[str, Any]) -> SessionManifest:
    parent = d.get("composite_of")
    driver_params = d.get("driver_params")
    return SessionManifest(
        status=_status_of(str(d["status"])),
        tools=_tools_of(d.get("tools")),
        session_id=str(d["session_id"]),
        name=d.get("name"),
        created_at=float(d["created_at"]),
        driver=str(d["driver"]),
        workspace=str(d["workspace"]),
        workspace_shape=str(d["workspace_shape"]),
        record_root=str(d["record_root"]),
        bundle=d.get("bundle"),
        seed=str(d["seed"]),
        role=str(d.get("role") or "default"),
        per_turn=str(d.get("per_turn") or ""),
        parent=None if parent is None else ParentLink(parent),
        driver_params=None if driver_params is None else dict(driver_params),
        length=_text_or_none(d.get(Control.LENGTH)),
        tone=_text_or_none(d.get(Control.TONE)),
        handoff=_text_or_none(d.get(Control.HANDOFF)),
        language=bool(d.get("language", True)),
        continued_session=_text_or_none(d.get("continued_session")),
    )


def replace(m: SessionManifest, **changes: object) -> SessionManifest:
    unknown = sorted(set(changes) - set(m.__struct_fields__))
    if unknown:
        raise TypeError(f"a manifest has no field {', '.join(unknown)}")
    data = manifest_to_dict(m)
    if "parent" in changes:
        parent = changes.pop("parent")
        data["composite_of"] = parent.session_id if isinstance(parent, ParentLink) else None
    return manifest_from_dict({**data, **changes})
