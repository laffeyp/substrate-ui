# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the command-line roles of an application run in the run's own folder: a reviewer in
its worktree, the others in a folder made for the run and removed after it. The driver is a
stand-in that prints where it runs."""

from __future__ import annotations

import os
import sys
from collections.abc import Callable
from pathlib import Path

import pytest
from support.serving import call, serving  # noqa: E402

import server  # noqa: E402
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_management import state_folders  # noqa: E402
from topologies.session.build_and_review_runs import start as run_starters  # noqa: E402
import subprocess
import time
from types import SimpleNamespace
from topologies.session.workspace_access import git_rules as workspace
from topologies.session.build_and_review_runs import build

WRITES_ITS_FOLDER = """
import json, os, sys
with open(sys.argv[1], "a", encoding="utf-8") as folders:
    folders.write(os.getcwd() + "\\n")
print(json.dumps({"type": "result", "result": os.getcwd(), "usage": {}}))
"""


@pytest.fixture
def ran_in(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Callable[[], set[Path]]:
    folders = tmp_path / "folders.txt"
    folders.touch()
    command = [sys.executable, "-c", WRITES_ITS_FOLDER, str(folders)]
    monkeypatch.setattr(app.cli_versions, "command", lambda name, version=None: list(command))
    return lambda: {Path(line) for line in folders.read_text(encoding="utf-8").splitlines()}


def test_each_reviewer_runs_in_its_own_worktree(
    app: server.App,
    tmp_path: Path,
    ran_in: Callable[[], set[Path]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sb = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: sb)
    repo = tmp_path / "repo"
    repo.mkdir()
    (repo / "a.py").write_text("x = 1\n")
    workspace.ensure_repository(repo)
    git = ["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t"]
    subprocess.run([*git, "checkout", "-qb", "feature"], check=True)
    (repo / "a.py").write_text("x = 2\n")
    subprocess.run([*git, "commit", "-qam", "feature"], check=True)
    subprocess.run([*git, "checkout", "-q", "-"], check=True)
    manifest = SimpleNamespace(
        driver="claude", driver_params=None, workspace=str(repo), session_id="s_rev_115"
    )
    run_ids = run_starters.start_review(
        manifest,
        "feature",
        ["defects", "design"],
        "",
        runs=app.background_work.runs,
        responders=app.responders,
        context_cache=app.responders.context_cache,
    )
    deadline = time.monotonic() + 60
    while any(app.background_work.runs.running(ParentLink("s_rev_115"), rid) for rid in run_ids):
        assert time.monotonic() < deadline, "the reviews did not end"
        time.sleep(0.05)
    ended = {e.run_id: e for e in app.background_work.runs.drain_ended(ParentLink("s_rev_115"))}
    for rid in run_ids:
        wt = (sb / "wt" / rid).resolve()
        report = ended[rid].report
        assert ended[rid].outcome.value == "done"
        assert Path(report.reply.strip()).resolve() == wt
    assert ran_in() >= {(sb / "wt" / rid).resolve() for rid in run_ids}


def test_a_build_runs_in_its_own_worktree_on_its_own_branch(
    app: server.App,
    tmp_path: Path,
    ran_in: Callable[[], set[Path]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sb = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: sb)
    repo = tmp_path / "repo"
    repo.mkdir()
    (repo / "a.py").write_text("x = 1\n")
    workspace.ensure_repository(repo)
    manifest = SimpleNamespace(
        driver="claude",
        driver_params=None,
        workspace=str(repo),
        session_id="s_build_115",
        bundle=None,
    )
    card = build.card_from_form({"task": "look at a.py"}, repo)
    run_id, branch = run_starters.start_build(
        manifest,
        card,
        runs=app.background_work.runs,
        tasks=app.background_work.tasks,
        responders=app.responders,
        ollama_probe=app.ollama_probe,
        context_cache=app.responders.context_cache,
    )
    deadline = time.monotonic() + 60
    while app.background_work.runs.running(ParentLink("s_build_115"), run_id):
        assert time.monotonic() < deadline, "the build did not end"
        time.sleep(0.05)
    (ended,) = app.background_work.runs.drain_ended(ParentLink("s_build_115"))
    wt = (sb / "wt" / run_id).resolve()
    assert ended.outcome.value == "done" and ended.report.branch == branch
    assert Path(ended.report.reply.strip()).resolve() == wt
    assert wt in ran_in()
    git = ["git", "-C", str(repo)]
    branches = subprocess.run(
        [*git, "branch", "--format=%(refname:short)"], capture_output=True, text=True, check=True
    ).stdout.split()
    current = subprocess.run(
        [*git, "rev-parse", "--abbrev-ref", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    assert branch in branches and current != branch


def test_best_of_n_roles_run_in_a_run_folder_removed_after(
    app: server.App,
    tmp_path: Path,
    ran_in: Callable[[], set[Path]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sb = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: sb)
    app.applications.load()
    with serving(app) as base:
        status, body = call(
            "POST",
            base + "/api/topology/best_of_n_verified/run",
            {
                "inputs": {
                    "task": "say hi",
                    "drafter_model": "claude",
                    "verify_model": "claude",
                    "n": 1,
                    "max_rounds": 1,
                }
            },
            timeout=60,
        )
    assert status == 200, body
    folders = ran_in()
    assert len(folders) == 1, folders
    (folder,) = folders
    assert folder.resolve() != Path(os.getcwd()).resolve()
    assert not folder.exists(), "the run folder outlived the run"
