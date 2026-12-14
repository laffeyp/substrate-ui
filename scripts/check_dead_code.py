# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a dead export, file, dependency or Python name is not one the baseline holds (Sprint
626).

knip (TypeScript) and vulture (Python) each hold a finding in a coarser unit than the finding:
knip's `ignoreIssues` turns an issue type off for a whole file, and vulture has no way to hold an
unreachable-code line. This script runs both tools with no such holds and compares every finding
with `scripts/dead_code_baseline.json`. A finding is keyed by file, kind and symbol:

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
version, as pre-commit does. Run through the kernel's locked environment, as the other scripts are:

  uv run --project ../substrate python scripts/check_dead_code.py          # check
  uv run --project ../substrate python scripts/check_dead_code.py --prune  # rewrite the baseline

Scope: knip reads knip.jsonc (generated `*.gen.ts` files are excluded there). Vulture reads the
repository's Python modules, packages and scripts at `--min-confidence 60`, with
`vulture_whitelist.py` holding the names reached by name or by string. Discovery excludes the
generated `signals_gen.py`, which accounted for 523 of the 539 findings of the first run.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

from baselines.entries import merged_keyed
from python_sources import VULTURE_WHITELIST, python_sources

ROOT = Path(__file__).resolve().parent.parent
BASELINE = ROOT / "scripts" / "dead_code_baseline.json"
KNIP = ["node_modules/.bin/knip", "--no-progress", "--reporter", "json", "--no-exit-code"]
VULTURE = ["uvx", "vulture@2.16", "--min-confidence", "60"]
VULTURE_OK = {0, 3}
REPORT = re.compile(
    r"^(?P<path>.+?):(?P<line>\d+): (?P<message>.+) \(\d+% confidence(?:, \d+ lines?)?\)$"
)
NAMED = re.compile(r"^(?P<kind>unused \w+) '(?P<name>.+)'$")

Key = tuple[str, str, str]


def _run(command: list[str], who: str, ok: set[int]) -> subprocess.CompletedProcess[str]:
    done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
    if done.returncode not in ok:
        sys.exit(f"check_dead_code: {who} exited {done.returncode}: {done.stderr.strip()}")
    return done


def _knip_symbol(item: dict | list) -> str:
    if isinstance(item, list):
        return "|".join(sorted(entry["name"] for entry in item))
    if item.get("namespace"):
        return f"{item['namespace']}.{item['name']}"
    return item["name"]


def knip_findings() -> dict[Key, int]:
    found: dict[Key, int] = {}
    report = json.loads(_run(KNIP, "knip", {0}).stdout)
    if not isinstance(report, dict) or not isinstance(report.get("issues"), list):
        sys.exit("check_dead_code: expected a JSON issues list from knip")
    for row in report["issues"]:
        if not isinstance(row, dict) or not isinstance(row.get("file"), str):
            sys.exit("check_dead_code: expected a file path for each knip issue row")
        for kind, items in row.items():
            if kind in ("file", "owners"):
                continue
            if not isinstance(items, list):
                sys.exit(f"check_dead_code: expected a knip findings list for {kind!r}")
            for item in items:
                line = 0 if isinstance(item, list) else item.get("line", 0)
                found[(row["file"], kind, _knip_symbol(item))] = line
    return found


def _source_line(path: str, line: int) -> str:
    return (ROOT / path).read_text(encoding="utf-8").splitlines()[line - 1].strip()


def vulture_findings() -> dict[Key, int]:
    found: dict[Key, int] = {}
    command = [*VULTURE, "--", *python_sources(ROOT), VULTURE_WHITELIST]
    done = _run(command, "vulture", VULTURE_OK)
    lines = done.stdout.splitlines()
    if bool(lines) != (done.returncode == 3):
        sys.exit(f"check_dead_code: vulture output is inconsistent with exit {done.returncode}")
    for text in lines:
        parsed = REPORT.match(text)
        if parsed is None:
            sys.exit(f"check_dead_code: unrecognised vulture line: {text!r}")
        path, line, message = parsed["path"], int(parsed["line"]), parsed["message"]
        named = NAMED.match(message)
        if named:
            found[(path, named["kind"], named["name"])] = line
        else:
            kind = message.split(" after ")[0]
            found[(path, kind, _source_line(path, line))] = line
    return found


def current_findings() -> dict[Key, int]:
    return {**knip_findings(), **vulture_findings()}


def load_baseline() -> dict[Key, str]:
    if not BASELINE.exists():
        return {}
    data = json.loads(BASELINE.read_text(encoding="utf-8"))
    shared: dict[tuple[str, ...], int | str] = {
        (e["file"], e["kind"], e["symbol"]): e.get("note", "") for e in data["findings"]
    }
    return {(k[0], k[1], k[2]): str(v) for k, v in merged_keyed("dead_code", shared, 3).items()}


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


def main(argv: list[str]) -> int:
    found = current_findings()
    baseline = load_baseline()
    if "--prune" in argv:
        first_run = not BASELINE.exists()
        write_baseline({key: "" for key in found} if first_run else pruned(found, baseline))
        print(f"check_dead_code: wrote {BASELINE.relative_to(ROOT)}")
        baseline = load_baseline()
    problems = failures(found, baseline)
    for line in problems:
        print(line)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
