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
    SessionRegistry,
    build,
    class_variant,
    file_and_shell_suite,
    make_delegate,
    make_skill_tool,
    review,
    run_hold,
    session_baseline,
)

from daemon import paths
from daemon.drivers import resolver
from daemon.drivers.cli_versions import cache_layout_refusal
from daemon.drivers.resolver import mcp_flags, write_mcp_config
from daemon.workspace.target import resolve_workspace_arg

if TYPE_CHECKING:
    from daemon.app_state import App


def _tools_for_manifest(manifest: Any, tasks: Any) -> dict[str, Any]:
    """The tool dict a session topology binds: the full suite, narrowed to `manifest.tools`.

    `manifest.tools` None or empty gives the full suite; ("read_file", "grep") gives those two.
    A name in the allow-list that is not in the full suite is dropped.
    """

    # The session id owns the bash tool's background tasks: this session's tools see only its
    # tasks, and ending or deleting the session stops them.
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
    """The session's tool allow-list, or None for unrestricted. It governs every tool the session
    binds, the substrate toolkit (delegate, run_topology, ...) included."""
    if not manifest.tools:
        return None
    allowed = set(manifest.tools)
    if "bash" in allowed:  # a task the model can start, it must be able to read and stop
        allowed |= {"bash_output", "bash_stop", "bash_tasks"}
    return allowed


def build_session_topology_from_manifest(
    app: App, manifest: Any, first_turn_user_message: Any = None
) -> Any:
    """The `session_topology_factory` closure the SessionRegistry calls per turn: rebuilds the
    session topology from a manifest's driver string, workspace, seed and session_id.

    `first_turn_user_message` is the first turn's UserMessage, fed to the topology's
    `first_message` producer when `turn_sync` finds an empty record and runs `Runtime.run(...)`.
    On later turns it is None, the topology has no `first_message` producer, and
    `Runtime.resume(topology, resume_event=UserMessage)` continues the run.
    """
    from substrate_boundary import session_topology
    from substrate_boundary import resolve_driver_context

    # A session opened before workspaces were expanded at open stores `~/.substrate/sandbox`; a CLI
    # driver given that as its cwd fails with FileNotFoundError every turn. Expand it once, by the
    # open's own rule, for every use below; the manifest on disk is unchanged.
    if isinstance(manifest, msgspec.Struct) and str(cast(Any, manifest).workspace).startswith("~"):
        manifest = msgspec.structs.replace(
            manifest, workspace=resolve_workspace_arg(cast(Any, manifest).workspace)
        )

    responder = resolver.daemon_driver_resolver(
        app,
        manifest.driver,
        manifest.driver_params,
        workspace=manifest.workspace,
        session_id=manifest.session_id,
    )
    # A harness driver given this daemon's MCP endpoint takes the session's tools as registered
    # MCP tools.
    mcp_on = bool(mcp_flags(app, manifest.driver, manifest.session_id, manifest.workspace))
    if mcp_on:
        write_mcp_config(app, manifest.driver, manifest.session_id, manifest.workspace)
    session_tools = _tools_for_manifest(manifest, app.tasks)
    # Add the substrate toolkit to every session's tools. The tools take an injected daemon client
    # and registries; the daemon binds its own here, so each session sees the current applications
    # catalog, session list and record dir.
    from substrate_boundary import daemon_client as _substrate_daemon
    from substrate_boundary import (
        make_inspect_record,
        make_list_applications,
        make_list_records,
        make_list_sessions,
        make_list_topologies,
        make_run_topology,
        make_run_topology_poll,
    )

    session_tools = {
        **session_tools,
        "run_topology": make_run_topology(_substrate_daemon),
        "run_topology_poll": make_run_topology_poll(_substrate_daemon),
        "inspect_record": make_inspect_record(),
        "list_records": make_list_records(paths.sessions_base()),
        "list_topologies": make_list_topologies(),
        "list_applications": make_list_applications(app.applications),
        "list_sessions": make_list_sessions(cast(SessionRegistry, app.registry)),
        # `delegate`: every child is a session in the registry, on this session's model unless the
        # call names another, with this session's bundle, controls and tools.
        "delegate": make_delegate(
            session_registry=cast(SessionRegistry, app.registry),
            parent_session_id=manifest.session_id,
            parent_record_root=Path(manifest.record_root),
        ),
        # The session holds the runs it starts. `build` works one task on a new branch, `review`
        # starts one reviewer per style; `run` stops, steps through and replays them.
        build.BUILD_TOOL_NAME: build.make_build_tool(
            functools.partial(_start_build, app, manifest), Path(manifest.workspace)
        ),
        review.REVIEW_TOOL_NAME: review.make_review_tool(
            functools.partial(_start_review, app, manifest)
        ),
        run_hold.RUN_TOOL_NAME: run_hold.make_run_tool(manifest.session_id, app.runs),
    }
    # The `skill` tool loads a named guide (dellm) when the user asks for it.
    model_class = resolver.model_class(manifest.driver)
    session_tools["skill"] = make_skill_tool(Path(manifest.workspace), model_class)
    allowed = _allowed_tool_names(manifest)
    if allowed is not None:
        session_tools = {name: tool for name, tool in session_tools.items() if name in allowed}
    # The context window and the layer it came from (CLI settings, documented, config, default).
    context_tokens, context_source = resolve_driver_context(
        manifest.driver, responder, cache=app.driver_context_cache
    )
    topo = session_topology(
        driver=responder,
        driver_name=manifest.driver,
        driver_context_tokens=context_tokens,
        driver_context_source=context_source,
        # The Length and Tone positions, at their defaults when the manifest names none.
        length=manifest.length or LENGTH_DEFAULT,
        tone=manifest.tone or TONE_DEFAULT,
        # How readily the model hands work to a topology.
        handoff=manifest.handoff or HANDOFF_DEFAULT,
        seed=manifest.seed,
        tools=session_tools,
        per_turn=manifest.per_turn,
        max_turns=200,
        # 200, matching max_turns: a distant backstop on a turn's steps, not a work limit. A cap of
        # 24 cut off a third of the installed app's real work turns.
        turn_max_steps=200,
        session_id=manifest.session_id,
        workspace_path=manifest.workspace,
        # The manifest fields the SessionStarted envelope's schema requires.
        workspace_shape=manifest.workspace_shape,
        # The guidance level was resolved at creation and is on the manifest; the session reads
        # that bundle every turn, with no per-turn remap by model class.
        bundle=manifest.bundle,
        parent_session_id=manifest.composite_of,
        # A deterministic session may carry its tool calls in its driver params. An empty script
        # still means scripted; no script param passes None.
        script=[(str(t), list(a)) for t, a in (manifest.driver_params or {})["script"]]
        if manifest.driver == "deterministic" and (manifest.driver_params or {}).get("script")
        else None,
        first_turn_user_message=first_turn_user_message,
        # The turns of the session this one continues.
        continued_session=(
            json.loads(Path(manifest.continued_session).read_text(encoding="utf-8"))
            if getattr(manifest, "continued_session", None)
            else None
        ),
        mcp=mcp_on,
        channels=app.registry.channels if app.registry is not None else None,
        tasks=app.tasks,
        runs=app.runs,
        # Each turn's language is measured before it returns, and LanguageProfile / LanguageDrift
        # land on the record. The manifest flag is the kill switch and reaches the next turn's
        # topology.
        language=manifest.language,
        # The role prompt resolves against the session's workspace, the same root the create-time
        # check uses.
        role=class_variant(manifest.role, model_class)
        if manifest.role == "default"
        else manifest.role,
        role_repo_root=Path(manifest.workspace),
        # The environment the model is told about, computed here because it reads git, the clock
        # and the platform. The session records it once, at open.
        baseline=session_baseline(
            manifest.workspace,
            manifest.driver,
            tuple(str(a) for a in getattr(responder, "command", ())),
        ),
        # The opt-in layout, only where the driver has a system channel.
        cache_layout=cache_layout_refusal(manifest.driver, manifest.driver_params) is None
        and bool((manifest.driver_params or {}).get("cache_layout")),
        # The operator's and the workspace repo's memory indexes, at session open.
        memory=True,
        model_class=model_class,
    )
    return topo


