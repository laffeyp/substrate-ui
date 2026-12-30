# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The report of a run session: what its turn replied, what it changed in its worktree, and
whether it did what it was asked."""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any

from topologies.session.events import ReportWritten
from topologies.session.events import SessionStarted
from topologies.session.session_records.session_record import turn_replies
from topologies.session.session_vocabulary.kinds import ReturnReason
from topologies.session.session_vocabulary.kinds import RunOutcome

_OUTCOMES = {
    ReturnReason.REPLIED: RunOutcome.DONE,
    ReturnReason.MODEL_ERROR: RunOutcome.FAILED,
    ReturnReason.INTERRUPTED: RunOutcome.STOPPED,
}


class _Worktree:
    def __init__(self, path: Path, base: str) -> None:
        self.path = path
        self.failures: list[str] = []
        self.branch = self._git("rev-parse", "--abbrev-ref", "HEAD").strip() or None
        changed = self._git("diff", "--name-only", "-z", f"{base}..HEAD")
        self.committed = [name for name in changed.split("\0") if name]
        self.uncommitted = _uncommitted(self._git("status", "--porcelain", "-z"))
        self.commits = self._git("log", "--format=%h", f"{base}..HEAD").splitlines()

    def _git(self, *words: str) -> str:
        done = subprocess.run(
            ["git", "-C", str(self.path), *words], capture_output=True, text=True, check=False
        )
        if done.returncode == 0:
            return done.stdout
        failure = done.stderr.strip() or f"git {words[0]} exited {done.returncode}"
        if failure not in self.failures:
            self.failures.append(failure)
        return ""


def _uncommitted(status: str) -> list[str]:
    entries = iter(status.split("\0"))
    files: list[str] = []
    for entry in entries:
        if not entry:
            continue
        files.append(entry[3:])
        if "R" in entry[:2] or "C" in entry[:2]:
            next(entries, None)
    return files


def _git_note(worktree: _Worktree) -> str | None:
    if not worktree.failures:
        return None
    return f"[git could not read the worktree {worktree.path}: {'; '.join(worktree.failures)}]"


def _handoff_note(worktree: _Worktree, expected_branch: str | None) -> str | None:
    if expected_branch is None:
        return None
    problems: list[str] = []
    if worktree.branch != expected_branch:
        problems.append(f"expected branch {expected_branch!r}, found {worktree.branch!r}")
    if worktree.uncommitted:
        problems.append(f"uncommitted files: {', '.join(worktree.uncommitted)}")
    return f"[build handoff failed: {'; '.join(problems)}]" if problems else None


def _tools_note(events: list[dict[str, Any]]) -> str | None:
    started = (event for event in events if event["kind"] == SessionStarted.__name__)
    return next((str(e["payload"].get("tools_withheld") or "") or None for e in started), None)


def write_report(
    reason: str,
    events: list[dict[str, Any]],
    *,
    worktree: Path,
    base: str,
    expected_branch: str | None = None,
) -> ReportWritten:
    replies = turn_replies(events)
    found = _Worktree(worktree, base)
    has_replied = reason == ReturnReason.REPLIED
    handoff_note = _handoff_note(found, expected_branch) if has_replied else None
    notes = [note for note in (_git_note(found), handoff_note) if note is not None]
    outcome = _OUTCOMES.get(ReturnReason(reason), RunOutcome.FAILED)
    if notes and outcome is RunOutcome.DONE:
        outcome = RunOutcome.FAILED
    reply = replies[-1][1] if replies else None
    said = [part for part in (_tools_note(events), reply) if part]
    return ReportWritten(
        outcome=outcome,
        reply="\n".join([*said, *notes]),
        files=list(dict.fromkeys([*found.committed, *found.uncommitted])),
        branch=None if found.branch == "HEAD" else found.branch,
        commits=found.commits,
    )
