# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""`Sessions`: the owners of a program's sessions, each built once and given what it needs.

The dispatcher uses the opening when a turn arrives, after every owner is built."""

from __future__ import annotations

import functools
import warnings
from collections.abc import Callable
from pathlib import Path

from topologies.session.session_inputs.append import EventAppender
from topologies.session.session_inputs.interrupt import Interrupter
from topologies.session.session_inputs.interrupt import schedule_cancel
from topologies.session.model_drivers.mcp_channel import McpChannels
from topologies.session.session_management.session_creation.from_manifest import SessionOpening
from topologies.session.session_management.session_creation.from_manifest import (
    topology_from_manifest,
)
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.end_callbacks import EndCallbacks
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest_edits import ManifestEdits
from topologies.session.session_management.session_catalog.name_index import NameIndex
from topologies.session.session_management.ending import SessionEnding
from topologies.session.session_management.program_dependencies import SessionProgram
from topologies.session.session_management.removal import SessionRemoval
from topologies.session.session_management.state_folders import sessions_base
from topologies.session.turn_execution.dispatcher import SessionTopologyFactory
from topologies.session.turn_execution.dispatcher import TurnDispatcher
from topologies.session.turn_execution.handles import RunningTurns
from topologies.session.turn_execution.queue import TurnQueue


class Sessions:
    def __init__(
        self,
        base: Path | None = None,
        *,
        session_topology_factory: SessionTopologyFactory | None = None,
        program: SessionProgram | None = None,
        turn_queue_cap: int = 4,
        auto_boot: bool = True,
        on_session_created: Callable[[SessionManifest], None],
        refuse_while_stopping: Callable[[], None] | None = None,
    ) -> None:
        self.base = Path(base) if base is not None else sessions_base()
        self.names = NameIndex(self.base)
        self.channels = McpChannels()
        self.end_callbacks = EndCallbacks()
        self.catalog = SessionCatalog(self.base, self.names, on_session_created)
        self.manifest_edits = ManifestEdits(self.catalog)
        self.running_turns = RunningTurns()
        self.turn_queue = TurnQueue(turn_queue_cap, self._record_root_of)
        self.interrupter = Interrupter(self.running_turns)
        self.opening = self._opening_for(program) if program is not None else None
        if self.opening is not None:
            session_topology_factory = functools.partial(topology_from_manifest, self.opening)
        self.dispatcher = TurnDispatcher(
            catalog=self.catalog,
            end_callbacks=self.end_callbacks,
            running_turns=self.running_turns,
            turn_queue=self.turn_queue,
            session_topology_factory=session_topology_factory,
            on_pending_interrupt=schedule_cancel,
            refuse_while_stopping=refuse_while_stopping,
        )
        self.appender = EventAppender(self.catalog, self.turn_queue, self.running_turns)
        self.removal = SessionRemoval(
            self.catalog, self.interrupter, self.turn_queue, self.end_callbacks
        )
        self.ending = SessionEnding(self.catalog, self.interrupter, self.dispatcher, self.removal)
        self.base.mkdir(parents=True, exist_ok=True)
        if auto_boot:
            self._scan_at_boot()

    def _opening_for(self, program: SessionProgram) -> SessionOpening:
        return SessionOpening(
            responders=program.responders,
            ollama_probe=program.ollama_probe,
            tasks=program.background_work.tasks,
            runs=program.background_work.runs,
            applications=program.applications.specs,
            one_shot_runs=program.one_shot_runs,
            sessions=self,
        )

    def _scan_at_boot(self) -> None:
        try:
            self.catalog.boot_scan()
        except OSError as exc:
            warnings.warn(
                f"Sessions(base={self.base!r}): auto-boot scan failed "
                f"({type(exc).__name__}: {exc}). The in-memory catalog is "
                "empty; call `.catalog.boot_scan()` explicitly once the underlying "
                "issue is resolved. Pass `auto_boot=False` to suppress this "
                "path and take manual control of hydration timing.",
                stacklevel=3,
            )

    def _record_root_of(self, session_id: str) -> Path | None:
        manifest = self.catalog.get(session_id)
        return Path(manifest.record_root) if manifest else None
