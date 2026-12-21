# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""delegate — a session hands a subtask to a child session and the answer folds back (application-
parity W2.1, research r8 § 4.6).

Every child is a session in the catalog: it has a record, a pane a person can write to, and its
caller as its parent, so ending or deleting the caller ends or deletes it. A child
runs on the model the call names, else on the caller's; in the caller's workspace; with the caller's
guidance bundle, length, tone, handoff and tool allow-list (a read-only caller makes a read-only
child). Its turn runs to the session's own step limit, and its answer is the tool's result. A call
can instead route the task to a standing session by name, or fan out to several children at once.

Before K323 the default child was a bare `tool_loop` agent capped at six steps, with no pane, and a
fan-out child with no driver ran on the deterministic stand-in.

CAPS. Depth counts the caller's ancestors in the catalog (a child that delegates is one deeper);
`max_children` bounds how many children one tool instance starts; `max_total_children` bounds the
whole tree under the topmost ancestor. At any cap the call raises, which the loop records as a
failed `ToolResult` the model reads. Interrupting the caller's turn interrupts its children's turns.
"""

from __future__ import annotations

from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import msgspec
from msgspec import Struct

from substrate import read_record
from substrate_tools.tool import Tool, ToolContext
from topologies.session.session_vocabulary.kinds import TOOL_NAME_DELEGATE
from topologies.session.session_records.context_slice import extract_context_slice
from topologies.session.session_records.context_slice import parse_slice_request
from topologies.session.child_session_delegation.child_session import ChildOutcome
from topologies.session.child_session_delegation.child_session import classify_failure
from topologies.session.child_session_delegation.child_session import interrupt_hook
from topologies.session.child_session_delegation.child_session import register_nothing
from topologies.session.child_session_delegation.child_session import session_child
from topologies.session.session_inputs.interrupt import Interrupter
from topologies.session.session_records.run_lineage import parent_links
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.name_index import NameIndex
from topologies.session.turn_execution.exceptions import SessionEndedMidTurnError
from topologies.session.turn_execution.dispatcher import TurnDispatcher
from topologies.session.session_vocabulary.kinds import DELEGATE_SLASH_SOURCE
from topologies.session.session_records.session_record import turn_replies
from topologies.session.events import UserMessage

SESSION_ENDED_MID_DELEGATE = "session_ended_mid_delegate"

CONTEXT_SLICE_CAP_BYTES = 8192


class DelegateArgs(Struct, frozen=True):
    task: Any = ""
    model: Any = ""
    child_session_name: Any = None
    context: Any = None
    timeout_seconds: Any = None
    children: Any = None
    baseline: Any = msgspec.UNSET


def prefix_context_slice(
    parent_record_root: Path,
    task: str,
    context: dict[str, Any],
) -> str:
    seq_range, kinds = parse_slice_request(context)
    text, _elided_count, _elided_bytes, _single_oversize = extract_context_slice(
        parent_record_root, seq_range, kinds, cap_bytes=CONTEXT_SLICE_CAP_BYTES
    )
    if not text:
        return task
    header = (
        f"[context from parent record — seq {seq_range[0]}..{seq_range[1]}, kinds={list(kinds)}]"
    )
    return f"{header}\n{text}\n---\n{task}"


def _record_root_text(child: ChildOutcome) -> str:
    return str(child.run_record.record_root) if child.run_record is not None else ""


def make_delegate(
    *,
    catalog: SessionCatalog,
    names: NameIndex,
    dispatcher: TurnDispatcher,
    interrupter: Interrupter,
    parent_session_id: str,
    parent_record_root: Path | None = None,
    max_depth: int = 5,
    max_children: int = 16,
    max_total_children: int = 64,
    timeout_seconds: float | None = None,
) -> Tool:
    spawned = {"n": 0}

    def _parent() -> SessionManifest:
        parent = catalog.get(parent_session_id)
        if parent is None:
            raise ValueError(
                f"delegate: the calling session {parent_session_id!r} is not registered"
            )
        return parent

    def _reserve(n: int) -> None:
        if spawned["n"] + n > max_children:
            raise ValueError(
                f"delegate: {n} more children would exceed max_children={max_children} "
                f"(already started {spawned['n']})"
            )
        in_tree = parent_links.tree_size(catalog.list_all(), parent_session_id)
        if in_tree + n > max_total_children:
            raise ValueError(
                f"delegate: tree budget exhausted (max_total_children={max_total_children}; "
                f"{in_tree} sessions in this tree)"
            )
        spawned["n"] += n

    def run(args: DelegateArgs, ctx: ToolContext | None = None) -> dict[str, Any]:
        if args.baseline is not msgspec.UNSET:
            raise ValueError(
                "delegate: `baseline` is not taken; a child session records its own environment"
            )
        task = str(args.task)
        raw_timeout = args.timeout_seconds
        timeout = float(raw_timeout) if raw_timeout is not None else timeout_seconds
        depth = len(parent_links.ancestors(catalog.list_all(), parent_session_id))
        if depth >= max_depth:
            raise ValueError(
                f"delegate: max delegation depth ({max_depth}) reached — solve it directly"
            )

        standing = args.child_session_name
        if standing is not None:
            return _to_standing(str(standing), task, timeout, ctx)

        parent = _parent()
        if args.children is not None:
            return _fanout(parent, args.children, timeout, ctx)

        _reserve(1)
        context = args.context
        if isinstance(context, dict) and parent_record_root is not None:
            task = prefix_context_slice(Path(parent_record_root), task, context)
        model = args.model
        child = session_child(
            catalog,
            dispatcher,
            interrupter,
            parent,
            task=task,
            driver=str(model) if model else parent.driver,
            workspace=parent.workspace,
            workspace_shape="flat",
            bundle=parent.bundle,
            tools=parent.tools,
            name=None,
            timeout_seconds=timeout,
            register_cancel=ctx.on_cancel if ctx is not None else register_nothing,
        )
        if child.error is not None:
            raise ValueError(f"delegate: the child session {child.session_id}: {child.error}")
        result: dict[str, Any] = {
            "answer": child.answer,
            "session_id": child.session_id,
            "child_root": _record_root_text(child),
        }
        if model:
            result["via"] = f"different_driver:{model}"
        elif context is not None:
            result["via"] = "context_slice"
        return result

    def _to_standing(
        name: str, task: str, timeout: float | None, ctx: ToolContext | None
    ) -> dict[str, Any]:
        resolved = names.by_name(name)
        if resolved is None:
            raise ValueError(f"delegate: unknown session name: {name!r}")

        snapshot = {"tail_seq": -1}

        def _build(_manifest: Any, record_path: Path) -> Any:
            next_turn_index = 0
            tail_seq = -1
            if record_path.exists():
                for env in read_record(record_path):
                    tail_seq = max(tail_seq, int(env.get("seq", -1)))
                    if env.get("kind") == UserMessage.__name__:
                        next_turn_index += 1
            snapshot["tail_seq"] = tail_seq
            return UserMessage(
                text=task,
                turn_index=next_turn_index,
                assembled_prompt="",
                slash_source=DELEGATE_SLASH_SOURCE,
            )

        if ctx is not None:
            ctx.on_cancel(interrupt_hook(interrupter, resolved))
        try:
            _final, root = dispatcher.turn_sync(
                resolved, timeout_seconds=timeout, resume_event_builder=_build
            )
        except SessionEndedMidTurnError as exc:
            raise ValueError(f"delegate: {SESSION_ENDED_MID_DELEGATE} ({name!r}): {exc}") from exc
        finals = [
            (seq, text)
            for seq, text in turn_replies(read_record(Path(root), resolve_blobs=True))
            if seq > snapshot["tail_seq"]
        ]
        if not finals:
            raise ValueError(
                f"delegate: standing session {name!r} produced no FinalAnswer for this turn "
                f"(tail seq at turn start: {snapshot['tail_seq']})"
            )
        return {
            "answer": finals[0][1],
            "session_id": resolved,
            "child_root": str(root),
            "via": f"standing_session:{name}",
        }

    def _fanout(
        parent: SessionManifest, spec_raw: Any, timeout: float | None, ctx: ToolContext | None
    ) -> dict[str, Any]:
        if not isinstance(spec_raw, (list, tuple)) or not spec_raw:
            raise ValueError("delegate: children must be a non-empty list of session specs")
        specs: list[dict[str, Any]] = []
        seen: set[str] = set()
        for i, entry in enumerate(spec_raw):
            if not isinstance(entry, Mapping):
                raise ValueError(f"delegate: children[{i}] must be a dict of session spec fields")
            spec = dict(entry)
            name = str(spec.get("name") or f"c{i}")
            if name in seen:
                raise ValueError(
                    f"delegate: children carry duplicate name {name!r}; names must be unique"
                )
            seen.add(name)
            spec["_name"] = name
            specs.append(spec)
        _reserve(len(specs))
        register = ctx.on_cancel if ctx is not None else register_nothing

        def _one(spec: dict[str, Any]) -> tuple[str, ChildOutcome]:
            tools_raw = spec.get("tools")
            return spec["_name"], session_child(
                catalog,
                dispatcher,
                interrupter,
                parent,
                task=str(spec.get("task", "")),
                driver=str(spec.get("driver") or parent.driver),
                workspace=str(spec.get("workspace") or parent.workspace),
                workspace_shape=str(spec.get("workspace_shape") or "flat"),
                bundle=str(spec["bundle"]) if spec.get("bundle") else parent.bundle,
                tools=tuple(str(t) for t in tools_raw) if tools_raw else parent.tools,
                name=str(spec["session_name"]) if spec.get("session_name") else None,
                timeout_seconds=timeout,
                register_cancel=register,
            )

        with ThreadPoolExecutor(max_workers=len(specs)) as pool:
            results = dict(pool.map(_one, specs))
        answers = {n: r.answer for n, r in results.items() if r.error is None}
        failed = {
            n: {"error": r.error, "failure_class": classify_failure(r.error)}
            for n, r in results.items()
            if r.error is not None
        }
        out: dict[str, Any] = {
            "ok": bool(answers),
            "answers": answers,
            "session_ids": {n: r.session_id for n, r in results.items()},
            "child_roots": {n: _record_root_text(r) for n, r in results.items()},
            "via": f"fanout:{len(specs)}",
        }
        if failed:
            out["failed"] = failed
        return out

    return Tool(
        TOOL_NAME_DELEGATE,
        "delegate(task, [model], [child_session_name], [context], [timeout_seconds], [children]) -> "
        "{answer, session_id, child_root}: hand a self-contained subtask to a child session on "
        "your model; it works in its own pane and its answer folds back. model picks another "
        "model; child_session_name routes to a standing session; context hands the child a slice "
        "of your record; children fans out to several sessions at once. Delegate work you want "
        "answered or talked through; for a change you want on its own branch, use build",
        False,
        run,
        {
            "type": "object",
            "properties": {
                "task": {
                    "type": "string",
                    "description": "the self-contained subtask for the child",
                },
                "model": {
                    "type": "string",
                    "description": "optional model for the child; default: yours",
                },
                "child_session_name": {
                    "type": "string",
                    "description": (
                        "optional standing-session name — routes the task to an existing named "
                        "session instead of a new child"
                    ),
                },
                "context": {
                    "type": "object",
                    "description": (
                        "optional slice of your record to hand the child before its task; "
                        "shape: {parent_seq_range: [int, int], kinds: [str, ...]}"
                    ),
                    "properties": {
                        "parent_seq_range": {"type": "array", "items": {"type": "integer"}},
                        "kinds": {"type": "array", "items": {"type": "string"}},
                    },
                },
                "timeout_seconds": {
                    "type": "number",
                    "description": "optional per-call wall-clock cap (seconds); default none",
                },
                "children": {
                    "type": "array",
                    "description": (
                        "optional fan-out: each entry runs as its own session at once; the result "
                        "holds the answers by name, and the failures apart. When set, the "
                        "single-child fields above are ignored."
                    ),
                    "items": {
                        "type": "object",
                        "properties": {
                            "task": {"type": "string", "description": "the child's task"},
                            "driver": {
                                "type": "string",
                                "description": "optional model for this child; default: yours",
                            },
                            "workspace": {
                                "type": "string",
                                "description": "optional workspace path; default: yours",
                            },
                            "workspace_shape": {
                                "type": "string",
                                "description": "flat | worktree; default flat",
                            },
                            "bundle": {
                                "type": "string",
                                "description": "optional guidance bundle; default: yours",
                            },
                            "tools": {
                                "type": "array",
                                "items": {"type": "string"},
                                "description": "optional tools allow-list; default: yours",
                            },
                            "name": {
                                "type": "string",
                                "description": "optional stable name for this child; "
                                "defaults to c0, c1, ... by index",
                            },
                        },
                        "required": ["task"],
                    },
                },
            },
            "required": ["task"],
            "x-args-passthrough": True,
        },
        args_type=DelegateArgs,
    )


__all__ = [
    "CONTEXT_SLICE_CAP_BYTES",
    "SESSION_ENDED_MID_DELEGATE",
    "DelegateArgs",
    "make_delegate",
    "prefix_context_slice",
]
