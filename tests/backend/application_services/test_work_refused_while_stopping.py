# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Work that starts after the stop has begun is refused where it starts: a turn at the dispatcher,
a held run at the run table, an application run and a composite at the one-shot runs. The sweep's
own end turns are not refused."""

from __future__ import annotations

from pathlib import Path
from typing import Any, cast

import pytest
import server
from topologies.session.session_management import state_folders
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_management.sessions import Sessions
from topologies.session.events import UserMessage
from topologies.session.exceptions import StoppingError
from topologies.session.session_management.session_catalog.manifest import SessionManifest

pytestmark = pytest.mark.timeout(30)

SESSION_ID = "s_00000000000000c1"
APPLICATION_INPUTS = {
    "task": "late",
    "drafter_model": "deterministic",
    "verify_model": "deterministic",
}


def message(text: str) -> UserMessage:
    return UserMessage(text=text, turn_index=0, assembled_prompt=text, slash_source="daemon")


def open_session(app: server.App, tmp_path: Path) -> Sessions:
    sessions = app.sessions
    sessions.catalog.create(
        session_id=SESSION_ID,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "workspace"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    return sessions


def test_a_turn_started_after_the_stop_has_begun_is_refused_before_anything_is_written(
    app: server.App, tmp_path: Path
) -> None:
    sessions = open_session(app, tmp_path)
    app.program_stop.begin_stopping()
    with pytest.raises(StoppingError, match="the daemon is shutting down"):
        sessions.dispatcher.turn_sync(SESSION_ID, message("late"))
    manifest = sessions.catalog.get(SESSION_ID)
    assert manifest is not None and not Path(manifest.record_root).exists()


def test_a_turn_built_by_its_caller_is_refused_before_the_caller_builds_it(
    app: server.App, tmp_path: Path
) -> None:
    sessions = open_session(app, tmp_path)
    app.program_stop.begin_stopping()
    built: list[int] = []

    def build(_manifest: SessionManifest, _record_root: Path) -> UserMessage:
        built.append(1)
        return message("late")

    with pytest.raises(StoppingError):
        sessions.dispatcher.turn_sync(SESSION_ID, resume_event_builder=build)
    assert built == []


def test_the_sweeps_own_end_turn_is_not_refused(app: server.App, tmp_path: Path) -> None:
    sessions = open_session(app, tmp_path)
    sessions.dispatcher.turn_sync(SESSION_ID, message("hello"))
    app.program_stop.begin_stopping()
    outcome = app.program_stop.end_all_runs(per_session_timeout=5.0, deadline_s=20.0)
    manifest = sessions.catalog.get(SESSION_ID)
    assert outcome.ended == 1 and outcome.failed == 0
    assert manifest is not None and manifest.status == SessionStatus.ENDED


def test_a_held_run_started_after_the_stop_has_begun_is_refused_and_not_held(
    app: server.App, tmp_path: Path
) -> None:
    app.program_stop.begin_stopping()
    runs = app.background_work.runs
    with pytest.raises(StoppingError):
        runs.start(
            ParentLink(SESSION_ID), "r_late", "build", [], cast(Any, None), tmp_path / "record"
        )
    assert runs.listing(ParentLink(SESSION_ID)) == []


def test_an_application_run_started_after_the_stop_has_begun_is_refused_and_not_kept(
    app: server.App,
) -> None:
    app.applications.load()
    app.program_stop.begin_stopping()
    earlier = set(state_folders.runs_dir().glob("s_topo_*.record"))
    with pytest.raises(StoppingError):
        app.one_shot_runs.start("best_of_n_verified", APPLICATION_INPUTS, await_completion=False)
    assert not app.one_shot_runs.in_flight()
    assert set(state_folders.runs_dir().glob("s_topo_*.record")) == earlier


def test_a_composite_started_after_the_stop_has_begun_is_refused(app: server.App) -> None:
    app.program_stop.begin_stopping()
    with pytest.raises(StoppingError):
        app.one_shot_runs.start_composite("no_such_application", {})
