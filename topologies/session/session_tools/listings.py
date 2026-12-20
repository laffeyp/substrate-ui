# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The list_records, list_topologies, list_applications and list_sessions tools."""

from __future__ import annotations

from collections.abc import Sequence
from functools import partial
from pathlib import Path
from typing import Any, Final, Protocol

from msgspec import UNSET, Struct
from substrate import run_name
from substrate_tools.tool import Tool, ToolContext
from substrate_tools.utils import positive_integer

TOOL_NAME_LIST_RECORDS: Final[str] = "list_records"
TOOL_NAME_LIST_SESSIONS: Final[str] = "list_sessions"
TOOL_NAME_LIST_TOPOLOGIES: Final[str] = "list_topologies"
TOOL_NAME_LIST_APPLICATIONS: Final[str] = "list_applications"


class ListRecordsArgs(Struct, frozen=True):
    status: Any = None
    since_ts: Any = UNSET
    topology: Any = None
    session_name: Any = None
    limit: Any = None


class ListTopologiesArgs(Struct, frozen=True):
    pass


class ListApplicationsArgs(Struct, frozen=True):
    pass


class ListSessionsArgs(Struct, frozen=True):
    pass


class _ListsSessions(Protocol):
    def list_all(self) -> list[Any]: ...


LIST_RECORDS_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "status": {"type": "string"},
        "since_ts": {"type": "number"},
        "topology": {"type": "string"},
        "session_name": {"type": "string"},
        "limit": {"type": "integer", "minimum": 1},
    },
    "x-args-passthrough": True,
}

_LIST_TOPOLOGIES_SCHEMA: dict[str, Any] = {"type": "object", "properties": {}}
_LIST_APPLICATIONS_SCHEMA: dict[str, Any] = {"type": "object", "properties": {}}
_LIST_SESSIONS_SCHEMA: dict[str, Any] = {"type": "object", "properties": {}}


def _make_list_records_impl(
    records_root: Path, args: ListRecordsArgs, ctx: ToolContext | None = None
) -> dict[str, Any]:
    import json
    import time

    status_want = args.status
    since_ts = float(args.since_ts) if args.since_ts is not UNSET else None
    topology_want = args.topology
    session_name_want = args.session_name
    limit = positive_integer(args.limit, "limit", 20)

    rows: list[dict[str, Any]] = []
    if not records_root.is_dir():
        return {"records": [], "count": 0}
    for entry in records_root.iterdir():
        if not entry.is_dir():
            continue
        manifest_path = entry / "manifest.json"
        record_root_path = entry / "record" if (entry / "record").exists() else entry
        manifest_topology: Any = None
        row: dict[str, Any] = {
            "session_id": entry.name,
            "record_root": str(record_root_path) if record_root_path.exists() else None,
            "created_at": None,
            "status": None,
            "name": None,
            "topology": None,
        }
        if manifest_path.exists():
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
                row["created_at"] = manifest.get("created_at")
                row["status"] = manifest.get("status")
                row["name"] = manifest.get("name")
                manifest_topology = manifest.get("topology")
            except (OSError, ValueError):
                continue
        if row["created_at"] is None:
            try:
                row["created_at"] = entry.stat().st_mtime
            except OSError:
                row["created_at"] = 0.0
        if record_root_path.exists():
            row["topology"] = run_name(str(record_root_path))
        if row["topology"] is None and isinstance(manifest_topology, str):
            row["topology"] = manifest_topology
        rows.append(row)

    def _include(row: dict[str, Any]) -> bool:
        if status_want is not None and row["status"] != status_want:
            return False
        if since_ts is not None and float(row.get("created_at") or 0.0) < since_ts:
            return False
        if topology_want is not None and row.get("topology") != topology_want:
            return False
        if session_name_want is not None and row.get("name") != session_name_want:
            return False
        return True

    rows = [row for row in rows if _include(row)]
    rows.sort(key=lambda r: float(r.get("created_at") or 0.0), reverse=True)
    rows = rows[:limit]
    return {"records": rows, "count": len(rows), "generated_at": time.time()}


def _make_list_topologies_impl(
    names: Sequence[str], _args: ListTopologiesArgs, ctx: ToolContext | None = None
) -> dict[str, Any]:
    return {"topologies": names}


def _make_list_applications_impl(
    app_registry: dict[str, Any], _args: ListApplicationsArgs, ctx: ToolContext | None = None
) -> dict[str, Any]:
    entries = [
        {
            "name": spec.name,
            "description": spec.description,
            "runs": spec.runs,
            "output_kind": spec.output_kind,
        }
        for spec in app_registry.values()
    ]
    return {"applications": entries, "count": len(entries)}


def _make_list_sessions_impl(
    catalog: _ListsSessions,
    _args: ListSessionsArgs,
    ctx: ToolContext | None = None,
) -> dict[str, Any]:
    from topologies.session.session_management.session_catalog.manifest import SessionStatus

    live: list[dict[str, Any]] = []
    parked: list[dict[str, Any]] = []
    for manifest in catalog.list_all():
        entry = {
            "session_id": manifest.session_id,
            "name": manifest.name,
            "driver": manifest.driver,
            "workspace": manifest.workspace,
        }
        try:
            status = SessionStatus(manifest.status)
        except ValueError:
            continue
        if status is SessionStatus.RUNNING:
            live.append(entry)
        elif status is SessionStatus.PARKED:
            parked.append(entry)
    return {"live": live, "parked": parked}


def make_list_records(records_root: Path) -> Tool:
    return Tool(
        name=TOOL_NAME_LIST_RECORDS,
        describe=(
            f"{TOOL_NAME_LIST_RECORDS}(status?, since_ts?, topology?, session_name?, "
            "limit?=20) -> "
            "{records: [{session_id, record_root, created_at, status, name, topology}], count}"
        ),
        deterministic=False,
        run=partial(_make_list_records_impl, records_root),
        schema=LIST_RECORDS_SCHEMA,
        args_type=ListRecordsArgs,
    )


def make_list_topologies(names: Sequence[str]) -> Tool:
    return Tool(
        name=TOOL_NAME_LIST_TOPOLOGIES,
        describe=f"{TOOL_NAME_LIST_TOPOLOGIES}() -> {{topologies: [<name>, ...]}}",
        deterministic=True,
        run=partial(_make_list_topologies_impl, names),
        schema=_LIST_TOPOLOGIES_SCHEMA,
        args_type=ListTopologiesArgs,
    )


def make_list_applications(app_registry: dict[str, Any]) -> Tool:
    return Tool(
        name=TOOL_NAME_LIST_APPLICATIONS,
        describe=(
            f"{TOOL_NAME_LIST_APPLICATIONS}() -> "
            "{applications: [{name, description, runs, output_kind}], count}"
        ),
        deterministic=False,
        run=partial(_make_list_applications_impl, app_registry),
        schema=_LIST_APPLICATIONS_SCHEMA,
        args_type=ListApplicationsArgs,
    )


def make_list_sessions(catalog: _ListsSessions) -> Tool:
    return Tool(
        name=TOOL_NAME_LIST_SESSIONS,
        describe=f"{TOOL_NAME_LIST_SESSIONS}() -> {{live: [...], parked: [...]}}",
        deterministic=False,
        run=partial(_make_list_sessions_impl, catalog),
        schema=_LIST_SESSIONS_SCHEMA,
        args_type=ListSessionsArgs,
    )
