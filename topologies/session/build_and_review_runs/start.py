# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Starting a build or a review for a session: the driver each run's worktree gets, the folders the
runs write to and the ids they take."""

from __future__ import annotations

import uuid
from pathlib import Path

from substrate_language_models.model_call import Responder
from substrate_tools.background_tasks import TaskTable
from substrate_tools.tool import ToolContext

from topologies.session.session_management import state_folders
from topologies.session.model_drivers.context_window import read_context_window
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders
from topologies.session.model_drivers.responders import window_under_settings
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.build_and_review_runs import build
from topologies.session.build_and_review_runs import review
from topologies.session.build_and_review_runs.run_specification import RunDriver
from topologies.session.build_and_review_runs.run_table import CallerRuns
from topologies.session.build_and_review_runs.run_table import RunTable


def run_driver(
    manifest: SessionManifest, responders: Responders, ollama_probe: OllamaProbe
) -> RunDriver:
    def for_worktree(worktree: Path) -> Responder:
        return responders.responder(
            manifest.driver, manifest.driver_params, workspace=str(worktree)
        )

    window = read_context_window(
        manifest.driver,
        for_worktree(Path(manifest.workspace)),
        list_models=responders.list_models,
    )
    lowered = window_under_settings(window, manifest.driver_params)
    return RunDriver(
        manifest.driver, lowered, for_worktree, ollama_probe.tools_withheld(manifest.driver)
    )


def runs_of(
    manifest: SessionManifest, runs: RunTable, tool_context: ToolContext | None
) -> CallerRuns:
    base = state_folders.sessions_base()
    return CallerRuns(
        runs,
        ParentLink(manifest.session_id),
        worktrees=base / state_folders.WORKTREES_FOLDER,
        records=base / "runs",
        tool_context=tool_context,
    )


def new_run_id() -> str:
    return f"r_{uuid.uuid4().hex[:12]}"


def start_build(
    manifest: SessionManifest,
    card: build.Card,
    tool_context: ToolContext | None = None,
    *,
    runs: RunTable,
    tasks: TaskTable,
    responders: Responders,
    ollama_probe: OllamaProbe,
) -> tuple[str, str]:
    return build.start_build(
        runs_of(manifest, runs, tool_context),
        run_id=new_run_id(),
        repo=Path(manifest.workspace),
        card=card,
        driver=run_driver(manifest, responders, ollama_probe),
        model_class=ollama_probe.model_class(manifest.driver),
        bundle=manifest.bundle,
        tasks=tasks,
    )


def start_review(
    manifest: SessionManifest,
    target: str,
    styles: list[str],
    focus: str,
    tool_context: ToolContext | None = None,
    *,
    runs: RunTable,
    responders: Responders,
    ollama_probe: OllamaProbe,
) -> list[str]:
    return review.start_review(
        runs_of(manifest, runs, tool_context),
        run_id=new_run_id(),
        repo=Path(manifest.workspace),
        target=target,
        styles=styles,
        focus=focus,
        driver=run_driver(manifest, responders, ollama_probe),
    )
