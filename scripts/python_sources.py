# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Discover tracked Python modules, regular packages and maintenance scripts."""

import os
import subprocess
import sys
from pathlib import Path

VULTURE_WHITELIST = "vulture_whitelist.py"
EXCLUDED_ROOT_MODULES = {"signals_gen.py", VULTURE_WHITELIST}
EXCLUDED_DIRECTORIES = {
    "__pycache__",
    "_deprecated",
    "build",
    "dist",
    "node_modules",
    "vendor",
    "venv",
}
EXCLUDED_PATHS = {
    Path(name) for name in ("captures", "docs", "harness/fixtures", "process", "runs", "tests")
}


def _source_directory(relative: Path) -> bool:
    return (
        relative not in EXCLUDED_PATHS
        and relative.name not in EXCLUDED_DIRECTORIES
        and not relative.name.startswith(".")
    )


def _tracked_python_paths(root: Path) -> set[Path]:
    try:
        listing = subprocess.run(
            ["git", "ls-files", "-z", "--", "*.py"],
            cwd=root,
            capture_output=True,
            check=True,
        ).stdout
    except subprocess.CalledProcessError as error:
        detail = os.fsdecode(error.stderr).strip()
        sys.exit(f"python_sources: git ls-files exited {error.returncode}: {detail}")
    except OSError as error:
        sys.exit(f"python_sources: could not run git ls-files: {error}")
    return {Path(os.fsdecode(name)) for name in listing.split(b"\0") if name}


def _live_source(root: Path, relative: Path) -> bool:
    path = root / relative
    return (
        relative.suffix == ".py"
        and not relative.name.startswith(".")
        and all(
            _source_directory(parent) and not (root / parent).is_symlink()
            for parent in reversed(relative.parents[:-1])
        )
        and not path.is_symlink()
        and path.is_file()
    )


def python_sources(root: Path) -> list[str]:
    files = {path for path in _tracked_python_paths(root) if _live_source(root, path)}
    return sorted(
        path.as_posix()
        for path in files
        if path.as_posix() not in EXCLUDED_ROOT_MODULES
        and (
            len(path.parts) == 1
            or path.parts[0] == "scripts"
            or Path(path.parts[0], "__init__.py") in files
        )
    )
