# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Python and TypeScript source files of substrate-ui and substrate, listed from git."""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPOSITORIES = {"substrate-ui": ROOT, "substrate": ROOT.parent / "substrate"}
PATTERNS = ("*.py", "*.ts", "*.tsx")
SKIPPED_FOLDERS = ("_deprecated", "node_modules")
SKIPPED_PREFIX = "harness/fixtures/code/"
SKIPPED_NAMES = ("signals_gen.py", "product_imports.json", "gate_index.ts")
SKIPPED_SUFFIX = ".gen.ts"
SKIPPED_TOP = ("runs", "process", "docs")


def skipped(relative: str) -> bool:
    """Whether a path inside a repository is generated, frozen or vendored."""
    path = Path(relative)
    return (
        path.parts[0] in SKIPPED_TOP
        or path.name in SKIPPED_NAMES
        or path.name.endswith(SKIPPED_SUFFIX)
        or any(folder in path.parts for folder in SKIPPED_FOLDERS)
        or f"/{SKIPPED_PREFIX}" in f"/{relative}"
    )


def absolute(path: Path) -> Path:
    """The file on disk for a path that starts with its repository's name."""
    return REPOSITORIES[path.parts[0]].joinpath(*path.parts[1:])


def source_files() -> list[Path]:
    """Every tracked source file of both repositories, each prefixed by its repository name."""
    found: list[Path] = []
    for name, root in REPOSITORIES.items():
        listing = subprocess.run(
            ["git", "ls-files", *PATTERNS],
            cwd=root,
            capture_output=True,
            text=True,
            check=True,
        ).stdout.splitlines()
        for relative in listing:
            if not skipped(relative) and absolute(Path(name) / relative).is_file():
                found.append(Path(name) / relative)
    return sorted(found)


if __name__ == "__main__":
    sys.stdout.write("".join(f"{path}\n" for path in source_files()))
