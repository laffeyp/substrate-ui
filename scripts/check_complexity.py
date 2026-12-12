# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a Python function is more complex than the limit allows (Sprint 610).

Ruff's `C901` (McCabe complexity) reports every function over `lint.mccabe.max-complexity`, but ruff
has no baseline feature, so a limit of 10 over today's code would fail on the first run. This script
supplies the baseline. It runs ruff with `--select C901` and the limit passed on the command line
(ruff.toml is not changed) over the repository's top-level Python modules and `scripts/*.py`, then
compares the findings with `scripts/complexity_baseline.json`, keyed by file path and qualified
function name (`Class.method`, `outer.inner`) with the complexity number.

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
change. Run through the kernel's locked environment so ruff is the pinned version:

  uv run --project ../substrate python scripts/check_complexity.py          # check
  uv run --project ../substrate python scripts/check_complexity.py --prune  # rewrite the baseline
"""

from __future__ import annotations

import ast
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASELINE = ROOT / "scripts" / "complexity_baseline.json"
LIMIT = 10
MODULES = [
    "server.py",
    "language_child.py",
    "session_errors.py",
    "demo_topologies.py",
    "substrate_boundary.py",
    "signals_gen.py",
    "gen_demo_records.py",
]
MESSAGE = re.compile(r"^`(?P<name>.+)` is too complex \((?P<complexity>\d+) > \d+\)$")

Key = tuple[str, str]  # (path relative to the repository root, qualified function name)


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
    """Map the line of each `def` in a file to its qualified name."""
    names: dict[int, str] = {}
    _collect_names(ast.parse(path.read_text(encoding="utf-8")), "", names)
    return names


def run_ruff() -> list[dict]:
    """Ruff's C901 findings as parsed JSON. `--exit-zero` so a nonzero exit means ruff itself
    failed."""
    files = [
        *MODULES,
        *sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "daemon").rglob("*.py")),
        *sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "scripts").glob("*.py")),
    ]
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
        *files,
    ]
    done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
    if done.returncode != 0:
        sys.exit(f"check_complexity: ruff exited {done.returncode}: {done.stderr.strip()}")
    return json.loads(done.stdout)


def current_findings() -> dict[Key, tuple[int, int]]:
    """(path, qualified name) -> (complexity, line) for every function over the limit."""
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
    data = json.loads(BASELINE.read_text(encoding="utf-8"))
    return {(e["path"], e["function"]): int(e["complexity"]) for e in data["functions"]}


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
    """The baseline without stale entries, each entry lowered to today's number. Never adds."""
    return {key: min(number, found[key][0]) for key, number in baseline.items() if key in found}


def main(argv: list[str]) -> int:
    found = current_findings()
    baseline = load_baseline()
    if "--prune" in argv:
        first_run = not BASELINE.exists()  # no baseline yet: today's findings become it
        write_baseline(
            {k: n for k, (n, _line) in found.items()} if first_run else pruned(found, baseline)
        )
        print(f"check_complexity: wrote {BASELINE.relative_to(ROOT)}")
        baseline = load_baseline()
    problems = failures(found, baseline)
    for line in problems:
        print(line)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
