# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Defect: a run's report answers no files and no commits, and says nothing, for a worktree git
cannot read."""

from __future__ import annotations

import asyncio
import subprocess
from pathlib import Path
from typing import Any

import pytest

from substrate import Runtime, read_record
from substrate.models.deterministic_responder import DeterministicResponder
from substrate.tools.background_tasks import TaskTable
from substrate.tools.suite import file_and_shell_suite
from substrate.installation.home import substrate_home
from topologies.session.vocabulary.kinds import SUBSTRATE_LAUNCH_VARS
from topologies.session.run_report import RunSpec, write_report
from topologies.session.definition import session_topology
from topologies.session.workspace.git_rules import ensure_repository

from support.session_build import session_config

pytestmark = pytest.mark.filterwarnings(r"ignore:session_topology\(record_root=None\)")


def _repository(tmp_path: Path) -> tuple[Path, str]:
    repository = tmp_path / "repository"
    repository.mkdir()
    (repository / "a.txt").write_text("a\n")
    ensure_repository(repository)
    base = subprocess.run(
        ["git", "-C", str(repository), "rev-parse", "HEAD"],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()
    return repository, base


def test_the_report_names_the_worktree_git_cannot_read(tmp_path: Path) -> None:
    removed = tmp_path / "removed-worktree"
    report = write_report("replied", [], worktree=removed, base="0" * 40)
    assert report.files == [] and report.commits == []
    assert str(removed) in report.reply


def test_the_report_of_a_readable_worktree_says_nothing_of_git(tmp_path: Path) -> None:
    repository, base = _repository(tmp_path)
    report = write_report("replied", [], worktree=repository, base=base)
    assert report.reply == ""


def test_a_run_whose_worktree_is_gone_writes_the_failure_into_its_report(tmp_path: Path) -> None:
    repository, base = _repository(tmp_path)
    removed = tmp_path / "removed-worktree"
    topology = session_topology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            driver_name="d",
            driver_context_tokens=8192,
            tools=file_and_shell_suite(
                repository,
                owner="test",
                tasks=TaskTable(substrate_home() / "bash"),
                environment_exclusions=SUBSTRATE_LAUNCH_VARS,
            ),
            session_id="s_run",
            workspace_path=str(repository),
            run=RunSpec(worktree=removed, base=base, first_message="add b.txt"),
        )
    )
    root = tmp_path / "record"
    result = asyncio.run(Runtime(root).run(topology, name="session"))
    assert result.status == "finalised"
    events: list[dict[str, Any]] = list(read_record(root, resolve_blobs=True))
    (report,) = [e["payload"] for e in events if e["kind"] == "ReportWritten"]
    assert report["files"] == [] and report["commits"] == []
    assert str(removed) in report["reply"]


def _in(repository: Path, *arguments: str) -> None:
    subprocess.run(["git", "-C", str(repository), *arguments], capture_output=True, check=True)


def test_the_report_names_an_unstaged_edit_whole(tmp_path: Path) -> None:
    repository, base = _repository(tmp_path)
    (repository / "a.txt").write_text("changed\n")
    assert write_report("replied", [], worktree=repository, base=base).files == ["a.txt"]


def test_the_report_names_a_renamed_file_by_its_new_name(tmp_path: Path) -> None:
    repository, base = _repository(tmp_path)
    _in(repository, "mv", "a.txt", "b.txt")
    (repository / "c.txt").write_text("c\n")
    assert write_report("replied", [], worktree=repository, base=base).files == ["b.txt", "c.txt"]


def test_the_report_names_a_file_with_a_space_and_an_accent_as_it_is(tmp_path: Path) -> None:
    repository, base = _repository(tmp_path)
    name = "un caf\u00e9.txt"
    (repository / name).write_text("x\n")
    assert write_report("replied", [], worktree=repository, base=base).files == [name]
    _in(repository, "add", "-A")
    _in(repository, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "x")
    assert write_report("replied", [], worktree=repository, base=base).files == [name]
