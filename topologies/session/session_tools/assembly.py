# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's tools: the full suite narrowed to the allow-list with its bash companions, and the
program's own tools added after it, in the order a model reads them."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from substrate.tools.background_tasks import TaskTable
from substrate.tools.calculator import CALCULATOR
from substrate.tools.record_tools import make_inspect_record
from substrate.tools.suite import file_and_shell_suite
from substrate.tools.tool import (
    TOOL_NAME_BASH,
    TOOL_NAME_BASH_OUTPUT,
    TOOL_NAME_BASH_STOP,
    TOOL_NAME_BASH_TASKS,
    Tool,
    ToolContext,
)

from topologies.session.session_management import state_folders
from topologies.session.child_session_delegation.delegate_tool import make_delegate
from topologies.session.session_inputs.interrupt import Interrupter
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.name_index import NameIndex
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.build_and_review_runs import build
from topologies.session.build_and_review_runs import review
from topologies.session.build_and_review_runs import run_tool
from topologies.session.build_and_review_runs.run_table import RunTable
from topologies.session.session_vocabulary.kinds import SUBSTRATE_LAUNCH_VARS
from topologies.session.prompt_assembly.model_skills.skills import make_skill_tool
from topologies.session.session_tools.listings import make_list_applications
from topologies.session.session_tools.listings import make_list_records
from topologies.session.session_tools.listings import make_list_sessions
from topologies.session.session_tools.listings import make_list_topologies
from topologies.session.session_tools.run_topology import ApplicationStarter
from topologies.session.session_tools.run_topology import make_run_topology
from topologies.session.session_tools.run_topology import make_run_topology_poll
from topologies.session.turn_execution.dispatcher import TurnDispatcher

BASH_COMPANIONS = frozenset({TOOL_NAME_BASH_OUTPUT, TOOL_NAME_BASH_STOP, TOOL_NAME_BASH_TASKS})


def allowed_tool_names(allow_list: Sequence[str] | None) -> set[str] | None:
    if not allow_list:
        return None
    allowed = set(allow_list)
    if TOOL_NAME_BASH in allowed:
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
    return narrow({**CALCULATOR, **suite}, manifest.tools)


def session_tool_set(
    manifest: SessionManifest,
    *,
    model_class: str,
    tasks: TaskTable,
    runs: RunTable,
    applications: dict[str, Any],
    one_shot_runs: ApplicationStarter,
    catalog: SessionCatalog,
    names: NameIndex,
    dispatcher: TurnDispatcher,
    interrupter: Interrupter,
    start_build: Callable[[build.Card, ToolContext | None], tuple[str, str]],
    start_review: Callable[[str, list[str], str, ToolContext | None], list[str]],
) -> dict[str, Tool]:
    workspace = Path(manifest.workspace)
    program_tools = [
        make_run_topology(one_shot_runs),
        make_run_topology_poll(one_shot_runs),
        make_inspect_record(),
        make_list_records(state_folders.sessions_base()),
        make_list_topologies(sorted(applications)),
        make_list_applications(applications),
        make_list_sessions(catalog),
        make_delegate(
            catalog=catalog,
            names=names,
            dispatcher=dispatcher,
            interrupter=interrupter,
            parent_session_id=manifest.session_id,
            parent_record_root=Path(manifest.record_root),
        ),
        build.make_build_tool(start_build, workspace),
        review.make_review_tool(start_review),
        run_tool.make_run_tool(ParentLink(manifest.session_id), runs),
        make_skill_tool(workspace, model_class),
    ]
    tools = {**narrowed_suite(manifest, tasks), **{tool.name: tool for tool in program_tools}}
    return narrow(tools, manifest.tools)
