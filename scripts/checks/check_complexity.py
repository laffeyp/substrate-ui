# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a Python function is more complex than the limit allows.

Ruff's `C901` (McCabe complexity) reports every function over `lint.mccabe.max-complexity`, and has
no baseline. This script supplies one. It runs ruff with `--select C901` and the limit
on the command line over the modules at the root, the app's packages and the scripts,
then compares the findings
with `scripts/checks/complexity_baseline.json`, keyed by file path and qualified function name
(`Class.method`, `outer.inner`) with the complexity number.

It exits 1 on:
  - a function over the limit that the baseline does not list ("not in baseline");
  - a baselined function whose complexity differs from its number, higher or lower ("baseline M");
  - a baselined function that is now at or under the limit, or no longer exists ("stale").

Each failure prints as `path:line function complexity N (baseline M | not in baseline | stale)`.
A stale entry has no current line (ruff reports only functions over the limit), so it prints line 0.

The check never writes. `--prune` rewrites the baseline: it drops stale entries and lowers an entry
whose function got simpler but is still over the limit (the same contract as ESLint's unused
suppressions), and it never adds or raises one. When the baseline file does not exist, `--prune`
writes every current finding, which is how the first baseline is made. A lower number fails the
check too, so a split that simplifies a function lowers its entry in the same change.

Baselines follow code: a card that moves a function carries its entry to the new path in the same
change. Run through the UI's locked environment so ruff is the pinned version:

  uv run --project . python scripts/checks/check_complexity.py          # check
  uv run --project . python scripts/checks/check_complexity.py --prune  # rewrite the baseline
"""

from __future__ import annotations

import ast
import json
import re
import subprocess
import sys
from pathlib import Path

from baselines.entries import merged_keyed
from source_files import require_files

ROOT = Path(__file__).resolve().parents[2]
BASELINE = ROOT / "scripts" / "checks" / "complexity_baseline.json"
LIMIT = 10
MODULES = [
    "server.py",
    "signals_gen.py",
]
FOLDERS = ("backend", "topologies", "command_line", "scripts")
MESSAGE = re.compile(r"^`(?P<name>.+)` is too complex \((?P<complexity>\d+) > \d+\)$")

Key = tuple[str, str]


def _collect_names(node: ast.AST, prefix: str, names: dict[int, str]) -> None:
    for child in ast.iter_child_nodes(node):
        if isinstance(child, ast.ClassDef | ast.FunctionDef | ast.AsyncFunctionDef):
            qualified = f"{prefix}{child.name}"
            if not isinstance(child, ast.ClassDef):
                names[child.lineno] = qualified
            _collect_names(child, f"{qualified}.", names)
        else:
            _collect_names(child, prefix, names)


def qualified_names(path: Path) -> dict[int, str]:
    names: dict[int, str] = {}
    _collect_names(ast.parse(path.read_text(encoding="utf-8")), "", names)
    return names


def python_files(folder: str) -> list[str]:
    return sorted(path.relative_to(ROOT).as_posix() for path in (ROOT / folder).rglob("*.py"))


def checked_files() -> list[str]:
    modules = {module: [module] if (ROOT / module).is_file() else [] for module in MODULES}
    found = modules | {folder: python_files(folder) for folder in FOLDERS}
    require_files("check_complexity", "Python", found)
    return [path for paths in found.values() for path in paths]


def run_ruff() -> list[dict]:
    command = [
        sys.executable,
        "-m",
        "ruff",
        "check",
        "--select",
        "C901",
        "--config",
        f"lint.mccabe.max-complexity = {LIMIT}",
        "--output-format",
        "json",
        "--no-cache",
        "--force-exclude",
        "--exit-zero",
        *checked_files(),
    ]
    done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
    if done.returncode != 0:
        sys.exit(f"check_complexity: ruff exited {done.returncode}: {done.stderr.strip()}")
    return json.loads(done.stdout)


def current_findings() -> dict[Key, tuple[int, int]]:
    found: dict[Key, tuple[int, int]] = {}
    cache: dict[str, dict[int, str]] = {}
    for item in run_ruff():
        if item["code"] != "C901":
            continue
        path = Path(item["filename"]).resolve().relative_to(ROOT).as_posix()
        parsed = MESSAGE.match(item["message"])
        if parsed is None:
            sys.exit(f"check_complexity: unrecognised C901 message: {item['message']!r}")
        names = cache.setdefault(path, qualified_names(ROOT / path))
        line = item["location"]["row"]
        found[(path, names.get(line, parsed["name"]))] = (int(parsed["complexity"]), line)
    return found


def load_baseline() -> dict[Key, int]:
    if not BASELINE.exists():
        return {}
    document = json.loads(BASELINE.read_text(encoding="utf-8"))
    shared = {(e["path"], e["function"]): int(e["complexity"]) for e in document["functions"]}
    return {
        (path, name): complexity
        for (path, name), complexity in merged_keyed("complexity", shared, parts=2).items()
    }


def write_baseline(entries: dict[Key, int]) -> None:
    functions = [
        {"path": path, "function": name, "complexity": number}
        for (path, name), number in sorted(entries.items())
    ]
    document = {"limit": LIMIT, "functions": functions}
    BASELINE.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")


def failures(found: dict[Key, tuple[int, int]], baseline: dict[Key, int]) -> list[str]:
    out: list[str] = []
    for (path, name), (number, line) in sorted(found.items()):
        if (path, name) not in baseline:
            out.append(f"{path}:{line} {name} complexity {number} (not in baseline)")
        elif number != baseline[(path, name)]:
            out.append(
                f"{path}:{line} {name} complexity {number} (baseline {baseline[(path, name)]})"
            )
    for (path, name), number in sorted(baseline.items()):
        if (path, name) not in found:
            out.append(f"{path}:0 {name} complexity {number} (stale)")
    return out


def pruned(found: dict[Key, tuple[int, int]], baseline: dict[Key, int]) -> dict[Key, int]:
    return {key: min(number, found[key][0]) for key, number in baseline.items() if key in found}


def rewrite_baseline(found: dict[Key, tuple[int, int]]) -> None:
    if BASELINE.exists():
        write_baseline(pruned(found, load_baseline()))
    else:
        write_baseline({key: complexity for key, (complexity, _line) in found.items()})


def main(argv: list[str]) -> int:
    found = current_findings()
    if "--prune" in argv:
        rewrite_baseline(found)
        print(f"check_complexity: wrote {BASELINE.relative_to(ROOT)}")
    problems = failures(found, load_baseline())
    for problem in problems:
        print(problem)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
