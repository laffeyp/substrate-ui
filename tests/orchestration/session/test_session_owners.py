# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Program owners share the same session, responder and background work through shutdown."""

from __future__ import annotations

import functools
from pathlib import Path
from unittest.mock import patch

from daemon import trace
from daemon.application import App
from orchestration.opening import from_manifest
from orchestration.registry.manifest import SessionStatus
from orchestration.runs.run_record import ParentLink
from orchestration.sessions import ProgramOwners, Sessions
from orchestration.vocabulary.events import UserMessage


def test_construction_shares_every_owner_and_registers_the_daemon_callbacks(tmp_path: Path) -> None:
    app = App(tmp_path / "custom", turn_queue_cap=7, auto_boot=False)
    assert not isinstance(app, ProgramOwners)
    stop = app.program_stop
    background = app.background_work
    runs = app.one_shot_runs
    responders = app.responders
    cache = responders.context_cache
    assert app.sessions is not None
    sessions = app.opening.sessions
    assert isinstance(sessions, Sessions)
    assert sessions is app.sessions
    assert sessions.base == tmp_path / "custom"
    assert sessions.turn_queue.turn_queue_cap() == 7
    assert sessions.dispatcher._turn_queue is sessions.turn_queue
    assert app.program_stop is stop
    assert stop.catalog is sessions.catalog is runs._catalog()
    assert stop.ending is sessions.ending
    assert stop._language_views is app.language_views
    assert stop._one_shot_runs is runs is app.one_shot_runs
    assert stop._background_work is background is app.background_work
    opening = app.opening
    assert opening is not None and opening is sessions.opening
    assert opening.sessions is sessions
    factory = sessions.dispatcher._session_topology_factory
    assert isinstance(factory, functools.partial)
    assert factory.func is from_manifest.topology_from_manifest and factory.args[0] is opening
    assert opening.responders is runs._responders is responders is app.responders
    assert opening.responders.context_cache is cache
    assert opening.ollama_probe is responders._probe is app.ollama_probe
    assert responders._versions is app.cli_versions
    assert opening.tasks is background.tasks
    assert opening.runs is background.runs
    assert opening.one_shot_runs is runs
    assert opening.applications.__self__ is runs._applications.__self__ is app.applications
    assert sessions.catalog._names is sessions.names
    assert sessions.dispatcher._catalog is sessions.ending._catalog is sessions.catalog
    assert sessions.ending._dispatcher is sessions.dispatcher
    assert sessions.ending._interrupter is sessions.interrupter
    assert sessions.dispatcher._end_callbacks is sessions.end_callbacks
    assert sessions.removal._end_callbacks is sessions.end_callbacks
    assert sessions.catalog._on_created is trace.report_session_created
    assert runs._on_started is trace.report_run_started
    assert runs._on_finished is trace.report_run_finished
    assert runs._on_fault is trace.report_run_faulted
    assert app.ollama_probe._on_unreachable is trace.report_model_probe_failed
    assert sessions.dispatcher._refuse_while_stopping == app._refuse_while_stopping
    assert background.runs._refuse_while_stopping is runs._refuse_while_stopping
    assert runs._refuse_while_stopping is sessions.dispatcher._refuse_while_stopping


def test_deterministic_turn_and_stop_use_the_shared_cache_and_both_end_cleanups(
    tmp_path: Path,
) -> None:
    base = tmp_path / "sessions"
    app = App(base)
    sessions = app.sessions
    manifest = sessions.catalog.create(
        session_id="s_0000000000000242",
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "workspace"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    session_id = manifest.session_id
    message = UserMessage(text="hello", assembled_prompt="hello", turn_index=0, slash_source="user")
    with patch.object(
        from_manifest, "resolve_driver_context", wraps=from_manifest.resolve_driver_context
    ) as resolve:
        sessions.dispatcher.turn_sync(session_id, message)
        assert resolve.call_args.kwargs["cache"] is app.responders.context_cache
    tasks = app.background_work.tasks
    runs = app.background_work.runs
    with (
        patch.object(tasks, "stop_owner", wraps=tasks.stop_owner) as stop_tasks,
        patch.object(runs, "stop_runs_of", wraps=runs.stop_runs_of) as stop_runs,
    ):
        assert app.program_stop.begin_stopping()
        result = app.program_stop.end_all_runs()
        assert result["ended"] == 1 and result["failed"] == 0
        stop_tasks.assert_called_once_with(session_id, "its session ended")
        stop_runs.assert_called_once_with(ParentLink(session_id))
    assert sessions.catalog.get(session_id).status == SessionStatus.ENDED
    manual = App(base, auto_boot=False).sessions
    assert manual.catalog.get(session_id) is None
    assert manual.catalog.boot_scan() == []
    assert manual.catalog.get(session_id).status == SessionStatus.ENDED
    automatic = App(base).sessions
    assert automatic.catalog.get(session_id).status == SessionStatus.ENDED
