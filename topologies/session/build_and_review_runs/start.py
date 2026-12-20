# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Starting a build or a review for a session: the driver each run's worktree gets, the folders the
runs write to and the ids they take."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any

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
from topologies.session.build_and_review_runs.run_table import RunTable


def run_driver(
    manifest: SessionManifest, responders: Responders, context_cache: DriverContextCache
) -> tuple[Callable[[Path], Any], int]:

    def driver_for(worktree: Path) -> Any:
        return responders.responder(
            manifest.driver, manifest.driver_params, workspace=str(worktree)
        )

    tokens, _ = resolve_driver_context(
        manifest.driver, driver_for(Path(manifest.workspace)), cache=context_cache
    )
    return driver_for, tokens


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
    driver_for, tokens = run_driver(manifest, responders, context_cache)
    base = state_folders.sessions_base()
    return build.start_build(
        runs,
        parent=ParentLink(manifest.session_id),
        run_id=f"r_{uuid.uuid4().hex[:12]}",
        repo=Path(manifest.workspace),
        card=card,
        driver_for=driver_for,
        driver_name=manifest.driver,
        driver_context_tokens=tokens,
        model_class=ollama_probe.model_class(manifest.driver),
        bundle=manifest.bundle,
        worktrees=base / "wt",
        records=base / "runs",
        ctx=tool_context,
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
    driver_for, tokens = run_driver(manifest, responders, context_cache)
    base = state_folders.sessions_base()
    return review.start_review(
        runs,
        parent=ParentLink(manifest.session_id),
        run_id=f"r_{uuid.uuid4().hex[:12]}",
        repo=Path(manifest.workspace),
        target=target,
        styles=styles,
        focus=focus,
        driver_for=driver_for,
        driver_name=manifest.driver,
        driver_context_tokens=tokens,
        worktrees=base / "wt",
        records=base / "runs",
        ctx=tool_context,
    )
