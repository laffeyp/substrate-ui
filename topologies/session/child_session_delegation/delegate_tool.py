# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `delegate` tool, with which a session hands a task to another session and reads its answer.

A child is a session in the catalog, with a record, a pane a person can write to, and its caller as
its parent, so it ends and is deleted with its caller. It runs on the model the call names or else
on the caller's, in the caller's workspace, with the caller's guidance, controls and allowed tools.
A call can also name a standing session, or start several children at once.

Three caps hold: how deep children may nest, how many one tool starts, and how many sessions one
tree holds. A call past a cap raises, and the model reads that as the tool's failure. Interrupting
the caller's turn interrupts its children's.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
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


class ChildBudget:
    def __init__(
        self,
        catalog: SessionCatalog,
        parent_session_id: str,
        *,
        max_depth: int,
        max_children: int,
        max_total_children: int,
    ) -> None:
        self._catalog = catalog
        self._parent_session_id = parent_session_id
        self._max_depth = max_depth
        self._max_children = max_children
        self._max_total_children = max_total_children
        self._started = 0

    def refuse_past_the_depth(self) -> None:
        sessions = self._catalog.list_all()
        if len(parent_links.ancestors(sessions, self._parent_session_id)) >= self._max_depth:
            raise ValueError(
                f"delegate: max delegation depth ({self._max_depth}) reached — solve it directly"
            )

    def take(self, children: int) -> None:
        if self._started + children > self._max_children:
            raise ValueError(
                f"delegate: {children} more children would exceed "
                f"max_children={self._max_children} (already started {self._started})"
            )
        in_tree = parent_links.tree_size(self._catalog.list_all(), self._parent_session_id)
        if in_tree + children > self._max_total_children:
            raise ValueError(
                f"delegate: tree budget exhausted (max_total_children={self._max_total_children}; "
                f"{in_tree} sessions in this tree)"
            )
        self._started += children


class StandingTurn:
    def __init__(self, task: str) -> None:
        self._task = task
        self.tail_seq = -1

    def message(self, _manifest: SessionManifest, record_path: Path) -> UserMessage:
        turns = 0
        tail_seq = -1
        for event in read_record(record_path) if record_path.exists() else ():
            tail_seq = max(tail_seq, int(event.get("seq", -1)))
            turns += event.get("kind") == UserMessage.__name__
        self.tail_seq = tail_seq
        return UserMessage(
            text=self._task,
            turn_index=turns,
            assembled_prompt="",
            slash_source=DELEGATE_SLASH_SOURCE,
        )


def _children_by_name(sent: object) -> dict[str, Mapping[str, Any]]:
    if not isinstance(sent, (list, tuple)) or not sent:
        raise ValueError("delegate: children must be a non-empty list of session specs")
    children: dict[str, Mapping[str, Any]] = {}
    for index, child in enumerate(sent):
        if not isinstance(child, Mapping):
            raise ValueError(f"delegate: children[{index}] must be a dict of session spec fields")
        name = str(child.get("name") or f"c{index}")
        if name in children:
            raise ValueError(
                f"delegate: children carry duplicate name {name!r}; names must be unique"
            )
        children[name] = child
    return children


def _record_root_text(child: ChildOutcome) -> str:
    return str(child.run_record.record_root) if child.run_record is not None else ""


def _answers_of_several(outcomes: dict[str, ChildOutcome]) -> dict[str, Any]:
    answers = {name: child.answer for name, child in outcomes.items() if child.error is None}
    failed = {
        name: {"error": child.error, "failure_class": classify_failure(child.error)}
        for name, child in outcomes.items()
        if child.error is not None
    }
    return {
        "ok": bool(answers),
        "answers": answers,
        "session_ids": {name: child.session_id for name, child in outcomes.items()},
        "child_roots": {name: _record_root_text(child) for name, child in outcomes.items()},
        "via": f"fanout:{len(outcomes)}",
        **({"failed": failed} if failed else {}),
    }


