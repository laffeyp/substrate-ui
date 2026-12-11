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

  uv run --project ../substrate python scripts/check_code_unchanged.py <base>
"""

from __future__ import annotations

import ast
import json
import os
import subprocess
import sys

SUFFIXES = (".py", ".ts", ".tsx")
STATUS_REASONS = {"A": "added", "D": "deleted", "C": "added"}
RENAMED_CHANGED = "renamed with changed code"

# Reads [{path, base, work}] on stdin, prints the JSON list of paths whose emitted code differs.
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

DEF_NODES = (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)


def git(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["git", *args], capture_output=True, text=True, check=False)


def revision_known(base: str) -> bool:
    if base.startswith("-"):
        return False
    return git("rev-parse", "--verify", "--quiet", f"{base}^{{commit}}").returncode == 0


def changed_entries(base: str) -> list[tuple[str, list[str]]]:
    """Return (status letter, paths) for each differing file with a kept suffix."""
    out = git("diff", "--name-status", "-M", base).stdout
    entries = []
    for line in out.splitlines():
        fields = line.split("\t")
        paths = fields[1:]
        if any(p.endswith(SUFFIXES) for p in paths):
            entries.append((fields[0][0], paths))
    return entries


def base_text(base: str, path: str) -> str:
    return git("show", f"{base}:{path}").stdout


def work_text(path: str) -> str:
    with open(path, encoding="utf-8") as handle:
        return handle.read()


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
        if isinstance(node, DEF_NODES):
            strip_docstring(node)
    return ast.dump(tree)


def python_failure(base: str, old_path: str, path: str) -> str | None:
    try:
        before = python_code_dump(base_text(base, old_path))
        after = python_code_dump(work_text(path))
    except SyntaxError as err:
        return f"parse error: {err}"
    return None if before == after else "code changed"


def typescript_failures(base: str, moves: list[tuple[str, str]]) -> dict[str, str]:
    if not moves:
        return {}
    paths = [new for _, new in moves]
    pairs = [
        {"path": new, "base": base_text(base, old), "work": work_text(new)} for old, new in moves
    ]
    run = subprocess.run(
        ["node", "-e", NODE_PROGRAM],
        input=json.dumps(pairs),
        capture_output=True,
        text=True,
        check=False,
    )
    if run.returncode != 0:
        return {p: f"node failed: {run.stderr.strip()}" for p in paths}
    return {p: "code changed" for p in json.loads(run.stdout)}


def renamed_reason(status: str, reason: str) -> str:
    return RENAMED_CHANGED if status == "R" and reason == "code changed" else reason


def collect_failures(base: str, entries: list[tuple[str, list[str]]]) -> tuple[dict[str, str], int]:
    """Return (path -> reason, number of files checked)."""
    failures: dict[str, str] = {}
    ts_moves: list[tuple[str, str]] = []
    for status, paths in entries:
        old_path, path = paths[0], paths[-1]
        if status in STATUS_REASONS:
            failures[path] = STATUS_REASONS[status]
        elif os.path.splitext(old_path)[1] != os.path.splitext(path)[1]:
            failures[path] = RENAMED_CHANGED
        elif path.endswith(".py"):
            reason = python_failure(base, old_path, path)
            if reason:
                failures[path] = renamed_reason(status, reason)
        else:
            ts_moves.append((old_path, path))
    ts_failures = typescript_failures(base, ts_moves)
    renamed = {new for (old, new) in ts_moves if old != new}
    failures.update(
        {p: renamed_reason("R" if p in renamed else "M", r) for p, r in ts_failures.items()}
    )
    return failures, len(entries)


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: check_code_unchanged.py <base-revision>")
        return 2
    base = sys.argv[1]
    if not revision_known(base):
        print(f"unknown git revision: {base}")
        return 2
    failures, checked = collect_failures(base, changed_entries(base))
    if failures:
        for path, reason in sorted(failures.items()):
            print(f"{path}: {reason}")
        return 1
    print(f"code unchanged in {checked} file(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
