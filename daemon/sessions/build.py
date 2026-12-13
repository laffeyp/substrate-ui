# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Building a session: its tools, its topology from the manifest, and the build and review runs it
starts."""

from __future__ import annotations

import functools
import json
import uuid
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

import msgspec
from substrate_boundary import (
    HANDOFF_DEFAULT,
    LENGTH_DEFAULT,
    TONE_DEFAULT,
    SUBSTRATE_LAUNCH_VARS,
    build,
    class_variant,
    file_and_shell_suite,
    make_delegate,
    make_skill_tool,
    review,
    run_tool,
    session_baseline,
)

from orchestration import state_folders
from orchestration.drivers.cli_versions import cache_layout_refusal
from orchestration.sessions import Sessions
from orchestration.tools.listings import (
    make_list_applications,
    make_list_records,
    make_list_sessions,
    make_list_topologies,
)
from orchestration.tools.run_topology import make_run_topology, make_run_topology_poll
from orchestration.workspace.folder import resolve_workspace_argument

if TYPE_CHECKING:
    from daemon.app_state import App


def _tools_for_manifest(manifest: Any, tasks: Any) -> dict[str, Any]:

    all_tools = file_and_shell_suite(
        Path(manifest.workspace),
        owner=manifest.session_id,
        tasks=tasks,
        environment_exclusions=SUBSTRATE_LAUNCH_VARS,
    )
    allowed = _allowed_tool_names(manifest)
    if allowed is None:
        return all_tools
    return {name: tool for name, tool in all_tools.items() if name in allowed}


def _allowed_tool_names(manifest: Any) -> set[str] | None:
    if not manifest.tools:
        return None
    allowed = set(manifest.tools)
    if "bash" in allowed:
        allowed |= {"bash_output", "bash_stop", "bash_tasks"}
    return allowed


def build_session_topology_from_manifest(
    app: App, manifest: Any, first_turn_user_message: Any = None
) -> Any:
    from substrate_boundary import session_topology
    from substrate_boundary import resolve_driver_context

    if isinstance(manifest, msgspec.Struct) and str(cast(Any, manifest).workspace).startswith("~"):
        manifest = msgspec.structs.replace(
            manifest, workspace=resolve_workspace_argument(cast(Any, manifest).workspace)
        )

    responder = app.responders.responder(
        manifest.driver,
        manifest.driver_params,
        workspace=manifest.workspace,
        session_id=manifest.session_id,
    )
    mcp_on = bool(
        app.responders.mcp_flags(manifest.driver, manifest.session_id, manifest.workspace)
    )
    if mcp_on:
        app.responders.write_mcp_config(manifest.driver, manifest.session_id, manifest.workspace)
    sessions = cast(Sessions, app.sessions)
    session_tools = _tools_for_manifest(manifest, app.tasks)
    from substrate_boundary import daemon_client as _substrate_daemon
    from substrate_boundary import make_inspect_record

    session_tools = {
        **session_tools,
        "run_topology": make_run_topology(_substrate_daemon),
        "run_topology_poll": make_run_topology_poll(_substrate_daemon),
        "inspect_record": make_inspect_record(),
        "list_records": make_list_records(state_folders.sessions_base()),
        "list_topologies": make_list_topologies(sorted(app.applications)),
        "list_applications": make_list_applications(app.applications),
        "list_sessions": make_list_sessions(sessions.catalog),
        "delegate": make_delegate(
            catalog=sessions.catalog,
            names=sessions.names,
            dispatcher=sessions.dispatcher,
            interrupter=sessions.interrupter,
            parent_session_id=manifest.session_id,
            parent_record_root=Path(manifest.record_root),
        ),
        build.BUILD_TOOL_NAME: build.make_build_tool(
            functools.partial(_start_build, app, manifest), Path(manifest.workspace)
        ),
        review.REVIEW_TOOL_NAME: review.make_review_tool(
            functools.partial(_start_review, app, manifest)
        ),
        run_tool.RUN_TOOL_NAME: run_tool.make_run_tool(manifest.session_id, app.runs),
    }
    model_class = app.ollama_probe.model_class(manifest.driver)
    session_tools["skill"] = make_skill_tool(Path(manifest.workspace), model_class)
    allowed = _allowed_tool_names(manifest)
    if allowed is not None:
        session_tools = {name: tool for name, tool in session_tools.items() if name in allowed}
    context_tokens, context_source = resolve_driver_context(
        manifest.driver, responder, cache=app.driver_context_cache
    )
    topo = session_topology(
        driver=responder,
        driver_name=manifest.driver,
        driver_context_tokens=context_tokens,
        driver_context_source=context_source,
        length=manifest.length or LENGTH_DEFAULT,
        tone=manifest.tone or TONE_DEFAULT,
        handoff=manifest.handoff or HANDOFF_DEFAULT,
        seed=manifest.seed,
        tools=session_tools,
        per_turn=manifest.per_turn,
        max_turns=200,
        turn_max_steps=200,
        session_id=manifest.session_id,
        workspace_path=manifest.workspace,
        workspace_shape=manifest.workspace_shape,
        bundle=manifest.bundle,
        parent_session_id=manifest.composite_of,
        script=[(str(t), list(a)) for t, a in (manifest.driver_params or {})["script"]]
        if manifest.driver == "deterministic" and (manifest.driver_params or {}).get("script")
        else None,
        first_turn_user_message=first_turn_user_message,
        continued_session=(
            json.loads(Path(manifest.continued_session).read_text(encoding="utf-8"))
            if getattr(manifest, "continued_session", None)
            else None
        ),
        mcp=mcp_on,
        channels=sessions.channels,
        tasks=app.tasks,
        runs=app.runs,
        language=manifest.language,
        role=class_variant(manifest.role, model_class)
        if manifest.role == "default"
        else manifest.role,
        role_repo_root=Path(manifest.workspace),
        baseline=session_baseline(
            manifest.workspace,
            manifest.driver,
            tuple(str(a) for a in getattr(responder, "command", ())),
        ),
        cache_layout=cache_layout_refusal(manifest.driver, manifest.driver_params) is None
        and bool((manifest.driver_params or {}).get("cache_layout")),
        memory=True,
        model_class=model_class,
    )
    return topo


def _run_driver(app: App, manifest: Any) -> tuple[Callable[[Path], Any], int]:
    from substrate_boundary import resolve_driver_context

    def driver_for(worktree: Path) -> Any:
        return app.responders.responder(
            manifest.driver, manifest.driver_params, workspace=str(worktree)
        )

    tokens, _ = resolve_driver_context(
        manifest.driver,
        driver_for(Path(manifest.workspace)),
        cache=app.driver_context_cache,
    )
    return driver_for, tokens


def _start_build(app: App, manifest: Any, card: Any, ctx: Any = None) -> tuple[str, str]:
    driver_for, tokens = _run_driver(app, manifest)
    base = state_folders.sessions_base()
    return build.start_build(
        app.runs,
        owner=manifest.session_id,
        run_id=f"r_{uuid.uuid4().hex[:12]}",
        repo=Path(manifest.workspace),
        card=card,
        driver_for=driver_for,
        driver_name=manifest.driver,
        driver_context_tokens=tokens,
        model_class=app.ollama_probe.model_class(manifest.driver),
        bundle=manifest.bundle,
        worktrees=base / "wt",
        records=base / "runs",
        ctx=ctx,
        tasks=app.tasks,
    )


def _start_review(
    app: App, manifest: Any, target: str, styles: list[str], focus: str, ctx: Any = None
) -> list[str]:
    driver_for, tokens = _run_driver(app, manifest)
    base = state_folders.sessions_base()
    return review.start_review(
        app.runs,
        owner=manifest.session_id,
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
        ctx=ctx,
    )
