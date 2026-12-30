# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A manifest as a session's topology: which manifest field feeds which setting of its
`SessionConfig`, the workspace a `~` names, and the continued session file."""

from __future__ import annotations

import functools
import json
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

import msgspec
from substrate import Topology
from substrate_tools.background_tasks import TaskTable
from substrate_tools.tool import Tool

from topologies.session.events import UserMessage
from topologies.session.model_drivers.cli_versions import cache_layout_refusal
from topologies.session.model_drivers.model_class import class_variant
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders
from topologies.session.model_drivers.responders import window_under_settings
from topologies.session.session_inputs.interrupt import Interrupter
from topologies.session.model_drivers.mcp_channel import McpChannels
from topologies.session.build_and_review_runs import start as run_starters
from topologies.session.session_tools.assembly import session_tool_set
from topologies.session.prompt_assembly.baseline import session_baseline
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.name_index import NameIndex
from topologies.session.configuration import SessionConfig
from topologies.session.topology import SessionTopology
from topologies.session.build_and_review_runs.run_table import RunTable
from topologies.session.session_tools.run_topology import ApplicationStarter
from topologies.session.turn_execution.dispatcher import TurnDispatcher
from topologies.session.session_vocabulary.controls import HANDOFF_DEFAULT
from topologies.session.session_vocabulary.controls import LENGTH_DEFAULT
from topologies.session.session_vocabulary.controls import TONE_DEFAULT
from topologies.session.workspace_access.folder import resolve_workspace_argument

MAX_TURNS = 200
TURN_MAX_STEPS = 200


class SessionOwners(Protocol):
    catalog: SessionCatalog
    names: NameIndex
    dispatcher: TurnDispatcher
    interrupter: Interrupter
    channels: McpChannels


@dataclass(frozen=True)
class SessionOpening:
    responders: Responders
    ollama_probe: OllamaProbe
    tasks: TaskTable
    runs: RunTable
    applications: Callable[[], dict[str, Any]]
    one_shot_runs: ApplicationStarter
    sessions: SessionOwners


def expanded_workspace(manifest: SessionManifest) -> SessionManifest:
    if str(manifest.workspace).startswith("~"):
        return msgspec.structs.replace(
            manifest, workspace=resolve_workspace_argument(manifest.workspace)
        )
    return manifest


def scripted_turns(manifest: SessionManifest) -> list[tuple[str, list[Any]]] | None:
    script = (manifest.driver_params or {}).get("script")
    if manifest.driver != "deterministic" or not script:
        return None
    return [(str(tool), list(arguments)) for tool, arguments in script]


def continued_session_of(manifest: SessionManifest) -> dict[str, Any] | None:
    if not manifest.continued_session:
        return None
    continued: dict[str, Any] = json.loads(
        Path(manifest.continued_session).read_text(encoding="utf-8")
    )
    return continued


def _offers_tools_over_mcp(responders: Responders, manifest: SessionManifest) -> bool:
    session = (manifest.driver, manifest.session_id, manifest.workspace)
    if not responders.mcp_flags(*session):
        return False
    responders.write_mcp_config(*session)
    return True


def _tools_withheld(probe: OllamaProbe, model: str) -> str:
    if probe.takes_tools(model):
        return ""
    listed = ", ".join(probe.capabilities(model))
    return f"{model} declares no tools in Ollama's /api/show (capabilities: {listed})"


def _tools_of(
    opening: SessionOpening, manifest: SessionManifest, model_class: str
) -> dict[str, Tool]:
    sessions, responders = opening.sessions, opening.responders
    return session_tool_set(
        manifest,
        model_class=model_class,
        tasks=opening.tasks,
        runs=opening.runs,
        applications=opening.applications(),
        one_shot_runs=opening.one_shot_runs,
        catalog=sessions.catalog,
        names=sessions.names,
        dispatcher=sessions.dispatcher,
        interrupter=sessions.interrupter,
        start_build=functools.partial(
            run_starters.start_build,
            manifest,
            runs=opening.runs,
            tasks=opening.tasks,
            responders=responders,
            ollama_probe=opening.ollama_probe,
        ),
        start_review=functools.partial(
            run_starters.start_review,
            manifest,
            runs=opening.runs,
            responders=responders,
        ),
    )


def topology_from_manifest(
    opening: SessionOpening,
    manifest: SessionManifest,
    first_turn_user_message: UserMessage | None = None,
) -> Topology:
    manifest = expanded_workspace(manifest)
    responders = opening.responders
    responder = responders.responder(
        manifest.driver,
        manifest.driver_params,
        workspace=manifest.workspace,
        session_id=manifest.session_id,
    )
    mcp_on = _offers_tools_over_mcp(responders, manifest)
    model_class = opening.ollama_probe.model_class(manifest.driver)
    tools_withheld = _tools_withheld(opening.ollama_probe, manifest.driver)
    session_tools = {} if tools_withheld else _tools_of(opening, manifest, model_class)
    window = window_under_settings(
        responders.context_window_of(manifest.driver, responder), manifest.driver_params
    )
    link = manifest.run_record.parent
    config = SessionConfig(
        driver=responder,
        driver_name=manifest.driver,
        context_window=window.context_window,
        max_output_tokens=window.max_output_tokens,
        context_window_source=window.context_window_source,
        length=manifest.length or LENGTH_DEFAULT,
        tone=manifest.tone or TONE_DEFAULT,
        handoff=manifest.handoff or HANDOFF_DEFAULT,
        seed=manifest.seed,
        tools=session_tools,
        tools_withheld=tools_withheld,
        per_turn=manifest.per_turn,
        max_turns=MAX_TURNS,
        turn_max_steps=TURN_MAX_STEPS,
        session_id=manifest.session_id,
        workspace_path=manifest.workspace,
        workspace_shape=manifest.workspace_shape,
        bundle=manifest.bundle,
        parent_session_id=link.session_id if link is not None else None,
        script=scripted_turns(manifest),
        first_turn_user_message=first_turn_user_message,
        continued_session=continued_session_of(manifest),
        mcp=mcp_on,
        channels=opening.sessions.channels,
        tasks=opening.tasks,
        runs=opening.runs,
        language=manifest.language,
        role=class_variant(manifest.role, model_class)
        if manifest.role == "default"
        else manifest.role,
        role_repo_root=Path(manifest.workspace),
        baseline=session_baseline(
            manifest.workspace,
            manifest.driver,
            tuple(str(argument) for argument in getattr(responder, "command", ())),
        ),
        cache_layout=cache_layout_refusal(manifest.driver, manifest.driver_params) is None
        and bool((manifest.driver_params or {}).get("cache_layout")),
        memory=True,
        model_class=model_class,
    )
    return SessionTopology(config=config)
