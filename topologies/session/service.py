# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Build program owners once, then install the session owners for the selected store.
The dispatcher first uses the opening when a turn arrives, after construction is complete."""

from __future__ import annotations

import functools
import warnings
from collections.abc import Callable
from pathlib import Path

from launch.catalog import ApplicationCatalog
from launch.one_shot_runs import OneShotRuns
from topologies.session.background_work import BackgroundWork
from topologies.session.drivers.cli_versions import CliVersions
from topologies.session.drivers.ollama_probe import OllamaProbe
from topologies.session.drivers.responders import Responders
from topologies.session.inputs.append import EventAppender
from topologies.session.inputs.interrupt import Interrupter, schedule_cancel
from topologies.session.language.child_process import LanguageChildren
from topologies.session.language.views_cache import LanguageViews
from topologies.session.mcp_channel import McpChannels
from topologies.session.opening.from_manifest import SessionOpening, topology_from_manifest
from topologies.session.records.catalog import RecordCatalog
from topologies.session.registry.catalog import SessionCatalog
from topologies.session.registry.end_callbacks import EndCallbacks
from topologies.session.registry.manifest import SessionManifest
from topologies.session.registry.manifest_edits import ManifestEdits
from topologies.session.registry.name_index import NameIndex
from topologies.session.session_ending import SessionEnding
from topologies.session.session_removal import SessionRemoval
from topologies.session.state_folders import sessions_base
from topologies.session.stopping import ProgramStop
from topologies.session.turns.dispatcher import SessionTopologyFactory, TurnDispatcher
from topologies.session.turns.handles import RunningTurns
from topologies.session.turns.queue import TurnQueue


class ProgramOwners:
    def __init__(
        self,
        *,
        child_environment: Callable[[], dict[str, str]],
        on_model_probe_failed: Callable[[str, BaseException], None],
        on_run_faulted: Callable[[str, BaseException, str], None],
        on_run_started: Callable[[str, str, bool], None],
        on_run_finished: Callable[[str, str, str, int], None],
        on_session_created: Callable[[SessionManifest], None],
        refuse_while_stopping: Callable[[], None],
    ) -> None:
        self.sessions: Sessions | None = None
        self.opening: SessionOpening | None = None
        self._on_session_created = on_session_created
        self._refuse_work = refuse_while_stopping
        self.applications = ApplicationCatalog()
        self.records = RecordCatalog()
        self.language_views = LanguageViews(LanguageChildren(child_environment))
        self.cli_versions = CliVersions()
        self.ollama_probe = OllamaProbe(on_unreachable=on_model_probe_failed)
        self.responders = Responders(self.cli_versions, self.ollama_probe, sessions_base)
        self.background_work = BackgroundWork(refuse_while_stopping)
        self.one_shot_runs = OneShotRuns(
            applications=self.applications.specs,
            responders=self.responders,
            catalog=self._session_catalog,
            on_fault=on_run_faulted,
            on_started=on_run_started,
            on_finished=on_run_finished,
            refuse_while_stopping=refuse_while_stopping,
        )
        self.program_stop = ProgramStop(
            self.language_views, self.background_work, self.one_shot_runs
        )

    def _session_catalog(self) -> SessionCatalog | None:
        return self.sessions.catalog if self.sessions is not None else None

    def install_registry(
        self, base: Path | None = None, *, turn_queue_cap: int = 4, auto_boot: bool = True
    ) -> Sessions:
        sessions = Sessions(
            base=base,
            program=self,
            turn_queue_cap=turn_queue_cap,
            auto_boot=auto_boot,
            on_session_created=self._on_session_created,
            refuse_while_stopping=self._refuse_work,
        )
        self.program_stop.catalog = sessions.catalog
        self.program_stop.ending = sessions.ending
        self.background_work.register_end_cleanups(sessions.end_callbacks)
        self.opening = sessions.opening
        self.sessions = sessions
        return sessions


class Sessions:
    def __init__(
        self,
        base: Path | None = None,
        *,
        session_topology_factory: SessionTopologyFactory | None = None,
        program: ProgramOwners | None = None,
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
        self.opening: SessionOpening | None = None
        if program is not None:
            self.opening = SessionOpening(
                responders=program.responders,
                ollama_probe=program.ollama_probe,
                tasks=program.background_work.tasks,
                runs=program.background_work.runs,
                applications=program.applications.specs,
                one_shot_runs=program.one_shot_runs,
                sessions=self,
            )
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
        self.ending: SessionEnding = SessionEnding(
            self.catalog, self.interrupter, self.dispatcher, self.removal
        )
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
