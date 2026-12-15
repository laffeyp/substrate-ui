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


def check_controls(length: str | None, tone: str | None, handoff: str | None = None) -> None:
    from topologies.session.session_vocabulary.controls import HandoffPosition
    from topologies.session.session_vocabulary.controls import LengthPosition
    from topologies.session.session_vocabulary.controls import TonePosition

    if handoff is not None:
        try:
            HandoffPosition(handoff)
        except ValueError as exc:
            raise ValueError(
                f"handoff must be one of {[p.value for p in HandoffPosition]}; got {handoff!r}"
            ) from exc

    if length is not None:
        try:
            LengthPosition(length)
        except ValueError as exc:
            raise ValueError(
                f"length must be one of {[p.value for p in LengthPosition]}; got {length!r}"
            ) from exc
    if tone is not None:
        try:
            TonePosition(tone)
        except ValueError as exc:
            raise ValueError(
                f"tone must be one of {[p.value for p in TonePosition]}; got {tone!r}"
            ) from exc


def manifest_to_dict(m: SessionManifest) -> dict[str, Any]:
    from topologies.session.session_vocabulary.controls import Control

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


_VALID_STATUS: frozenset[str] = frozenset(
    (SessionStatus.RUNNING, SessionStatus.PARKED, SessionStatus.INTERRUPTED, SessionStatus.ENDED)
)


def manifest_from_dict(d: dict[str, Any]) -> SessionManifest:
    from topologies.session.session_vocabulary.controls import Control

    status_raw = str(d["status"])
    if status_raw not in _VALID_STATUS:
        raise ValueError(
            f"manifest status={status_raw!r} not in {sorted(_VALID_STATUS)}; manifest is corrupt"
        )
    tools_raw = d.get("tools")
    tools: tuple[str, ...] | None
    if tools_raw is None:
        tools = None
    elif isinstance(tools_raw, (list, tuple)):
        tools = tuple(str(t) for t in tools_raw)
    else:
        raise ValueError(f"manifest tools={tools_raw!r} must be a list of strings or absent")
    return SessionManifest(
        session_id=str(d["session_id"]),
        name=d.get("name") if d.get("name") is not None else None,
        created_at=float(d["created_at"]),
        driver=str(d["driver"]),
        workspace=str(d["workspace"]),
        workspace_shape=str(d["workspace_shape"]),
        record_root=str(d["record_root"]),
        status=status_raw,  # type: ignore[arg-type]
        bundle=d.get("bundle") if d.get("bundle") is not None else None,
        seed=str(d["seed"]),
        tools=tools,
        role=str(d.get("role") or "default"),
        per_turn=str(d.get("per_turn") or ""),
        parent=ParentLink(d["composite_of"]) if d.get("composite_of") is not None else None,
        driver_params=(dict(d["driver_params"]) if d.get("driver_params") is not None else None),
        length=str(d[Control.LENGTH]) if d.get(Control.LENGTH) is not None else None,
        tone=str(d[Control.TONE]) if d.get(Control.TONE) is not None else None,
        handoff=str(d[Control.HANDOFF]) if d.get(Control.HANDOFF) is not None else None,
        language=bool(d.get("language", True)),
        continued_session=(
            str(d["continued_session"]) if d.get("continued_session") is not None else None
        ),
    )


def replace(m: SessionManifest, **kwargs: Any) -> SessionManifest:
    unknown = sorted(set(kwargs) - set(m.__struct_fields__))
    if unknown:
        raise TypeError(f"a manifest has no field {', '.join(unknown)}")
    data = manifest_to_dict(m)
    if "parent" in kwargs:
        parent = kwargs.pop("parent")
        data["composite_of"] = parent.session_id if parent is not None else None
    data.update(kwargs)
    return manifest_from_dict(data)
