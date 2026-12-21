# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a dead export, file, dependency or Python name is not one the baseline holds.

knip (TypeScript) and vulture (Python) each hold a finding in a coarser unit than the finding:
knip's `ignoreIssues` turns an issue type off for a whole file, and vulture has no way to hold an
unreachable-code line. This script runs both tools with no such holds and compares every finding
with `scripts/checks/dead_code_baseline.json`. A finding is keyed by file, kind and symbol:

  - knip: the file knip reports, its issue type (`exports`, `types`, `files`, `dependencies`,
    `enumMembers`, ...) and the name (`Enum.member` for an enum member; `a|b` for the symbols of a
    duplicate export);
  - vulture: the file, the kind (`unused function`, `unused variable`, ...) and the quoted name; for
    a finding with no name (`unreachable code after 'raise'`) the kind is the message before
    ` after ` and the symbol is the text of the line.

Two findings of one kind and name in one file are one key, so one baseline entry holds both.

It exits 1 on:
  - a finding the baseline does not list ("not in baseline");
  - a baseline entry no finding matches any more ("stale").

Each failure prints as `path:line kind symbol (not in baseline | stale)`. A stale entry has no
current line, so it prints line 0.

The check never writes. `--prune` rewrites the baseline without its stale entries and never adds
one. When the baseline file does not exist, `--prune` writes every current finding, which is how
the first baseline is made. An entry's `note` (why it is held) is kept as written.

Baselines follow code: a card that moves a finding carries its entry to the new path in the same
change. knip is the copy in node_modules (`npm ci`); vulture runs through `uvx` at the pinned
version, as pre-commit does. Run through the UI's locked environment, as the other scripts are:

  uv run --project . python scripts/checks/check_dead_code.py          # check
  uv run --project . python scripts/checks/check_dead_code.py --prune  # rewrite the baseline

Scope: knip reads knip.jsonc (generated `*.gen.ts` files are excluded there); vulture reads
`VULTURE` at `--min-confidence 60`, with `vulture_whitelist.py` holding the names reached by
name or by string. `signals_gen.py` is generated and not scanned.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

from baselines.entries import merged_keyed
from source_files import require_files

ROOT = Path(__file__).resolve().parents[2]
BASELINE = ROOT / "scripts" / "checks" / "dead_code_baseline.json"
KNIP = ["node_modules/.bin/knip", "--no-progress", "--reporter", "json", "--no-exit-code"]
KNIP_FOLDERS = ("src", "harness")
VULTURE_FOLDERS = ("backend", "topologies", "command_line", "scripts")
VULTURE = [
    "uvx",
    "vulture@2.16",
    "--min-confidence",
    "60",
    "server.py",
    *VULTURE_FOLDERS,
    "vulture_whitelist.py",
]


def _require(kind: str, suffixes: tuple[str, ...], folders: tuple[str, ...]) -> None:
    found = {
        folder: [path for path in (ROOT / folder).rglob("*") if path.suffix in suffixes]
        for folder in folders
    }
    require_files("check_dead_code", kind, found)


VULTURE_OK = {0, 3}
REPORT = re.compile(
    r"^(?P<path>.+?):(?P<line>\d+): (?P<message>.+) \(\d+% confidence(?:, \d+ lines?)?\)$"
)
NAMED = re.compile(r"^(?P<kind>unused \w+) '(?P<name>.+)'$")
KNIP_LABELS = ("file", "owners")

Key = tuple[str, str, str]


def _run(command: list[str], who: str, ok: set[int]) -> str:
    done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
    if done.returncode not in ok:
        sys.exit(f"check_dead_code: {who} exited {done.returncode}: {done.stderr.strip()}")
    return done.stdout


def _knip_symbol(item: dict | list[dict]) -> str:
    if isinstance(item, list):
        return "|".join(sorted(entry["name"] for entry in item))
    if item.get("namespace"):
        return f"{item['namespace']}.{item['name']}"
    return item["name"]


def _knip_line(item: dict | list[dict]) -> int:
    return 0 if isinstance(item, list) else item.get("line", 0)


def knip_findings() -> dict[Key, int]:
    _require("TypeScript", (".ts", ".tsx"), KNIP_FOLDERS)
    report = json.loads(_run(KNIP, "knip", {0}))
    return {
        (row["file"], kind, _knip_symbol(item)): _knip_line(item)
        for row in report["issues"]
        for kind, items in row.items()
        if kind not in KNIP_LABELS
        for item in items
    }


def _source_line(path: str, line: int) -> str:
    return (ROOT / path).read_text(encoding="utf-8").splitlines()[line - 1].strip()


def _vulture_finding(text: str) -> tuple[Key, int]:
    parsed = REPORT.match(text)
    if parsed is None:
        sys.exit(f"check_dead_code: unrecognised vulture line: {text!r}")
    path, line, message = parsed["path"], int(parsed["line"]), parsed["message"]
    named = NAMED.match(message)
    if named:
        return (path, named["kind"], named["name"]), line
    return (path, message.split(" after ")[0], _source_line(path, line)), line


def vulture_findings() -> dict[Key, int]:
    _require("Python", (".py",), VULTURE_FOLDERS)
    return dict(
        _vulture_finding(text) for text in _run(VULTURE, "vulture", VULTURE_OK).splitlines()
    )


def current_findings() -> dict[Key, int]:
    return {**knip_findings(), **vulture_findings()}


def load_baseline() -> dict[Key, str]:
    if not BASELINE.exists():
        return {}
    document = json.loads(BASELINE.read_text(encoding="utf-8"))
    shared = {(e["file"], e["kind"], e["symbol"]): e.get("note", "") for e in document["findings"]}
    return {
        (path, kind, symbol): note
        for (path, kind, symbol), note in merged_keyed("dead_code", shared, parts=3).items()
    }


def write_baseline(entries: dict[Key, str]) -> None:
    findings = []
    for (path, kind, symbol), note in sorted(entries.items()):
        entry = {"file": path, "kind": kind, "symbol": symbol}
        if note:
            entry["note"] = note
        findings.append(entry)
    BASELINE.write_text(json.dumps({"findings": findings}, indent=2) + "\n", encoding="utf-8")


def failures(found: dict[Key, int], baseline: dict[Key, str]) -> list[str]:
    out: list[str] = []
    for (path, kind, symbol), line in sorted(found.items()):
        if (path, kind, symbol) not in baseline:
            out.append(f"{path}:{line} {kind} {symbol} (not in baseline)")
    for path, kind, symbol in sorted(baseline):
        if (path, kind, symbol) not in found:
            out.append(f"{path}:0 {kind} {symbol} (stale)")
    return out


def pruned(found: dict[Key, int], baseline: dict[Key, str]) -> dict[Key, str]:
    return {key: note for key, note in baseline.items() if key in found}


def rewrite_baseline(found: dict[Key, int]) -> None:
    if BASELINE.exists():
        write_baseline(pruned(found, load_baseline()))
    else:
        write_baseline(dict.fromkeys(found, ""))


def main(argv: list[str]) -> int:
    found = current_findings()
    if "--prune" in argv:
        rewrite_baseline(found)
        print(f"check_dead_code: wrote {BASELINE.relative_to(ROOT)}")
    problems = failures(found, load_baseline())
    for problem in problems:
        print(problem)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
