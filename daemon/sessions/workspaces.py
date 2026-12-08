# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's workspace: its canonical path, its shape, and the recent workspaces."""

from __future__ import annotations

import os
from typing import TYPE_CHECKING

import msgspec
from substrate_boundary import api

from daemon.paths import sessions_dir_root
from daemon.sessions.catalog import _list_sessions_snapshot

if TYPE_CHECKING:
    from server import App


_RECENT_WORKSPACES_MAX = 64


def _canonical_workspace(path: str) -> str:
    """One string per real directory: expands `~` and strips a trailing slash; symlinks are not
    resolved.

    Two Records rows for one directory (`~/.substrate/sandbox` and its absolute form) dedupe.
    Sessions and workspaces both store this form, so exact-string filters match."""
    from pathlib import Path as _Path

    if not isinstance(path, str) or not path:
        return path
    try:
        expanded = _Path(path).expanduser()
        return str(expanded).rstrip("/") or "/"
    except (OSError, RuntimeError):
        return path


# Sessions whose workspace is a per-session sandbox (`<home>/.substrate/sessions/<id>/workspace`)
# collapse under one Records row rooted at the parent dir. Test-fixture directories (walkthrough,
# harness, /tmp, /var/folders) are hidden entirely: they are dev artifacts, not user work.
_PER_SESSION_SANDBOX_RE = None  # compiled on first use


def _is_per_session_sandbox(path: str) -> bool:
    """True for a path anywhere under ~/.substrate/sessions/, whatever its depth: `<id>/workspace`,
    nested `<id>/workspace/delegate-runs/fan-<id>/workspace`, or bare `default` and `adhoc-<x>`
    directories. All of them collapse under one Records row."""
    import re as _re

    global _PER_SESSION_SANDBOX_RE
    if _PER_SESSION_SANDBOX_RE is None:
        _PER_SESSION_SANDBOX_RE = _re.compile(r"\.substrate/sessions/")
    return isinstance(path, str) and bool(_PER_SESSION_SANDBOX_RE.search(path))


def _is_test_fixture_workspace(path: str) -> bool:
    import re as _re

    if not isinstance(path, str):
        return False
    return bool(
        _re.search(r"(^/var/folders/|^/tmp/|substrate-walkthrough-|substrate-harness-)", path)
    )


def _classify_workspace_shape(path: str) -> str:
    """The shape of a user-picked workspace path: `worktree` for a directory holding `.git`,
    `sandbox` for the home sandbox directory itself, `path` for anything else."""
    from pathlib import Path as _Path

    p = _Path(path)
    try:
        if (p / ".git").exists():
            return "worktree"
    except OSError:
        pass
    home_sandbox = api.substrate_home() / "sandbox"
    if path == str(home_sandbox) or path == "~/.substrate/sandbox":
        return "sandbox"
    return "path"


def _is_temp_workspace(path: str) -> bool:
    """True for a path in a temp directory: the system temp root, /tmp, /var/folders (with or
    without the /private prefix), or any `pytest-of-<user>` component.

    Test runs and harnesses create and delete these; they are never a workspace the user picked,
    so they are refused by class, not by name. Paths under the current state root are exempt: a
    test points SUBSTRATE_HOME at a temp dir, and its sandbox rows are real for that run."""
    import tempfile
    from pathlib import Path as _Path

    try:
        p = _Path(path).expanduser().resolve()
    except (OSError, RuntimeError):
        return False
    try:
        if p.is_relative_to(api.substrate_home().expanduser().resolve()):
            return False
    except (OSError, RuntimeError):
        pass
    if any(part.startswith("pytest-of-") for part in p.parts):
        return True
    roots = {"/tmp", "/private/tmp", "/var/folders", "/private/var/folders", tempfile.gettempdir()}  # noqa: S108 — classifying temp paths, not writing to one
    for root in roots:
        try:
            if p.is_relative_to(_Path(root).resolve()):
                return True
        except (OSError, RuntimeError):
            continue
    return False


