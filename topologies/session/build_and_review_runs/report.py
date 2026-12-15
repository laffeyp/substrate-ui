# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any
from topologies.session.events import ReportWritten
from topologies.session.session_vocabulary.kinds import ReturnReason
from topologies.session.session_vocabulary.kinds import RunOutcome
from topologies.session.session_records.session_record import turn_replies


_OUTCOMES = {
    ReturnReason.REPLIED: RunOutcome.DONE,
    ReturnReason.MODEL_ERROR: RunOutcome.FAILED,
    ReturnReason.INTERRUPTED: RunOutcome.STOPPED,
}


def _git(cwd: Path, failures: list[str], *args: str) -> str:
    done = subprocess.run(["git", "-C", str(cwd), *args], capture_output=True, text=True)
    if done.returncode != 0:
        failure = done.stderr.strip() or f"git {args[0]} exited {done.returncode}"
        if failure not in failures:
            failures.append(failure)
        return ""
    return done.stdout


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


def write_report(
    reason: str,
    events: list[dict[str, Any]],
    *,
    worktree: Path,
    base: str,
    expected_branch: str | None = None,
) -> ReportWritten:
    replies = turn_replies(events)
    failures: list[str] = []
    branch = _git(worktree, failures, "rev-parse", "--abbrev-ref", "HEAD").strip() or None
    changed = _git(worktree, failures, "diff", "--name-only", "-z", f"{base}..HEAD")
    committed = [name for name in changed.split("\0") if name]
    uncommitted = _uncommitted(_git(worktree, failures, "status", "--porcelain", "-z"))
    commit_hashes = _git(worktree, failures, "log", "--format=%h", f"{base}..HEAD").splitlines()
    reply = replies[-1][1] if replies else ""
    outcome = _OUTCOMES.get(ReturnReason(reason), RunOutcome.FAILED)
    if failures:
        note = f"[git could not read the worktree {worktree}: {'; '.join(failures)}]"
        reply = f"{reply}\n{note}" if reply else note
        if outcome is RunOutcome.DONE:
            outcome = RunOutcome.FAILED
    if expected_branch is not None and reason == ReturnReason.REPLIED:
        problems: list[str] = []
        if branch != expected_branch:
            problems.append(f"expected branch {expected_branch!r}, found {branch!r}")
        if uncommitted:
            problems.append(f"uncommitted files: {', '.join(uncommitted)}")
        if problems:
            note = f"[build handoff failed: {'; '.join(problems)}]"
            reply = f"{reply}\n{note}" if reply else note
            outcome = RunOutcome.FAILED
    return ReportWritten(
        outcome=outcome,
        reply=reply,
        files=list(dict.fromkeys([*committed, *uncommitted])),
        branch=None if branch == "HEAD" else branch,
        commits=commit_hashes,
    )
