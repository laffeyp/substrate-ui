# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Program owners share the same session, responder and background work through shutdown."""

from __future__ import annotations

import urllib.request
from pathlib import Path
from unittest.mock import patch
from urllib.error import URLError

import pytest

from backend.app_state import App
from topologies.session.events import UserMessage
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.session_creation import from_manifest
from topologies.session.session_records.run_lineage.run_record import ParentLink

pytestmark = pytest.mark.timeout(30)

SESSION_ID = "s_0000000000000242"
HELLO = UserMessage(text="hello", assembled_prompt="hello", turn_index=0, slash_source="user")


def _create_session(app: App, workspace: Path, name: str | None = None) -> None:
    app.sessions.catalog.create(
        session_id=SESSION_ID,
        name=name,
        driver="deterministic",
        workspace=str(workspace),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )


def test_an_app_shares_every_owner_and_registers_the_daemon_callbacks(tmp_path: Path) -> None:
    app = App(tmp_path / "custom", turn_queue_cap=7, auto_boot=False)
    sessions, opening = app.sessions, app.sessions.opening

    assert sessions.base == tmp_path / "custom"
    assert sessions.turn_queue.turn_queue_cap() == 7
    assert app.program_stop.catalog is sessions.catalog
    assert app.program_stop.ending is sessions.ending
    assert opening.sessions is sessions
    assert opening.responders is app.responders
    assert opening.ollama_probe is app.ollama_probe
    assert opening.tasks is app.background_work.tasks
    assert opening.runs is app.background_work.runs
    assert opening.one_shot_runs is app.one_shot_runs
    assert opening.applications == app.applications.specs


def test_the_responders_ask_the_apps_own_versions_and_probe(app: App) -> None:
    with patch.object(app.cli_versions, "command", wraps=app.cli_versions.command) as command:
        app.responders.responder("claude")
    command.assert_called_once()

    with (
        patch.object(urllib.request, "urlopen", side_effect=URLError("no Ollama")),
        patch.object(
            app.ollama_probe, "supports_thinking", wraps=app.ollama_probe.supports_thinking
        ) as supports,
    ):
        app.responders.responder("any-model:1b")
    supports.assert_called_once_with("any-model:1b")


def test_an_application_run_asks_the_apps_own_catalog_and_responders(app: App) -> None:
    app.applications.load()
    inputs = {"task": "double 3", "n": 1, "max_rounds": 1}
    models = {"drafter_model": "deterministic", "verify_model": "deterministic"}

    with patch.object(app.responders, "responder", wraps=app.responders.responder) as asked:
        run = app.one_shot_runs.start(
            "best_of_n_verified", {**inputs, **models}, await_completion=True
        )

    assert run.status == "finalised"
    assert {call.args[0] for call in asked.call_args_list} == {"deterministic"}


def test_the_sessions_of_a_composite_are_the_apps_own(app: App, tmp_path: Path) -> None:
    app.applications.load()

    pair = app.one_shot_runs.start_composite(
        "pair_coding",
        {
            "builder_driver_model": "deterministic",
            "reviewer_driver_model": "deterministic",
            "workspace": str(tmp_path / "pair"),
        },
    )

    made = {manifest.session_id for manifest in app.sessions.catalog.list_all()}
    assert made == {pair.builder_session_id, pair.reviewer_session_id}


def test_a_session_is_found_by_its_name_in_the_shared_index(app: App, tmp_path: Path) -> None:
    _create_session(app, tmp_path / "workspace", name="held")

    assert app.sessions.names.by_name("held") == SESSION_ID


def test_a_session_that_is_deleted_runs_the_shared_end_callbacks(app: App, tmp_path: Path) -> None:
    _create_session(app, tmp_path / "workspace")
    left: list[tuple[str, str]] = []
    app.sessions.end_callbacks.register(lambda session_id, why: left.append((session_id, why)))

    app.sessions.removal.delete(SESSION_ID)

    assert left == [(SESSION_ID, "its session was deleted")]
    assert app.sessions.catalog.get(SESSION_ID) is None


def test_the_end_of_a_running_session_goes_through_the_shared_interrupter(
    app: App, tmp_path: Path
) -> None:
    _create_session(app, tmp_path / "workspace")
    sessions = app.sessions
    sessions.dispatcher.turn_sync(SESSION_ID, HELLO)
    sessions.catalog.update(SESSION_ID, status=SessionStatus.RUNNING)

    with patch.object(
        sessions.interrupter, "interrupt", wraps=sessions.interrupter.interrupt
    ) as interrupt:
        sessions.ending.interrupt_then_end(SESSION_ID, "test", 10.0)

    interrupt.assert_called_once_with(SESSION_ID, tier="hard")
    assert sessions.catalog.get(SESSION_ID).status == SessionStatus.ENDED


def test_a_stop_goes_through_every_owner_of_the_app(app: App, tmp_path: Path) -> None:
    _create_session(app, tmp_path / "workspace")
    dispatcher = app.sessions.dispatcher
    dispatcher.turn_sync(SESSION_ID, HELLO)
    stop_held = app.background_work.stop_every_run
    stop_started = app.one_shot_runs.stop_every_run

    with (
        patch.object(app.language_views, "stop", wraps=app.language_views.stop) as language,
        patch.object(app.background_work, "stop_every_run", wraps=stop_held) as held_runs,
        patch.object(app.one_shot_runs, "stop_every_run", wraps=stop_started) as application_runs,
        patch.object(dispatcher, "turn_sync", wraps=dispatcher.turn_sync) as end_turn,
    ):
        app.program_stop.end_all_runs()

    language.assert_called_once_with()
    held_runs.assert_called_once()
    application_runs.assert_called_once()
    end_turn.assert_called_once()


def test_deterministic_turn_and_stop_use_the_shared_cache_and_both_end_cleanups(
    app: App, tmp_path: Path
) -> None:
    sessions = app.sessions
    _create_session(app, tmp_path / "workspace")
    with patch.object(
        from_manifest, "resolve_driver_context", wraps=from_manifest.resolve_driver_context
    ) as resolve:
        sessions.dispatcher.turn_sync(SESSION_ID, HELLO)
    assert resolve.call_args.kwargs["cache"] is app.responders.context_cache

    tasks, runs = app.background_work.tasks, app.background_work.runs
    with (
        patch.object(tasks, "stop_owner", wraps=tasks.stop_owner) as stop_tasks,
        patch.object(runs, "stop_runs_of", wraps=runs.stop_runs_of) as stop_runs,
    ):
        assert app.program_stop.begin_stopping()
        result = app.program_stop.end_all_runs()
    assert result.ended == 1 and result.failed == 0
    stop_tasks.assert_called_once_with(SESSION_ID, "its session ended")
    stop_runs.assert_called_once_with(ParentLink(SESSION_ID))
    assert sessions.catalog.get(SESSION_ID).status == SessionStatus.ENDED


def test_a_store_is_scanned_at_the_start_or_when_it_is_asked_for(tmp_path: Path) -> None:
    base = tmp_path / "sessions"
    first = App(base)
    _create_session(first, tmp_path / "workspace")
    first.sessions.catalog.update(SESSION_ID, status=SessionStatus.ENDED)

    manual = App(base, auto_boot=False).sessions
    assert manual.catalog.get(SESSION_ID) is None
    assert manual.catalog.boot_scan() == []
    assert manual.catalog.get(SESSION_ID).status == SessionStatus.ENDED

    automatic = App(base).sessions
    assert automatic.catalog.get(SESSION_ID).status == SessionStatus.ENDED
