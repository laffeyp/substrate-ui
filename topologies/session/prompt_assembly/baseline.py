# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The environment a session starts in, and the text that tells a model of it.

`session_baseline` reads the facts: the workspace, its git repository, the platform, the driver, the
date, and the project's own context file. It reads git, the clock and the file system, so it is
called where a session is opened and not by the topology, which is given the facts: it records them
on `SessionStarted` and writes `render_baseline`'s text as the `baseline` fragment.
"""

from __future__ import annotations

import platform
import socket
import subprocess
from datetime import date
from pathlib import Path
from typing import Any

from topologies.session.model_drivers.context_window import model_from_command

README_HEAD_BYTES = 8 * 1024
GIT_DIFF_BYTES = 32 * 1024
CONTEXT_FILE_BYTES = 8 * 1024
_GIT_TIMEOUT_S = 5.0


def _git(workspace: Path, *args: str) -> str | None:
    try:
        proc = subprocess.run(  # noqa: S603 — fixed git arguments, no shell
            ["git", *args],
            cwd=workspace,
            capture_output=True,
            text=True,
            timeout=_GIT_TIMEOUT_S,
            stdin=subprocess.DEVNULL,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    return proc.stdout.strip() if proc.returncode == 0 else None


def _capped(text: str, limit: int) -> str:
    data = text.encode("utf-8")
    if len(data) <= limit:
        return text
    cut = data[:limit].decode("utf-8", errors="ignore")
    return f"{cut}\n… {len(data) - limit} more bytes not shown"


def _read_capped(path: Path, limit: int) -> str | None:
    try:
        return _capped(path.read_text(encoding="utf-8", errors="replace"), limit)
    except OSError:
        return None


def _repository_facts(workspace: Path, root: str) -> dict[str, str]:
    diff = _git(workspace, "diff", "HEAD")
    facts = {
        "repo_root": root,
        "branch": _git(workspace, "rev-parse", "--abbrev-ref", "HEAD"),
        "commit": _git(workspace, "rev-parse", "HEAD"),
        "readme_head": _read_capped(Path(root) / "README.md", README_HEAD_BYTES),
        "git_diff": _capped(diff, GIT_DIFF_BYTES) if diff else None,
    }
    return {key: fact for key, fact in facts.items() if fact}


def session_baseline(
    workspace: Path | str,
    driver_name: str,
    driver_command: tuple[str, ...] = (),
    *,
    today: date | None = None,
) -> dict[str, Any]:
    folder = Path(workspace)
    root = _git(folder, "rev-parse", "--show-toplevel")
    around = (
        _repository_facts(folder, root)
        if root
        else {"cwd": str(folder), "hostname": socket.gethostname()}
    )
    context = _read_capped(Path(root or folder) / ".substrate" / "context.md", CONTEXT_FILE_BYTES)
    return {
        "workspace": str(folder),
        **around,
        "platform": f"{platform.system()} {platform.release()} ({platform.machine()})",
        "driver": driver_name,
        "model_id": model_from_command(driver_command) or driver_name,
        "date": (today or date.today()).isoformat(),
        **({"project_context": context} if context else {}),
    }


_LABELS = (
    ("workspace", "Workspace"),
    ("repo_root", "Git repository"),
    ("branch", "Branch"),
    ("commit", "Commit"),
    ("cwd", "Working directory"),
    ("hostname", "Host"),
    ("platform", "Platform"),
    ("driver", "Driver"),
    ("model_id", "Model"),
    ("date", "Today's date"),
)


def render_baseline(baseline: dict[str, Any]) -> str:
    lines = ["# Environment"]
    lines += [f"- {label}: {baseline[key]}" for key, label in _LABELS if baseline.get(key)]
    for key, heading in (
        ("project_context", "Project context (.substrate/context.md)"),
        ("readme_head", "README.md (head)"),
        ("git_diff", "Uncommitted changes (git diff HEAD)"),
    ):
        if baseline.get(key):
            lines += ["", f"## {heading}", str(baseline[key])]
    return "\n".join(lines)


__all__ = ["render_baseline", "session_baseline"]
