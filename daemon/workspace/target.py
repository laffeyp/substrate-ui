# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Holding a path inside a session's workspace folder."""

from __future__ import annotations

from pathlib import Path

from substrate_boundary import api


def resolve_workspace_arg(raw: str) -> str:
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


class WorkspaceEscapeError(ValueError):
    pass


def workspace_target(root: Path, rel: str) -> Path:
    if rel.startswith("/") or "\x00" in rel:
        raise WorkspaceEscapeError(f"not a path inside the workspace: {rel!r}")
    base = root.resolve(strict=True)
    target = (base / rel).resolve(strict=False)
    if target != base and base not in target.parents:
        raise WorkspaceEscapeError(f"{rel!r} resolves outside the workspace")
    return target


WRITE_TEMP_PREFIX = ".substrate-write-"