class Delegation:
    def __init__(
        self,
        *,
        catalog: SessionCatalog,
        names: NameIndex,
        dispatcher: TurnDispatcher,
        interrupter: Interrupter,
        parent_session_id: str,
        parent_record_root: Path | None,
        budget: ChildBudget,
        timeout_seconds: float | None,
    ) -> None:
        self._catalog = catalog
        self._names = names
        self._dispatcher = dispatcher
        self._interrupter = interrupter
        self._parent_session_id = parent_session_id
        self._parent_record_root = parent_record_root
        self._budget = budget
        self._timeout_seconds = timeout_seconds

    def run(self, asked: DelegateArgs, tool_context: ToolContext | None = None) -> dict[str, Any]:
        if asked.baseline is not msgspec.UNSET:
            raise ValueError(
                "delegate: `baseline` is not taken; a child session records its own environment"
            )
        timeout = self._timeout_seconds
        if asked.timeout_seconds is not None:
            timeout = float(asked.timeout_seconds)
        self._budget.refuse_past_the_depth()
        register_cancel = register_nothing if tool_context is None else tool_context.on_cancel
        if asked.child_session_name is not None:
            return self._ask_a_standing_session(asked, timeout, register_cancel)
        parent = self._parent()
        if asked.children is not None:
            return self._ask_several(parent, asked.children, timeout, register_cancel)
        return self._ask_one(parent, asked, timeout, register_cancel)

    def _parent(self) -> SessionManifest:
        parent = self._catalog.get(self._parent_session_id)
        if parent is None:
            raise ValueError(
                f"delegate: the calling session {self._parent_session_id!r} is not registered"
            )
        return parent

    def _child(
        self,
        parent: SessionManifest,
        child: Mapping[str, Any],
        timeout: float | None,
        register_cancel: Callable[[Callable[[], None]], None],
    ) -> ChildOutcome:
        tools = child.get("tools")
        return session_child(
            self._catalog,
            self._dispatcher,
            self._interrupter,
            parent,
            task=str(child.get("task", "")),
            driver=str(child.get("driver") or parent.driver),
            workspace=str(child.get("workspace") or parent.workspace),
            workspace_shape=str(child.get("workspace_shape") or "flat"),
            bundle=str(child["bundle"]) if child.get("bundle") else parent.bundle,
            tools=tuple(str(tool) for tool in tools) if tools else parent.tools,
            name=str(child["session_name"]) if child.get("session_name") else None,
            timeout_seconds=timeout,
            register_cancel=register_cancel,
        )

    def _ask_one(
        self,
        parent: SessionManifest,
        asked: DelegateArgs,
        timeout: float | None,
        register_cancel: Callable[[Callable[[], None]], None],
    ) -> dict[str, Any]:
        self._budget.take(1)
        task = str(asked.task)
        if isinstance(asked.context, dict) and self._parent_record_root is not None:
            task = prefix_context_slice(Path(self._parent_record_root), task, asked.context)
        child = self._child(parent, {"task": task, "driver": asked.model}, timeout, register_cancel)
        if child.error is not None:
            raise ValueError(f"delegate: the child session {child.session_id}: {child.error}")
        answer: dict[str, Any] = {
            "answer": child.answer,
            "session_id": child.session_id,
            "child_root": _record_root_text(child),
        }
        if asked.model:
            answer["via"] = f"different_driver:{asked.model}"
        elif asked.context is not None:
            answer["via"] = "context_slice"
        return answer

    def _ask_several(
        self,
        parent: SessionManifest,
        sent: object,
        timeout: float | None,
        register_cancel: Callable[[Callable[[], None]], None],
    ) -> dict[str, Any]:
        children = _children_by_name(sent)
        self._budget.take(len(children))

        def ask(child: Mapping[str, Any]) -> ChildOutcome:
            return self._child(parent, child, timeout, register_cancel)

        with ThreadPoolExecutor(max_workers=len(children)) as pool:
            outcomes = dict(zip(children, pool.map(ask, children.values()), strict=True))
        return _answers_of_several(outcomes)

    def _ask_a_standing_session(
        self,
        asked: DelegateArgs,
        timeout: float | None,
        register_cancel: Callable[[Callable[[], None]], None],
    ) -> dict[str, Any]:
        name = str(asked.child_session_name)
        session_id = self._names.by_name(name)
        if session_id is None:
            raise ValueError(f"delegate: unknown session name: {name!r}")
        turn = StandingTurn(str(asked.task))
        register_cancel(interrupt_hook(self._interrupter, session_id))
        try:
            _manifest, record_root = self._dispatcher.turn_sync(
                session_id, timeout_seconds=timeout, resume_event_builder=turn.message
            )
        except SessionEndedMidTurnError as error:
            raise ValueError(
                f"delegate: {SESSION_ENDED_MID_DELEGATE} ({name!r}): {error}"
            ) from error
        replies = turn_replies(read_record(Path(record_root), resolve_blobs=True))
        answer = next((text for seq, text in replies if seq > turn.tail_seq), None)
        if answer is None:
            raise ValueError(
                f"delegate: standing session {name!r} produced no FinalAnswer for this turn "
                f"(tail seq at turn start: {turn.tail_seq})"
            )
        return {
            "answer": answer,
            "session_id": session_id,
            "child_root": str(record_root),
            "via": f"standing_session:{name}",
        }


