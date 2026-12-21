# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The list_records, list_topologies, list_applications and list_sessions tools."""

from __future__ import annotations

import json
import time
from collections.abc import Sequence
from functools import partial
from pathlib import Path
from typing import Any, Final, Protocol

from msgspec import UNSET, Struct
from substrate import run_name
from substrate_tools.tool import Tool, ToolContext
from substrate_tools.utils import positive_integer
from topologies.session.session_management.session_catalog.manifest import SessionStatus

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


def _manifest_of(folder: Path) -> dict[str, Any]:
    path = folder / "manifest.json"
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]


def _modified_at(folder: Path) -> float:
    try:
        return folder.stat().st_mtime
    except OSError:
        return 0.0


def _topology_of(record_root: Path, manifest: dict[str, Any]) -> str | None:
    recorded = run_name(str(record_root)) if record_root.exists() else None
    if recorded is not None:
        return recorded
    named = manifest.get("topology")
    return named if isinstance(named, str) else None


def _record_row(folder: Path) -> dict[str, Any] | None:
    try:
        manifest = _manifest_of(folder)
    except (OSError, ValueError):
        return None
    record_root = folder / "record" if (folder / "record").exists() else folder
    created_at = manifest.get("created_at")
    return {
        "session_id": folder.name,
        "record_root": str(record_root) if record_root.exists() else None,
        "created_at": _modified_at(folder) if created_at is None else created_at,
        "status": manifest.get("status"),
        "name": manifest.get("name"),
        "topology": _topology_of(record_root, manifest),
    }


def _created_at(row: dict[str, Any]) -> float:
    return float(row["created_at"] or 0.0)


def _is_wanted(row: dict[str, Any], args: ListRecordsArgs, since: float | None) -> bool:
    if args.status is not None and row["status"] != args.status:
        return False
    if since is not None and _created_at(row) < since:
        return False
    wanted = {"topology": args.topology, "name": args.session_name}
    return all(value is None or row[key] == value for key, value in wanted.items())


def _make_list_records_impl(
    records_root: Path, args: ListRecordsArgs, ctx: ToolContext | None = None
) -> dict[str, Any]:
    since = float(args.since_ts) if args.since_ts is not UNSET else None
    limit = positive_integer(args.limit, "limit", 20)
    if not records_root.is_dir():
        return {"records": [], "count": 0}
    rows = [_record_row(folder) for folder in records_root.iterdir() if folder.is_dir()]
    wanted = [row for row in rows if row is not None and _is_wanted(row, args, since)]
    newest = sorted(wanted, key=_created_at, reverse=True)[:limit]
    return {"records": newest, "count": len(newest), "generated_at": time.time()}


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
