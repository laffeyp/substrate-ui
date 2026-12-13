# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The run_topology and run_topology_poll tools: start an application through the one-shot runs
owner and read its status."""

from __future__ import annotations

from collections.abc import Mapping
from functools import partial
from pathlib import Path
from typing import Any, Final, Protocol

from msgspec import UNSET, Struct
from substrate import RunStatus, terminal_output
from substrate.agents.tools.tool import Tool, ToolContext, require_argument
from orchestration.vocabulary.refusals import (
    BuilderFailed,
    MissingInput,
    NoBuilder,
    SessionApplication,
    UnknownApplication,
    UnknownRun,
)

TOOL_NAME_RUN_TOPOLOGY: Final[str] = "run_topology"
TOOL_NAME_RUN_TOPOLOGY_POLL: Final[str] = "run_topology_poll"


class StartedRunView(Protocol):
    @property
    def run_id(self) -> str: ...

    @property
    def record_root(self) -> Path: ...

    @property
    def status(self) -> str: ...


class RunReportView(Protocol):
    @property
    def status(self) -> str: ...

    @property
    def record_root(self) -> Path: ...

    @property
    def elapsed_seconds(self) -> float: ...

    @property
    def output(self) -> Any: ...


class StartedCompositeView(Protocol):
    @property
    def application(self) -> str: ...

    @property
    def builder_session_id(self) -> str: ...

    @property
    def reviewer_session_id(self) -> str: ...

    @property
    def builder_record(self) -> str: ...

    @property
    def reviewer_record(self) -> str: ...


class ApplicationRuns(Protocol):
    def is_composite(self, name: str) -> bool: ...

    def start(
        self,
        name: str,
        inputs: dict[str, Any],
        await_completion: bool,
        timeout_seconds: float | None = None,
    ) -> StartedRunView: ...

    def start_composite(self, name: str, inputs: dict[str, Any]) -> StartedCompositeView: ...

    def status(self, run_id: str) -> RunReportView: ...


_RUN_TOPOLOGY_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "name": {"type": "string"},
        "inputs": {"type": "object"},
        "await_completion": {"type": "boolean"},
        "timeout_seconds": {"type": "number"},
    },
    "required": ["name", "inputs"],
    "x-args-passthrough": True,
}


_RUN_TOPOLOGY_POLL_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "name": {"type": "string"},
        "run_id": {"type": "string"},
    },
    "required": ["name", "run_id"],
    "x-args-passthrough": True,
}


class RunTopologyArgs(Struct, frozen=True):
    name: Any = UNSET
    inputs: Any = UNSET
    await_completion: Any = UNSET
    timeout_seconds: Any = UNSET


class RunTopologyPollArgs(Struct, frozen=True):
    name: Any = UNSET
    run_id: Any = UNSET


def _no_builder_text(name: str, composite: bool) -> str:
    if composite:
        return f"composite application {name!r} has no builder in COMPOSITE_APP_BUILDERS"
    return (
        f"application {name!r} has no dispatch builder in "
        "APP_BUILDERS; the manifest parses but no runner is wired"
    )


def _composite_answer(started: StartedCompositeView) -> dict[str, Any]:
    return {
        "application": started.application,
        "builder_session_id": started.builder_session_id,
        "reviewer_session_id": started.reviewer_session_id,
        "builder_record": started.builder_record,
        "reviewer_record": started.reviewer_record,
    }


def _run_topology_impl(
    runs: ApplicationRuns, args: RunTopologyArgs, ctx: ToolContext | None = None
) -> dict[str, Any]:
    name = str(require_argument(args.name, "name", TOOL_NAME_RUN_TOPOLOGY))
    inputs = require_argument(args.inputs, "inputs", TOOL_NAME_RUN_TOPOLOGY)
    if not isinstance(inputs, Mapping):
        raise ValueError(
            f"{TOOL_NAME_RUN_TOPOLOGY}: `inputs` must be an object; got {type(inputs).__name__}"
        )
    inputs = dict(inputs)
    await_completion = bool(args.await_completion) if args.await_completion is not UNSET else True
    timeout_seconds = float(args.timeout_seconds) if args.timeout_seconds is not UNSET else None
    try:
        composite = runs.is_composite(name)
    except UnknownApplication:
        raise ValueError(f"unknown application {name!r}") from None
    except SessionApplication:
        raise ValueError(
            f"application {name!r} has runs='session'; open it via "
            "POST /api/session (session-shape apps do not dispatch through /run)"
        ) from None
    try:
        if composite:
            return _composite_answer(runs.start_composite(name, inputs))
        started = runs.start(name, inputs, await_completion, timeout_seconds)
    except MissingInput as exc:
        raise ValueError(str(exc)) from None
    except NoBuilder:
        raise ValueError(_no_builder_text(name, composite)) from None
    except BuilderFailed as exc:
        raise ValueError(str(exc)) from None
    if started.status == RunStatus.FINALISED:
        record_root = str(started.record_root)
        return {
            "run_id": started.run_id,
            "child_root": record_root,
            "status": "finalised",
            "output": terminal_output(record_root),
        }
    return {
        "run_id": started.run_id,
        "record_root": str(started.record_root),
        "status": str(started.status),
    }


def _run_topology_poll_impl(
    runs: ApplicationRuns, args: RunTopologyPollArgs, ctx: ToolContext | None = None
) -> dict[str, Any]:
    name = str(require_argument(args.name, "name", TOOL_NAME_RUN_TOPOLOGY_POLL))
    run_id = str(require_argument(args.run_id, "run_id", TOOL_NAME_RUN_TOPOLOGY_POLL))
    try:
        report = runs.status(run_id)
    except UnknownRun:
        raise ValueError(
            f"unknown run_id {run_id!r} (started via await_completion=false?)"
        ) from None
    return {
        "run_id": run_id,
        "status": report.status,
        "record_root": str(report.record_root),
        "elapsed_seconds": report.elapsed_seconds,
        "application": name,
        **({"output": report.output} if report.output is not None else {}),
    }


def make_run_topology(runs: ApplicationRuns) -> Tool:
    return Tool(
        name=TOOL_NAME_RUN_TOPOLOGY,
        describe=(
            f"{TOOL_NAME_RUN_TOPOLOGY}(name, inputs, await_completion?=true, "
            "timeout_seconds?) -> "
            "{output, child_root, run_id} on completion OR {run_id, "
            "record_root, status:'running'} when await_completion=false"
        ),
        deterministic=False,
        run=partial(_run_topology_impl, runs),
        schema=_RUN_TOPOLOGY_SCHEMA,
        args_type=RunTopologyArgs,
    )


def make_run_topology_poll(runs: ApplicationRuns) -> Tool:
    return Tool(
        name=TOOL_NAME_RUN_TOPOLOGY_POLL,
        describe=(
            f"{TOOL_NAME_RUN_TOPOLOGY_POLL}(name, run_id) -> "
            "{status, record_root, output?, elapsed_seconds}"
        ),
        deterministic=False,
        run=partial(_run_topology_poll_impl, runs),
        schema=_RUN_TOPOLOGY_POLL_SCHEMA,
        args_type=RunTopologyPollArgs,
    )