def _run_driver(app: App, manifest: Any) -> tuple[Callable[[Path], Any], int]:
    """A run's model: the session's, run in the run's worktree, and its window."""
    from substrate_boundary import resolve_driver_context

    def driver_for(worktree: Path) -> Any:
        return resolver.daemon_driver_resolver(
            app, manifest.driver, manifest.driver_params, workspace=str(worktree)
        )

    tokens, _ = resolve_driver_context(
        manifest.driver,
        driver_for(Path(manifest.workspace)),
        cache=app.driver_context_cache,
    )
    return driver_for, tokens


def _start_build(app: App, manifest: Any, card: Any, ctx: Any = None) -> tuple[str, str]:
    """Start a build of `card` on the session's repository, on the session's model, guidance
    bundle and model class. Records go under `<sessions>/runs/`, worktrees under
    `<sessions>/wt/`."""
    driver_for, tokens = _run_driver(app, manifest)
    base = paths.sessions_base()
    return build.start_build(
        app.runs,
        owner=manifest.session_id,
        run_id=f"r_{uuid.uuid4().hex[:12]}",
        repo=Path(manifest.workspace),
        card=card,
        driver_for=driver_for,
        driver_name=manifest.driver,
        driver_context_tokens=tokens,
        model_class=resolver.model_class(manifest.driver),
        bundle=manifest.bundle,
        worktrees=base / "wt",
        records=base / "runs",
        ctx=ctx,
        tasks=app.tasks,
    )


def _start_review(
    app: App, manifest: Any, target: str, styles: list[str], focus: str, ctx: Any = None
) -> list[str]:
    """Start the session's reviewers on its workspace's repository, each on the session's model
    run in its own worktree. Records go under `<sessions>/runs/`, worktrees under
    `<sessions>/wt/`."""
    driver_for, tokens = _run_driver(app, manifest)
    base = paths.sessions_base()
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
