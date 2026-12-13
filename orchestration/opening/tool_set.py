# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's tools: the full suite narrowed to the allow-list with its bash companions, and the
program's own tools added after it, in the order a model reads them."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from substrate.agents.tools.background_tasks import TaskTable
from substrate.agents.tools.record_tools import make_inspect_record
from substrate.agents.tools.suite import file_and_shell_suite
from substrate.agents.tools.tool import Tool, ToolContext

from orchestration import state_folders
from orchestration.delegation.delegate_tool import make_delegate
from orchestration.inputs.interrupt import Interrupter
from orchestration.registry.catalog import SessionCatalog
from orchestration.registry.manifest import SessionManifest
from orchestration.registry.name_index import NameIndex
from orchestration.session_runs import build, review, run_tool
from orchestration.session_runs.run_table import RunTable
from orchestration.vocabulary.kinds import (
    SUBSTRATE_LAUNCH_VARS,
    TOOL_NAME_BUILD,
    TOOL_NAME_REVIEW,
    TOOL_NAME_RUN,
)
from orchestration.skills import make_skill_tool
from orchestration.tools.listings import (
    make_list_applications,
    make_list_records,
    make_list_sessions,
    make_list_topologies,
)
from orchestration.tools.run_topology import (
    ApplicationRuns,
    make_run_topology,
    make_run_topology_poll,
)
from orchestration.turns.dispatcher import TurnDispatcher

BASH_COMPANIONS = frozenset({"bash_output", "bash_stop", "bash_tasks"})


def allowed_tool_names(allow_list: Sequence[str] | None) -> set[str] | None:
    if not allow_list:
        return None
    allowed = set(allow_list)
    if "bash" in allowed:
        allowed |= BASH_COMPANIONS
    return allowed


def narrow(tools: dict[str, Tool], allow_list: Sequence[str] | None) -> dict[str, Tool]:
    allowed = allowed_tool_names(allow_list)
    if allowed is None:
        return tools
    return {name: tool for name, tool in tools.items() if name in allowed}


def narrowed_suite(manifest: SessionManifest, tasks: TaskTable) -> dict[str, Tool]:
    suite = file_and_shell_suite(
        Path(manifest.workspace),
        owner=manifest.session_id,
        tasks=tasks,
        environment_exclusions=SUBSTRATE_LAUNCH_VARS,
    )
    return narrow(suite, manifest.tools)


def session_tool_set(
    manifest: SessionManifest,
    *,
    model_class: str,
    tasks: TaskTable,
    runs: RunTable,
    applications: dict[str, Any],
    one_shot_runs: ApplicationRuns,
    catalog: SessionCatalog,
    names: NameIndex,
    dispatcher: TurnDispatcher,
    interrupter: Interrupter,
    start_build: Callable[[build.Card, ToolContext | None], tuple[str, str]],
    start_review: Callable[[str, list[str], str, ToolContext | None], list[str]],
) -> dict[str, Tool]:
    workspace = Path(manifest.workspace)
    tools: dict[str, Tool] = {
        **narrowed_suite(manifest, tasks),
        "run_topology": make_run_topology(one_shot_runs),
        "run_topology_poll": make_run_topology_poll(one_shot_runs),
        "inspect_record": make_inspect_record(),
        "list_records": make_list_records(state_folders.sessions_base()),
        "list_topologies": make_list_topologies(sorted(applications)),
        "list_applications": make_list_applications(applications),
        "list_sessions": make_list_sessions(catalog),
        "delegate": make_delegate(
            catalog=catalog,
            names=names,
            dispatcher=dispatcher,
            interrupter=interrupter,
            parent_session_id=manifest.session_id,
            parent_record_root=Path(manifest.record_root),
        ),
        TOOL_NAME_BUILD: build.make_build_tool(start_build, workspace),
        TOOL_NAME_REVIEW: review.make_review_tool(start_review),
        TOOL_NAME_RUN: run_tool.make_run_tool(manifest.session_id, runs),
    }
    tools["skill"] = make_skill_tool(workspace, model_class)
    return narrow(tools, manifest.tools)
