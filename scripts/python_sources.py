# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Discover the working tree's Python modules, regular packages and maintenance scripts."""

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


def _python_file(path: Path) -> bool:
    return (
        path.suffix == ".py"
        and not path.name.startswith(".")
        and path.is_file()
        and not path.is_symlink()
    )


def python_sources(root: Path) -> list[str]:
    children = list(root.iterdir())
    files = [
        path.name
        for path in children
        if path.name not in EXCLUDED_ROOT_MODULES and _python_file(path)
    ]
    for package in children:
        if (
            not package.is_dir()
            or package.is_symlink()
            or not _source_directory(Path(package.name))
        ):
            continue
        if package.name != "scripts" and not _python_file(package / "__init__.py"):
            continue
        for directory, subdirectories, filenames in package.walk():
            relative = directory.relative_to(root)
            subdirectories[:] = [
                name for name in subdirectories if _source_directory(relative / name)
            ]
            files.extend(
                (relative / name).as_posix() for name in filenames if _python_file(directory / name)
            )
    return sorted(files)
