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
from topologies.session.model_drivers.context_window import DriverContextCache
from topologies.session.model_drivers.context_window import resolve_driver_context
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.build_and_review_runs import build
from topologies.session.build_and_review_runs import review
from topologies.session.build_and_review_runs.run_specification import RunDriver
from topologies.session.build_and_review_runs.run_table import CallerRuns
from topologies.session.build_and_review_runs.run_table import RunTable


def run_driver(
    manifest: SessionManifest, responders: Responders, context_cache: DriverContextCache
) -> RunDriver:
    def for_worktree(worktree: Path) -> Responder:
        return responders.responder(
            manifest.driver, manifest.driver_params, workspace=str(worktree)
        )

    tokens, _source = resolve_driver_context(
        manifest.driver, for_worktree(Path(manifest.workspace)), cache=context_cache
    )
    return RunDriver(manifest.driver, tokens, for_worktree)


def runs_of(
    manifest: SessionManifest, runs: RunTable, tool_context: ToolContext | None
) -> CallerRuns:
    base = state_folders.sessions_base()
    return CallerRuns(
        runs,
        ParentLink(manifest.session_id),
        worktrees=base / "wt",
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
    context_cache: DriverContextCache,
) -> tuple[str, str]:
    return build.start_build(
        runs_of(manifest, runs, tool_context),
        run_id=new_run_id(),
        repo=Path(manifest.workspace),
        card=card,
        driver=run_driver(manifest, responders, context_cache),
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
    context_cache: DriverContextCache,
) -> list[str]:
    driver = run_driver(manifest, responders, context_cache)
    base = state_folders.sessions_base()
    return review.start_review(
        runs,
        parent=ParentLink(manifest.session_id),
        run_id=f"r_{uuid.uuid4().hex[:12]}",
        repo=Path(manifest.workspace),
        target=target,
        styles=styles,
        focus=focus,
        driver_for=driver.for_worktree,
        driver_name=driver.name,
        driver_context_tokens=driver.context_tokens,
        worktrees=base / "wt",
        records=base / "runs",
        ctx=tool_context,
    )
