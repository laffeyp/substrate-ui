# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a change touches code, not only comments and docstrings.

The script compares every `.py`, `.ts` and `.tsx` file that differs between a git revision and the
working tree (uncommitted changes included). A file passes when its code is identical in both
texts. A renamed file (git's `-M` detection) is compared by the same rule, the base text at its old
path against the working text at its new path:

  - `.py`: both texts are parsed with `ast.parse`, the docstring of the module and of every class
    and function is removed (a body left empty becomes `pass`), and the two `ast.dump()` strings
    must be equal. Comments never reach the AST.
  - `.ts` and `.tsx`: both texts go through TypeScript's `transpileModule` with `removeComments`,
    and the two emitted JavaScript texts must be equal. One `node` process handles every pair.

An added or deleted `.py`, `.ts` or `.tsx` file fails, since a comment-only change creates and
removes no file. A renamed file whose code changed fails with `renamed with changed code`, and so
does a rename between two suffixes. Exit codes: 0 when no code changed (prints `code unchanged in N
file(s)`), 1 when any file failed (one line per path with the reason), 2 on a missing argument or a
revision git does not know.

Run from the repository root, which is also where `node` resolves `typescript`:

  uv run --project . python scripts/checks/check_code_unchanged.py <base>
"""

from __future__ import annotations

import ast
import json
import subprocess
import sys
from pathlib import Path, PurePosixPath
from typing import NamedTuple

SUFFIXES = (".py", ".ts", ".tsx")
STATUS_REASONS = {"A": "added", "D": "deleted", "C": "added"}
CODE_CHANGED = "code changed"
RENAMED_CHANGED = "renamed with changed code"

NODE_PROGRAM = """
const ts = require("typescript");
const pairs = JSON.parse(require("fs").readFileSync(0, "utf8"));
const emit = (fileName, text) =>
  ts.transpileModule(text, {
    fileName,
    compilerOptions: {
      removeComments: true,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
const differing = pairs
  .filter((p) => emit(p.path, p.base) !== emit(p.path, p.work))
  .map((p) => p.path);
process.stdout.write(JSON.stringify(differing));
"""

DOCUMENTED = (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)


class Change(NamedTuple):
    status: str
    old_path: str
    path: str

    @property
    def is_renamed(self) -> bool:
        return self.old_path != self.path


def git(*arguments: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["git", *arguments], capture_output=True, text=True, check=False)


def revision_known(base: str) -> bool:
    if base.startswith("-"):
        return False
    return git("rev-parse", "--verify", "--quiet", f"{base}^{{commit}}").returncode == 0


def source_changes(base: str) -> list[Change]:
    changes = []
    for line in git("diff", "--name-status", "-M", base).stdout.splitlines():
        status, *paths = line.split("\t")
        if any(path.endswith(SUFFIXES) for path in paths):
            changes.append(Change(status[0], old_path=paths[0], path=paths[-1]))
    return changes


def base_text(base: str, change: Change) -> str:
    return git("show", f"{base}:{change.old_path}").stdout


def work_text(change: Change) -> str:
    return Path(change.path).read_text(encoding="utf-8")


def strip_docstring(node: ast.AST) -> None:
    body = node.body  # type: ignore[attr-defined]
    first = body[0] if body else None
    is_doc = (
        isinstance(first, ast.Expr)
        and isinstance(first.value, ast.Constant)
        and isinstance(first.value.value, str)
    )
    if is_doc:
        del body[0]
        if not body:
            body.append(ast.Pass())


def python_code_dump(text: str) -> str:
    tree = ast.parse(text)
    for node in ast.walk(tree):
        if isinstance(node, DOCUMENTED):
            strip_docstring(node)
    return ast.dump(tree)


def failure_by_path(change: Change) -> str | None:
    if change.status in STATUS_REASONS:
        return STATUS_REASONS[change.status]
    if PurePosixPath(change.old_path).suffix != PurePosixPath(change.path).suffix:
        return RENAMED_CHANGED
    return None


def python_failure(base: str, change: Change) -> str | None:
    try:
        before = python_code_dump(base_text(base, change))
        after = python_code_dump(work_text(change))
    except SyntaxError as error:
        return f"parse error: {error}"
    return None if before == after else CODE_CHANGED


def typescript_failures(base: str, changes: list[Change]) -> dict[str, str]:
    if not changes:
        return {}
    pairs = [
        {"path": change.path, "base": base_text(base, change), "work": work_text(change)}
        for change in changes
    ]
    run = subprocess.run(
        ["node", "-e", NODE_PROGRAM],
        input=json.dumps(pairs),
        capture_output=True,
        text=True,
        check=False,
    )
    if run.returncode != 0:
        return {change.path: f"node failed: {run.stderr.strip()}" for change in changes}
    return dict.fromkeys(json.loads(run.stdout), CODE_CHANGED)


def failures_by_code(base: str, changes: list[Change]) -> dict[str, str]:
    python = [change for change in changes if change.path.endswith(".py")]
    typescript = [change for change in changes if not change.path.endswith(".py")]
    found = {
        change.path: failure
        for change in python
        if (failure := python_failure(base, change)) is not None
    }
    found |= typescript_failures(base, typescript)
    renamed = {change.path for change in changes if change.is_renamed}
    return {
        path: RENAMED_CHANGED if path in renamed and failure == CODE_CHANGED else failure
        for path, failure in found.items()
    }


def collect_failures(base: str, changes: list[Change]) -> dict[str, str]:
    by_path = {
        change.path: failure
        for change in changes
        if (failure := failure_by_path(change)) is not None
    }
    comparable = [change for change in changes if change.path not in by_path]
    return by_path | failures_by_code(base, comparable)


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: check_code_unchanged.py <base-revision>")
        return 2
    base = sys.argv[1]
    if not revision_known(base):
        print(f"unknown git revision: {base}")
        return 2
    changes = source_changes(base)
    failures = collect_failures(base, changes)
    if failures:
        for path, failure in sorted(failures.items()):
            print(f"{path}: {failure}")
        return 1
    print(f"code unchanged in {len(changes)} file(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
