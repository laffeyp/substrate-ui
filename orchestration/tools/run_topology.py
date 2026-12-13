# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The run_topology and run_topology_poll tools: start an application through the daemon's client
and read its status."""

from __future__ import annotations

from collections.abc import Mapping
from functools import partial
from typing import Any, Final, Protocol

from msgspec import UNSET, Struct
from substrate import RunStatus, terminal_output
from substrate.agents.tools.tool import Tool, ToolContext, require_argument

TOOL_NAME_RUN_TOPOLOGY: Final[str] = "run_topology"
TOOL_NAME_RUN_TOPOLOGY_POLL: Final[str] = "run_topology_poll"


class DaemonClient(Protocol):
    def run_topology(
        self,
        application_name: str,
        inputs: dict[str, Any],
        *,
        bundle: str | None = ...,
        baseline: dict[str, Any] | None = ...,
        context: dict[str, Any] | None = ...,
        await_completion: bool = ...,
        timeout_seconds: float = ...,
    ) -> dict[str, Any]: ...

    def topology_status(self, application_name: str, run_id: str) -> dict[str, Any]: ...


_RUN_TOPOLOGY_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "name": {"type": "string"},
        "inputs": {"type": "object"},
        "bundle": {"type": "string"},
        "baseline": {"type": "object"},
        "context": {"type": "object"},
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
    bundle: Any = None
    baseline: Any = None
    context: Any = None
    await_completion: Any = UNSET
    timeout_seconds: Any = UNSET


class RunTopologyPollArgs(Struct, frozen=True):
    name: Any = UNSET
    run_id: Any = UNSET


def _run_topology_impl(
    daemon_client: DaemonClient, args: RunTopologyArgs, ctx: ToolContext | None = None
) -> dict[str, Any]:
    name = str(require_argument(args.name, "name", TOOL_NAME_RUN_TOPOLOGY))
    inputs = require_argument(args.inputs, "inputs", TOOL_NAME_RUN_TOPOLOGY)
    if not isinstance(inputs, Mapping):
        raise ValueError(
            f"{TOOL_NAME_RUN_TOPOLOGY}: `inputs` must be an object; got {type(inputs).__name__}"
        )
    inputs = dict(inputs)
    kwargs: dict[str, Any] = {}
    if args.bundle is not None:
        kwargs["bundle"] = str(args.bundle)
    if args.baseline is not None:
        kwargs["baseline"] = args.baseline
    if args.context is not None:
        kwargs["context"] = args.context
    if args.await_completion is not UNSET:
        kwargs["await_completion"] = bool(args.await_completion)
    if args.timeout_seconds is not UNSET:
        kwargs["timeout_seconds"] = float(args.timeout_seconds)
    response = daemon_client.run_topology(name, inputs, **kwargs)
    if response.get("status") == RunStatus.FINALISED:
        record_root = response["record_root"]
        output = terminal_output(record_root)
        return {
            "run_id": response["run_id"],
            "child_root": record_root,
            "status": "finalised",
            "output": output,
        }
    return {
        "run_id": response["run_id"],
        "record_root": response["record_root"],
        "status": response.get("status", "running"),
    }


def _run_topology_poll_impl(
    daemon_client: DaemonClient, args: RunTopologyPollArgs, ctx: ToolContext | None = None
) -> dict[str, Any]:
    name = str(require_argument(args.name, "name", TOOL_NAME_RUN_TOPOLOGY_POLL))
    run_id = str(require_argument(args.run_id, "run_id", TOOL_NAME_RUN_TOPOLOGY_POLL))
    response = daemon_client.topology_status(name, run_id)
    return response


def make_run_topology(daemon_client: DaemonClient) -> Tool:
    return Tool(
        name=TOOL_NAME_RUN_TOPOLOGY,
        describe=(
            f"{TOOL_NAME_RUN_TOPOLOGY}(name, inputs, bundle?, baseline?, context?, "
            "await_completion?=true, timeout_seconds?=600) -> "
            "{output, child_root, run_id} on completion OR {run_id, "
            "record_root, status:'running'} when await_completion=false"
        ),
        deterministic=False,
        run=partial(_run_topology_impl, daemon_client),
        schema=_RUN_TOPOLOGY_SCHEMA,
        args_type=RunTopologyArgs,
    )


def make_run_topology_poll(daemon_client: DaemonClient) -> Tool:
    return Tool(
        name=TOOL_NAME_RUN_TOPOLOGY_POLL,
        describe=(
            f"{TOOL_NAME_RUN_TOPOLOGY_POLL}(name, run_id) -> "
            "{status, record_root, output?, elapsed_seconds}"
        ),
        deterministic=False,
        run=partial(_run_topology_poll_impl, daemon_client),
        schema=_RUN_TOPOLOGY_POLL_SCHEMA,
        args_type=RunTopologyPollArgs,
    )
