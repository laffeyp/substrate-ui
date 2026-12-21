# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `run` tool: stop, read the events of, and replay a run the calling session started, and the
text a started build or review answers with."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from msgspec import Struct

from substrate_tools.tool import Tool, ToolContext
from topologies.session.session_vocabulary.kinds import TOOL_NAME_RUN
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.build_and_review_runs.run_table import RunTable


class RunArgs(Struct, frozen=True):
    run_id: Any = ""
    action: Any = ""
    from_seq: Any = 0
    limit: Any = 50


def _stop(table: RunTable, parent: ParentLink, asked: RunArgs) -> dict[str, Any]:
    run_id = str(asked.run_id)
    table.stop(parent, run_id)
    return {"run_id": run_id, "action": "stop", "ok": True}


def _events(table: RunTable, parent: ParentLink, asked: RunArgs) -> dict[str, Any]:
    run_id, limit = str(asked.run_id), int(asked.limit)
    rows = table.events(parent, run_id, int(asked.from_seq), limit)
    if len(rows) != limit:
        return {"events": rows}
    following = int(rows[-1]["seq"]) + 1
    return {
        "events": rows,
        "next": f"more follow: run(run_id={run_id!r}, action='events', from_seq={following})",
    }


def _replay(table: RunTable, parent: ParentLink, asked: RunArgs) -> dict[str, Any]:
    return table.replay(parent, str(asked.run_id))


_ACTIONS: dict[str, Callable[[RunTable, ParentLink, RunArgs], dict[str, Any]]] = {
    "stop": _stop,
    "events": _events,
    "replay": _replay,
}
RUN_ACTIONS = tuple(_ACTIONS)
_RUN_TOOL_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "run_id": {"type": "string", "description": "a run this session started"},
        "action": {"type": "string", "enum": list(RUN_ACTIONS)},
        "from_seq": {"type": "integer", "description": "events: the first seq to read"},
        "limit": {"type": "integer", "description": "events: how many to read"},
    },
    "required": ["run_id", "action"],
    "x-args-passthrough": True,
}


def started_next(run_ids: list[str], who: str) -> str:
    if len(run_ids) == 1:
        rid = run_ids[0]
        return (
            f"the {who}'s report comes to you once, when it finishes; carry on meanwhile. "
            f"run(run_id={rid!r}, action='events') shows its progress; "
            f"run(run_id={rid!r}, action='stop') stops it."
        )
    return (
        f"each {who}'s report comes to you once, when it finishes; carry on meanwhile. "
        f"run(run_id=<one of {', '.join(run_ids)}>, action='events') shows its progress; "
        "action='stop' stops it."
    )


def _runs_held(table: RunTable, parent: ParentLink) -> str:
    ids = [row["run_id"] for row in table.listing(parent)]
    return f"this session's runs: {', '.join(ids)}" if ids else "this session has no runs"


def make_run_tool(parent: ParentLink, runs: RunTable | None = None) -> Tool:
    table = runs if runs is not None else RunTable()

    def _run(args: RunArgs, ctx: ToolContext | None = None) -> dict[str, Any]:
        act = _ACTIONS.get(str(args.action))
        if act is None:
            raise ValueError(
                f"run: action must be one of {list(RUN_ACTIONS)}; got {str(args.action)!r}"
            )
        try:
            return act(table, parent, args)
        except KeyError as exc:
            raise ValueError(
                f"run: no run {str(args.run_id)!r}; {_runs_held(table, parent)}"
            ) from exc

    return Tool(
        name=TOOL_NAME_RUN,
        describe=(
            "run(run_id, action=stop|events|replay, from_seq?, limit?): control a run this "
            "session started (build, review, topology_run). `stop` ends it now; it ends "
            "`stopped`. `events` reads its record from from_seq, limit at a time: seq, kind and "
            "payload of each event. `replay` checks every decision the run recorded and returns "
            "how many held."
        ),
        deterministic=False,
        run=_run,
        schema=_RUN_TOOL_SCHEMA,
        args_type=RunArgs,
    )


__all__ = [
    "RUN_ACTIONS",
    "RunArgs",
    "make_run_tool",
    "started_next",
]
