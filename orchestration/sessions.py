# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The composition root of the session owners: builds each once and gives it the collaborators it
uses. It holds no state of its own and forwards nothing; a caller names the owner it asks."""

from __future__ import annotations

import warnings
from collections.abc import Callable
from pathlib import Path

from orchestration.inputs.append import EventAppender
from orchestration.inputs.interrupt import Interrupter, schedule_cancel
from orchestration.mcp_channel import McpChannels
from orchestration.registry.catalog import SessionCatalog
from orchestration.registry.end_callbacks import EndCallbacks
from orchestration.registry.manifest import SessionManifest
from orchestration.registry.manifest_edits import ManifestEdits
from orchestration.registry.name_index import NameIndex
from orchestration.session_ending import SessionEnding
from orchestration.session_removal import SessionRemoval
from orchestration.state_folders import sessions_base
from orchestration.turns.dispatcher import SessionTopologyFactory, TurnDispatcher
from orchestration.turns.handles import RunningTurns
from orchestration.turns.queue import TurnQueue


class Sessions:
    def __init__(
        self,
        base: Path | None = None,
        *,
        session_topology_factory: SessionTopologyFactory | None = None,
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
        self.interrupter = Interrupter(self.running_turns)
        self.removal = SessionRemoval(
            self.catalog, self.interrupter, self.turn_queue, self.end_callbacks
        )
        self.ending = SessionEnding(self.catalog, self.interrupter, self.dispatcher, self.removal)
        self.base.mkdir(parents=True, exist_ok=True)
        if auto_boot:
            try:
                self.catalog.boot_scan()
            except OSError as exc:
                warnings.warn(
                    f"Sessions(base={self.base!r}): auto-boot scan failed "
                    f"({type(exc).__name__}: {exc}). The in-memory catalog is "
                    "empty; call `.catalog.boot_scan()` explicitly once the underlying "
                    "issue is resolved. Pass `auto_boot=False` to suppress this "
                    "path and take manual control of hydration timing.",
                    stacklevel=2,
                )

    def _record_root_of(self, session_id: str) -> Path | None:
        manifest = self.catalog.get(session_id)
        return Path(manifest.record_root) if manifest else None
