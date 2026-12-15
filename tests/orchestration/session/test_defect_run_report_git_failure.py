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
from topologies.session.session_vocabulary.kinds import SUBSTRATE_LAUNCH_VARS
from topologies.session.build_and_review_runs.run_specification import RunSpec
from topologies.session.build_and_review_runs.report import write_report
from topologies.session.topology_definition import session_topology
from topologies.session.workspace_access.git_rules import ensure_repository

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
    assert report.outcome == "failed"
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
    assert report["outcome"] == "failed"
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


@pytest.mark.parametrize("state", ["unstaged", "staged", "untracked", "commit-plus-dirty"])
def test_build_handoff_rejects_uncommitted_work(tmp_path: Path, state: str) -> None:
    repository, base = _repository(tmp_path)
    _in(repository, "checkout", "-qb", "build/test")
    if state == "commit-plus-dirty":
        (repository / "committed.txt").write_text("committed\n")
        _in(repository, "add", "-A")
        _in(repository, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "work")
    name = "new.txt" if state == "untracked" else "a.txt"
    (repository / name).write_text("pending\n")
    if state == "staged":
        _in(repository, "add", name)
    events = [
        {
            "kind": "ModelReply",
            "seq": 1,
            "payload": {"text": "Committed the work.", "stop_reason": "stop"},
        }
    ]
    report = write_report(
        "replied", events, worktree=repository, base=base, expected_branch="build/test"
    )
    assert report.outcome == "failed"
    assert report.reply.startswith("Committed the work.\n")
    assert "uncommitted files:" in report.reply and name in report.files
    assert len(report.commits) == (1 if state == "commit-plus-dirty" else 0)
    assert (repository / name).read_text() == "pending\n"


@pytest.mark.parametrize("detached", [False, True])
def test_build_handoff_requires_its_named_branch(tmp_path: Path, detached: bool) -> None:
    repository, base = _repository(tmp_path)
    _in(repository, "checkout", "-qb", "other")
    if detached:
        _in(repository, "checkout", "-q", "--detach")
    report = write_report(
        "replied", [], worktree=repository, base=base, expected_branch="build/test"
    )
    assert report.outcome == "failed" and "expected branch 'build/test'" in report.reply
    assert report.branch == (None if detached else "other")


def test_clean_noop_build_and_detached_review_remain_done(tmp_path: Path) -> None:
    repository, base = _repository(tmp_path)
    _in(repository, "checkout", "-qb", "build/test")
    report = write_report(
        "replied", [], worktree=repository, base=base, expected_branch="build/test"
    )
    assert report.outcome == "done" and report.files == [] and report.commits == []
    _in(repository, "checkout", "-q", "--detach")
    report = write_report("replied", [], worktree=repository, base=base)
    assert report.outcome == "done" and report.branch is None


@pytest.mark.parametrize("reason,outcome", [("interrupted", "stopped"), ("model_error", "failed")])
@pytest.mark.parametrize("missing", [False, True])
def test_handoff_checks_preserve_stop_and_error(
    tmp_path: Path, reason: str, outcome: str, missing: bool
) -> None:
    repository, base = _repository(tmp_path)
    (repository / "a.txt").write_text("pending\n")
    report = write_report(
        reason,
        [],
        worktree=repository / "missing" if missing else repository,
        base=base,
        expected_branch="build/test",
    )
    assert report.outcome == outcome


def test_git_failure_cannot_succeed_on_a_clean_expected_branch(tmp_path: Path) -> None:
    repository, _ = _repository(tmp_path)
    _in(repository, "checkout", "-qb", "build/test")
    report = write_report(
        "replied", [], worktree=repository, base="invalid-base", expected_branch="build/test"
    )
    assert report.outcome == "failed" and "git could not read" in report.reply
