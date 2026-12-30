# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a build and a review on an Ollama model that declares no tools are sent none, that
each run's session records why, and that each run's report begins with why."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import server
from run_waits import wait_until_ended
from support.git_commands import git_value
from support.record_frames import frames_of_kind, read_frames
from support.served_ollama import served_ollama

from topologies.session.build_and_review_runs import build
from topologies.session.build_and_review_runs import start as run_starters
from topologies.session.session_management import state_folders
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.workspace_access.git_rules import ensure_repository

_MODEL = "stand-in-run:8b"
_WITHHELD = f"{_MODEL} declares no tools in Ollama's /api/show (capabilities: completion)"
_CALLER = ParentLink("s_caller")


@pytest.fixture
def caller(app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> SessionManifest:
    sessions = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: sessions)
    repo = tmp_path / "repo"
    repo.mkdir()
    (repo / "a.py").write_text("x = 1\n")
    ensure_repository(repo)
    git_value(repo, "config", "user.name", "tester")
    git_value(repo, "config", "user.email", "tester@localhost.invalid")
    return app.sessions.catalog.create(
        session_id=_CALLER.session_id,
        name=None,
        driver=_MODEL,
        workspace=str(repo),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )


def _ended(app: server.App, tmp_path: Path, run_id: str) -> tuple[dict[str, Any], str]:
    wait_until_ended(app.background_work.runs, _CALLER, run_id)
    frames = read_frames(tmp_path / "sessions" / "runs" / run_id)
    (ended,) = app.background_work.runs.drain_ended(_CALLER)
    assert ended.report is not None
    return frames_of_kind(frames, "SessionStarted")[0]["payload"], ended.report.reply


def test_a_build_on_a_model_that_declares_no_tools_is_sent_none(
    caller: SessionManifest, app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    with served_ollama(monkeypatch, 131_072, ("completion",)) as recorded:
        run_id, _branch = run_starters.start_build(
            caller,
            build.Card(task="look at a.py"),
            runs=app.background_work.runs,
            tasks=app.background_work.tasks,
            responders=app.responders,
            ollama_probe=app.ollama_probe,
        )
        started, reply = _ended(app, tmp_path, run_id)

    assert started["tool_suite"] == []
    assert started["tools_withheld"] == _WITHHELD
    assert "tools" not in recorded[0]
    assert reply.startswith(_WITHHELD)


def test_a_review_on_a_model_that_declares_no_tools_is_sent_none(
    caller: SessionManifest, app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    with served_ollama(monkeypatch, 131_072, ("completion",)) as recorded:
        (run_id,) = run_starters.start_review(
            caller,
            "a.py",
            ["defects"],
            "",
            runs=app.background_work.runs,
            responders=app.responders,
            ollama_probe=app.ollama_probe,
        )
        started, reply = _ended(app, tmp_path, run_id)

    assert started["tool_suite"] == []
    assert started["tools_withheld"] == _WITHHELD
    assert "tools" not in recorded[0]
    assert reply.startswith(_WITHHELD)
