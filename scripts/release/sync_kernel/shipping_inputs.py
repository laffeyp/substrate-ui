# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Whether the checkout stands at the commit an update builds, with no change in what ships."""

from __future__ import annotations

from pathlib import Path

from .commands import Commands
from .utils import head_of, require

ROOT_MODULES = ":(top,glob)*.py"
SHIPPING = (
    "topologies",
    "backend",
    "command_line",
    "src",
    "harness",
    "scripts",
    "build",
    "electron-builder.config.js",
    "package.json",
    "package-lock.json",
    ".npmrc",
    ".node-version",
    ".nvmrc",
    ".python-version",
    "pyproject.toml",
    "uv.lock",
    "setup.cfg",
    "mypy.ini",
    "eslint.config.mjs",
    "eslint-suppressions.json",
    "tsconfig.json",
    "vite.config.ts",
    ".gitignore",
    ".gitattributes",
)
GENERATED = (
    "build/python",
    "build/python-native",
    "harness/.scratch",
    "harness/shakeout/.scratch",
)


def require_clean(commands: Commands, checkout: Path, head: str) -> None:
    require(head_of(commands, checkout) == head, "UI HEAD changed during the update")
    paths = (ROOT_MODULES, *SHIPPING)
    tagged = commands.output_of("git", "ls-files", "-vz", "--", *paths).stdout
    require(
        not any(_is_hidden_from_status(entry) for entry in tagged.split("\0")),
        "shipping inputs have skip-worktree or assume-unchanged flags",
    )
    status = commands.output_of(
        "git",
        "status",
        "--porcelain=v1",
        "-z",
        "--untracked-files=all",
        "--ignored=matching",
        "--",
        *paths,
    ).stdout
    changed = [row for row in status.split("\0") if row and not _is_allowed(row)]
    require(not changed, "UI shipping inputs differ from HEAD:\n" + "\n".join(changed))


def _is_hidden_from_status(entry: str) -> bool:
    return entry.startswith(("S ", "s ")) or entry[:1].islower()


def _is_allowed(row: str) -> bool:
    path = row[3:].rstrip("/")
    return row.startswith("!! ") and (not _is_shipping(path) or _is_generated(path))


def _is_shipping(path: str) -> bool:
    first = path.split("/", 1)[0]
    return first in SHIPPING or (first == path and path.endswith(".py"))


def _is_generated(path: str) -> bool:
    return (
        any(path == folder or path.startswith(f"{folder}/") for folder in GENERATED)
        or "__pycache__" in Path(path).parts
        or Path(path).suffix in {".pyc", ".pyo"}
        or Path(path).name == ".DS_Store"
    )