def _described(kind: str, description: str) -> dict[str, Any]:
    return {"type": kind, "description": description}


def _child_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "task": _described("string", "the child's task"),
            "driver": _described("string", "optional model for this child; default: yours"),
            "workspace": _described("string", "optional workspace path; default: yours"),
            "workspace_shape": _described("string", "flat | worktree; default flat"),
            "bundle": _described("string", "optional guidance bundle; default: yours"),
            "tools": {
                "type": "array",
                "items": {"type": "string"},
                "description": "optional tools allow-list; default: yours",
            },
            "name": _described(
                "string",
                "optional stable name for this child; defaults to c0, c1, ... by index",
            ),
        },
        "required": ["task"],
    }


def _delegate_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "task": _described("string", "the self-contained subtask for the child"),
            "model": _described("string", "optional model for the child; default: yours"),
            "child_session_name": _described(
                "string",
                "optional standing-session name — routes the task to an existing named "
                "session instead of a new child",
            ),
            "context": {
                **_described(
                    "object",
                    "optional slice of your record to hand the child before its task; "
                    "shape: {parent_seq_range: [int, int], kinds: [str, ...]}",
                ),
                "properties": {
                    "parent_seq_range": {"type": "array", "items": {"type": "integer"}},
                    "kinds": {"type": "array", "items": {"type": "string"}},
                },
            },
            "timeout_seconds": _described(
                "number", "optional per-call wall-clock cap (seconds); default none"
            ),
            "children": {
                **_described(
                    "array",
                    "optional fan-out: each entry runs as its own session at once; the result "
                    "holds the answers by name, and the failures apart. When set, the "
                    "single-child fields above are ignored.",
                ),
                "items": _child_schema(),
            },
        },
        "required": ["task"],
        "x-args-passthrough": True,
    }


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
    delegation = Delegation(
        catalog=catalog,
        names=names,
        dispatcher=dispatcher,
        interrupter=interrupter,
        parent_session_id=parent_session_id,
        parent_record_root=parent_record_root,
        budget=ChildBudget(
            catalog,
            parent_session_id,
            max_depth=max_depth,
            max_children=max_children,
            max_total_children=max_total_children,
        ),
        timeout_seconds=timeout_seconds,
    )
    return Tool(
        TOOL_NAME_DELEGATE,
        "delegate(task, [model], [child_session_name], [context], [timeout_seconds], [children]) -> "
        "{answer, session_id, child_root}: hand a self-contained subtask to a child session on "
        "your model; it works in its own pane and its answer folds back. model picks another "
        "model; child_session_name routes to a standing session; context hands the child a slice "
        "of your record; children fans out to several sessions at once. Delegate work you want "
        "answered or talked through; for a change you want on its own branch, use build",
        False,
        delegation.run,
        _delegate_schema(),
        args_type=DelegateArgs,
    )


__all__ = [
    "CONTEXT_SLICE_CAP_BYTES",
    "SESSION_ENDED_MID_DELEGATE",
    "DelegateArgs",
    "make_delegate",
    "prefix_context_slice",
]
