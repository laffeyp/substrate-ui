# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a comment or string puts `server.py` beside a name that now lives under `backend/`.

Prints `path:line: name` for each such line in a tracked `.py`, `.ts`, `.tsx` or `.md` file and
exits 1.

  uv run --project . python scripts/checks/check_server_refs.py [root]
"""

from __future__ import annotations

import ast
import re
import subprocess
import sys
from pathlib import Path

from source_files import require_files

SUFFIXES = (".py", ".ts", ".tsx", ".md")
SKIPPED_TOP = {"process", "runs", "handoffs", "BLACKBOARD.md", "KIT_DIARY.md"}
SKIPPED_PREFIX = ("src/renderer/vocabulary/signals/",)
NAME_BESIDE_SERVER = re.compile(
    r"server\.py[ `:(,]{0,4}([A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_][A-Za-z_0-9]*)*)"
)


def skipped(path: str) -> bool:
    parts = path.split("/")
    return parts[0] in SKIPPED_TOP or "_deprecated" in parts or path.startswith(SKIPPED_PREFIX)


def target_names(node: ast.stmt) -> set[str]:
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
        return {node.name}
    targets: list[ast.expr] = []
    if isinstance(node, ast.Assign):
        targets = list(node.targets)
    elif isinstance(node, (ast.AnnAssign, ast.AugAssign)):
        targets = [node.target]
    return {target.id for target in targets if isinstance(target, ast.Name)}


def defined_names(source: str) -> set[str]:
    names: set[str] = set()
    for node in ast.parse(source).body:
        names |= target_names(node)
        if isinstance(node, ast.ClassDef):
            for member in node.body:
                if isinstance(member, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    names.add(member.name)
    return names


def read(root: Path, path: str) -> str:
    return (root / path).read_text(encoding="utf-8", errors="replace")


def tracked(root: Path) -> list[str]:
    listing = subprocess.run(
        ["git", "-C", str(root), "ls-files"], capture_output=True, text=True, check=True
    )
    return [
        path
        for path in listing.stdout.splitlines()
        if path.endswith(SUFFIXES) and not skipped(path)
    ]


def names_moved_to_the_backend(root: Path, paths: list[str]) -> set[str]:
    modules = [path for path in paths if path.startswith("backend/") and path.endswith(".py")]
    require_files("check_server_refs", "Python", {"backend": modules})
    backend = {name for path in modules for name in defined_names(read(root, path))}
    server = defined_names(read(root, "server.py")) if (root / "server.py").exists() else set()
    return backend - server


def names_beside_server(line: str) -> list[str]:
    return [match.group(1).split(".")[-1] for match in NAME_BESIDE_SERVER.finditer(line)]


def findings(root: Path) -> list[str]:
    paths = tracked(root)
    moved = names_moved_to_the_backend(root, paths)
    return [
        f"{path}:{number}: {name}"
        for path in paths
        for number, line in enumerate(read(root, path).splitlines(), 1)
        for name in names_beside_server(line)
        if name in moved
    ]


def main() -> int:
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.cwd()
    found = findings(root)
    for line in found:
        print(line)
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
