# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Starting a build or a review for a session: the driver each run's worktree gets, the folders the
runs write to and the ids they take."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any

from substrate.agents.tools.background_tasks import TaskTable
from substrate.agents.tools.tool import ToolContext

from orchestration import state_folders
from orchestration.drivers.context_window import DriverContextCache, resolve_driver_context
from orchestration.drivers.ollama_probe import OllamaProbe
from orchestration.drivers.responders import Responders
from orchestration.registry.manifest import SessionManifest
from orchestration.runs.run_record import ParentLink
from orchestration.session_runs import build, review
from orchestration.session_runs.run_table import RunTable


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
