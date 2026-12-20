# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `run` tool: stop, read the events of, and replay a run the calling session started, and the
text a started build or review answers with."""

from __future__ import annotations

from typing import Any

from msgspec import Struct

from substrate_tools.tool import Tool, ToolContext
from topologies.session.session_vocabulary.kinds import TOOL_NAME_RUN
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.build_and_review_runs.run_table import RunTable

RUN_ACTIONS = ("stop", "events", "replay")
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


class RunArgs(Struct, frozen=True):
    run_id: Any = ""
    action: Any = ""
    from_seq: Any = 0
    limit: Any = 50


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


def make_run_tool(parent: ParentLink, runs: RunTable | None = None) -> Tool:
    table = runs if runs is not None else RunTable()

    def _run(args: RunArgs, ctx: ToolContext | None = None) -> dict[str, Any]:
        run_id, action = str(args.run_id), str(args.action)
        if action not in RUN_ACTIONS:
            raise ValueError(f"run: action must be one of {list(RUN_ACTIONS)}; got {action!r}")
        try:
            if action == "events":
                limit = int(args.limit)
                rows = table.events(parent, run_id, int(args.from_seq), limit)
                out: dict[str, Any] = {"events": rows}
                if len(rows) == limit:
                    out["next"] = (
                        f"more follow: run(run_id={run_id!r}, action='events', "
                        f"from_seq={int(rows[-1]['seq']) + 1})"
                    )
                return out
            if action == "replay":
                return table.replay(parent, run_id)
            table.stop(parent, run_id)
        except KeyError as exc:
            ids = [r["run_id"] for r in table.listing(parent)]
            held = f"this session's runs: {', '.join(ids)}" if ids else "this session has no runs"
            raise ValueError(f"run: no run {run_id!r}; {held}") from exc
        return {"run_id": run_id, "action": action, "ok": True}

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