def _remember_workspace(path: str) -> None:
    """Put the canonical form of `path` first in `~/.substrate/recent-workspaces.json`, trimmed to
    _RECENT_WORKSPACES_MAX.

    A tilde form and an absolute form of one directory resolve to one row. POST /api/session
    calls it after a successful open, and POST /api/workspaces when the user picks a folder
    through the OS dialog. Per-session sandboxes and temp paths are skipped: the file holds
    directories the user picked."""
    if not isinstance(path, str) or not path:
        return
    canonical = _canonical_workspace(path)
    if not os.path.isabs(canonical):
        # A relative path means the server's cwd, which differs between source and packaged
        # builds, so it is refused.
        return
    if _is_per_session_sandbox(canonical) or _is_temp_workspace(canonical):
        return
    file = api.substrate_home() / "recent-workspaces.json"
    try:
        file.parent.mkdir(parents=True, exist_ok=True)
    except OSError:
        return
    existing: list[dict[str, str]] = []
    if file.exists():
        try:
            data = msgspec.json.decode(file.read_bytes())
            if isinstance(data, list):
                existing = [
                    row
                    for row in data
                    if isinstance(row, dict) and isinstance(row.get("path"), str)
                ]
        except Exception:  # noqa: BLE001 — malformed file → rewrite
            existing = []
    # Canonicalize existing entries too, so a tilde form on disk collapses with the new
    # absolute form.
    canonicalized = []
    canonical_seen: set[str] = set()
    for row in existing:
        cp = _canonical_workspace(str(row["path"]))
        if cp in canonical_seen:
            continue
        canonical_seen.add(cp)
        canonicalized.append(
            {"path": cp, "shape": row.get("shape") or _classify_workspace_shape(cp)}
        )
    without = [row for row in canonicalized if row["path"] != canonical]
    shape = _classify_workspace_shape(canonical)
    updated = [{"path": canonical, "shape": shape}, *without][:_RECENT_WORKSPACES_MAX]
    try:
        file.write_bytes(msgspec.json.encode(updated))
    except OSError:
        return


def _recent_workspaces(app: App) -> list[dict[str, str]]:
    """One row per distinct canonical directory a session ran in, plus every entry in
    `~/.substrate/recent-workspaces.json`.

    Per-session sandboxes (`~/.substrate/sessions/<id>/workspace`) collapse under one synthesized
    row at `<home>/.substrate/sessions/`, the bucket for sessions with no picked workspace. Temp
    paths (/tmp, /var/folders, pytest-of-*) are refused by `_is_temp_workspace`; every other path
    is its own row, dropped when its directory is gone. A `~/.substrate/sandbox` row always
    exists, so a fresh box has one bindable target."""
    from pathlib import Path as _Path

    seen: dict[str, dict[str, str]] = {}
    order: list[str] = []

    def _add(path: str, shape: str, *, must_exist: bool = True) -> None:
        if not isinstance(path, str) or not path:
            return
        cp = _canonical_workspace(path)
        if not cp:
            return
        if cp in seen:
            return
        if not os.path.isabs(cp) or _is_temp_workspace(cp):
            return
        if must_exist and not _Path(cp).is_dir():
            return
        seen[cp] = {"path": cp, "shape": shape}
        order.append(cp)

    home_file = api.substrate_home() / "recent-workspaces.json"
    if home_file.exists():
        try:
            data = msgspec.json.decode(home_file.read_bytes())
            if isinstance(data, list):
                for row in data:
                    if not isinstance(row, dict):
                        continue
                    p, s = row.get("path"), row.get("shape")
                    if isinstance(p, str) and isinstance(s, str):
                        _add(p, s)
        except Exception:  # noqa: BLE001, S110 — file malformed / unreadable, keep going
            pass
    # Derive every distinct workspace across every session bucket.
    # Per-session sandboxes collapse under one synthesized row; every
    # other path (real folders, test fixtures) appears as-is.
    per_session_seen = False
    try:
        sessions = _list_sessions_snapshot(app)
    except Exception:  # noqa: BLE001
        sessions = {"live": [], "parked": [], "interrupted": [], "ended": []}
    for bucket in ("live", "parked", "interrupted", "ended"):
        for entry in sessions.get(bucket, []):
            if not isinstance(entry, dict):
                continue
            workspace = entry.get("workspace")
            if not isinstance(workspace, str) or not workspace:
                continue
            canonical = _canonical_workspace(workspace)
            if _is_per_session_sandbox(canonical):
                per_session_seen = True
                continue
            shape = (
                entry.get("workspace_shape")
                if isinstance(entry.get("workspace_shape"), str)
                else _classify_workspace_shape(canonical)
            )
            _add(canonical, shape or "path")
    # One synthesized row for all per-session sandboxes.
    if per_session_seen:
        _add(sessions_dir_root(), "per-session-sandboxes", must_exist=False)
    # The sandbox row, so a fresh box has one bindable target.
    sandbox = str(api.substrate_home() / "sandbox")
    _add(sandbox, "sandbox", must_exist=False)
    return [seen[canonical] for canonical in order]
