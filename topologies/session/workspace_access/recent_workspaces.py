# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's workspace: its canonical path, its shape, and the recent workspaces."""

from __future__ import annotations

import contextlib
import os
import re
import tempfile
from collections.abc import Iterable
from pathlib import Path
from typing import Any

import msgspec
from substrate import substrate_home

from topologies.session.session_management import state_folders

_RECENT_WORKSPACES_MAX = 64
_PER_SESSION_SANDBOX_RE = re.compile(r"\.substrate/sessions/")


def canonical_workspace(path: str) -> str:
    if not path:
        return path
    try:
        expanded = Path(path).expanduser()
        return str(expanded).rstrip("/") or "/"
    except (OSError, RuntimeError):
        return path


def is_per_session_sandbox(path: str) -> bool:
    return bool(_PER_SESSION_SANDBOX_RE.search(path))


def _classify_workspace_shape(path: str) -> str:
    p = Path(path)
    try:
        if (p / ".git").exists():
            return "worktree"
    except OSError:
        pass
    home_sandbox = substrate_home() / "sandbox"
    if path == str(home_sandbox) or path == "~/.substrate/sandbox":
        return "sandbox"
    return "path"


def _is_temp_workspace(path: str) -> bool:
    try:
        p = Path(path).expanduser().resolve()
    except (OSError, RuntimeError):
        return False
    try:
        if p.is_relative_to(substrate_home().expanduser().resolve()):
            return False
    except (OSError, RuntimeError):
        pass
    if any(part.startswith("pytest-of-") for part in p.parts):
        return True
    roots = {"/tmp", "/private/tmp", "/var/folders", "/private/var/folders", tempfile.gettempdir()}  # noqa: S108 — classifying temp paths, not writing to one
    for root in roots:
        try:
            if p.is_relative_to(Path(root).resolve()):
                return True
        except (OSError, RuntimeError):
            continue
    return False


def _file() -> Path:
    return substrate_home() / "recent-workspaces.json"


def _stored_rows() -> list[dict[str, Any]]:
    try:
        held = msgspec.json.decode(_file().read_bytes())
    except (OSError, ValueError, RecursionError):
        return []
    if not isinstance(held, list):
        return []
    return [row for row in held if isinstance(row, dict) and isinstance(row.get("path"), str)]


def remember_workspace(path: str) -> None:
    canonical = canonical_workspace(path)
    if not os.path.isabs(canonical):
        return
    if is_per_session_sandbox(canonical) or _is_temp_workspace(canonical):
        return
    shapes = {canonical: _classify_workspace_shape(canonical)}
    for row in _stored_rows():
        stored = canonical_workspace(row["path"])
        if stored not in shapes:
            shapes[stored] = row.get("shape") or _classify_workspace_shape(stored)
    rows = [{"path": stored, "shape": shape} for stored, shape in shapes.items()]
    with contextlib.suppress(OSError):
        _file().parent.mkdir(parents=True, exist_ok=True)
        _file().write_bytes(msgspec.json.encode(rows[:_RECENT_WORKSPACES_MAX]))


def _add_folder(shapes: dict[str, str], path: str, shape: str) -> None:
    canonical = canonical_workspace(path)
    if canonical in shapes or not os.path.isabs(canonical) or _is_temp_workspace(canonical):
        return
    if Path(canonical).is_dir():
        shapes[canonical] = shape


def _add_state_folder(shapes: dict[str, str], folder: Path, shape: str) -> None:
    canonical = canonical_workspace(str(folder))
    if os.path.isabs(canonical):
        shapes.setdefault(canonical, shape)


def recent_workspaces(session_rows: Iterable[dict[str, Any]]) -> list[dict[str, str]]:
    shapes: dict[str, str] = {}
    for row in _stored_rows():
        if isinstance(row.get("shape"), str):
            _add_folder(shapes, row["path"], row["shape"])
    one_has_its_own = False
    for row in session_rows:
        workspace = canonical_workspace(row.get("workspace") or "")
        if is_per_session_sandbox(workspace):
            one_has_its_own = True
        elif workspace:
            shape = row.get("workspace_shape", _classify_workspace_shape(workspace))
            _add_folder(shapes, workspace, shape or "path")
    if one_has_its_own:
        _add_state_folder(shapes, state_folders.sessions_base(), "per-session-sandboxes")
    _add_state_folder(shapes, substrate_home() / "sandbox", "sandbox")
    return [{"path": path, "shape": shape} for path, shape in shapes.items()]
