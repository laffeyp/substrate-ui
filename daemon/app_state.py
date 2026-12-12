# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The state the request handlers share: the session registry, the caches, the runs in flight."""

from __future__ import annotations

import functools
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from daemon.sessions.build import build_session_topology_from_manifest
from daemon.sessions.language import LanguageFlights
from language_child import LanguageChildren
from substrate_boundary import (
    DriverContextCache,
    SessionRegistry,
    TaskTable,
    api,
    run_hold,
)


@dataclass
class App:
    """The state the request handlers share, built once by `main()`; a handler reads `self.app`."""

    # The session catalog and its per-session locks; None until `install_registry`.
    registry: SessionRegistry | None = None
    # The bash tool's background tasks and the topology runs a session holds, by session id.
    # The session build binds them into its tools; `install_registry` stops them at session end.
    tasks: TaskTable = field(default_factory=lambda: TaskTable(api.substrate_home() / "bash"))
    runs: run_hold.RunTable = field(default_factory=run_hold.RunTable)
    # Application manifests (`GET /api/applications`); empty answers `[]`, not 500.
    applications: dict[str, Any] = field(default_factory=dict)
    # run_id -> {"record_root", "thread", "started_at", "application", "await_completion"} for
    # POST /api/topology/<name>/run; GET .../status reads it.
    topology_runs: dict[str, dict[str, Any]] = field(default_factory=dict)
    # Set once shutdown starts, so a second SIGTERM is a no-op.
    shutdown_started: threading.Event = field(default_factory=threading.Event)
    # session_id -> (the record's size on disk, its language view). The view is recomputed only
    # when the record has grown.
    language_cache: dict[str, tuple[int, dict[str, Any]]] = field(default_factory=dict)
    # The language views in flight, by (session id, size).
    language_flights: LanguageFlights = field(default_factory=LanguageFlights)
    # The child processes that compute those views; the shutdown sweep kills them.
    language_children: LanguageChildren = field(default_factory=LanguageChildren)
    # Responders are shared across sessions: an OllamaResponder's connection pool is costly to
    # rebuild per turn, and a rate-limit semaphore must bound the whole process.
    # Key: (driver, params key, workspace, session id); the workspace is set for CLI drivers only,
    # the session id only when the responder carries that session's MCP address.
    responder_cache: dict[tuple[str, tuple[tuple[str, Any], ...], str | None, str | None], Any] = (
        field(default_factory=dict)
    )
    model_thinking_cache: dict[str, bool] = field(default_factory=dict)
    model_reasoning_cache: dict[str, dict[str, Any]] = field(default_factory=dict)
    version_cache: dict[str, dict[str, Any]] = field(default_factory=dict)
    version_cache_at: dict[str, float] = field(default_factory=dict)
    cli_pty_lock: threading.Lock = field(default_factory=threading.Lock)
    cli_pty_sessions: dict[str, dict[str, Any]] = field(default_factory=dict)
    record_summary_cache: dict[Path, tuple[tuple[tuple[str, int, int], ...], dict[str, object]]] = (
        field(default_factory=dict)
    )
    record_summary_lock: threading.Lock = field(default_factory=threading.Lock)
    assay_cache: dict[str, tuple[float, dict[str, object]]] = field(default_factory=dict)
    # Drivers' advertised context windows by (driver class, model tag), 60 s TTL.
    driver_context_cache: DriverContextCache = field(default_factory=DriverContextCache)
    # The address a harness driver reaches this daemon's MCP endpoint on; set when the TCP
    # server binds. None: no TCP server, so no driver is given MCP.
    mcp_base: str | None = None

    def install_registry(
        self, base: Path | None = None, *, turn_queue_cap: int = 4, auto_boot: bool = True
    ) -> SessionRegistry:
        """A session registry under `base` whose turns build this App's session topology."""
        self.registry = SessionRegistry(
            base=base,
            session_topology_factory=functools.partial(build_session_topology_from_manifest, self),
            turn_queue_cap=turn_queue_cap,
            auto_boot=auto_boot,
        )
        self.register_session_end_cleanups(self.registry)
        return self.registry

    def register_session_end_cleanups(self, registry: SessionRegistry) -> None:
        """Stop a session's background tasks and runs, in this App's tables, when it ends or is
        deleted."""

        def stop_tasks(session_id: str, because: str) -> None:
            self.tasks.stop_owner(session_id, because)

        def stop_runs(session_id: str, _because: str) -> None:
            self.runs.stop_owner(session_id)

        registry.register_on_session_end(stop_tasks)
        registry.register_on_session_end(stop_runs)
