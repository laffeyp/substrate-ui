# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Holding a path inside a session's workspace folder."""

from __future__ import annotations

from pathlib import Path

from substrate_boundary import api


def _resolve_workspace_arg(raw: str) -> str:
    """A client's workspace string as the absolute directory it names. `~/.substrate/sandbox` is
    the sandbox under this daemon's state root (`substrate_home()/sandbox`, so a test or gate home
    keeps its own); any other `~` expands to the user's home. A relative path is refused: it
    would resolve against the server's working directory and create literal `~` folders there."""
    if raw == "~/.substrate/sandbox" or raw.startswith("~/.substrate/sandbox/"):
        tail = raw[len("~/.substrate/sandbox") :].lstrip("/")
        return (
            str(api.substrate_home() / "sandbox" / tail)
            if tail
            else str(api.substrate_home() / "sandbox")
        )
    path = Path(raw).expanduser()
    if not path.is_absolute():
        raise ValueError(f"workspace must be an absolute path (or start with ~), got {raw!r}")
    return str(path)


# The workspace file API. Each path is held to the session's workspace: an absolute path is
# refused, and so is any path that resolves, symlinks followed, outside it. A write goes on the
# session's record as the kernel's FileWritten before the file changes. A file of any size is
# read, saved, compared with its base and searched by the same path.


class WorkspaceEscapeError(ValueError):
    """A path names something outside the session's workspace."""


def _workspace_target(root: Path, rel: str) -> Path:
    """`rel` inside `root`, resolved. Raises WorkspaceEscapeError for an absolute path, a NUL, or a
    path that resolves (symlinks followed) outside `root`."""
    if rel.startswith("/") or "\x00" in rel:
        raise WorkspaceEscapeError(f"not a path inside the workspace: {rel!r}")
    base = root.resolve(strict=True)
    target = (base / rel).resolve(strict=False)
    if target != base and base not in target.parents:
        raise WorkspaceEscapeError(f"{rel!r} resolves outside the workspace")
    return target


# A write's temp file sits beside its target from `mkstemp` to `os.replace`. The window re-lists
# on the write's record entry, inside that span, so listings skip the server's own write files.
WRITE_TEMP_PREFIX = ".substrate-write-"
