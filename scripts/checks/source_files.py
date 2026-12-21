# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Python and TypeScript source files of substrate-ui and substrate, listed from git."""

import subprocess
import sys
from collections.abc import Collection, Mapping
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REPOSITORIES = {"substrate-ui": ROOT, "substrate": ROOT.parent / "substrate"}
PATTERNS = ("*.py", "*.ts", "*.tsx")
SKIPPED_FOLDERS = ("_deprecated", "node_modules")
SKIPPED_PREFIX = "harness/fixtures/code/"
SKIPPED_NAMES = ("signals_gen.py", "product_imports.json", "gate_index.ts")
SKIPPED_SUFFIX = ".gen.ts"
SKIPPED_TOP = ("runs", "process", "docs")


def skipped(relative: str) -> bool:
    path = Path(relative)
    return (
        path.parts[0] in SKIPPED_TOP
        or path.name in SKIPPED_NAMES
        or path.name.endswith(SKIPPED_SUFFIX)
        or any(folder in path.parts for folder in SKIPPED_FOLDERS)
        or f"/{SKIPPED_PREFIX}" in f"/{relative}"
    )


def absolute(path: Path) -> Path:
    return REPOSITORIES[path.parts[0]].joinpath(*path.parts[1:])


def require_files(check: str, kind: str, found: Mapping[str, Collection[object]]) -> None:
    empty = [place for place, files in found.items() if not files]
    if empty:
        sys.exit("\n".join(f"{check}: {place} gives no {kind} file to read" for place in empty))


def tracked(root: Path, patterns: tuple[str, ...]) -> list[str]:
    if not root.is_dir():
        return []
    listing = subprocess.run(
        ["git", "ls-files", *patterns], cwd=root, capture_output=True, text=True, check=True
    )
    return listing.stdout.splitlines()


def repository_files(name: str, patterns: tuple[str, ...]) -> list[Path]:
    listed = tracked(REPOSITORIES[name], patterns)
    paths = [Path(name) / relative for relative in listed if not skipped(relative)]
    return [path for path in paths if absolute(path).is_file()]


def source_files(patterns: tuple[str, ...] = PATTERNS) -> list[Path]:
    found = {name: repository_files(name, patterns) for name in REPOSITORIES}
    require_files("source_files", " ".join(patterns), found)
    return sorted(path for paths in found.values() for path in paths)


if __name__ == "__main__":
    sys.stdout.write("".join(f"{path}\n" for path in source_files()))
