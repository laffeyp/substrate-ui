# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Check that every gate file has an index entry and every entry has a tracked file."""

import json
import re
import subprocess
import sys
from pathlib import Path

from source_files import require_files

INDEX = "harness/gate_index.ts"
INDEX_PARTS = "harness/gate_index/"
MACHINERY = {INDEX, "harness/run_gates.ts"}
SKIPPED_PARTS = {"lib", "library", "fixtures", ".scratch"}
DIRECT = re.compile(r"^harness/(shakeout/)?[^/]+\.ts$")
SCRIPT_PATH = re.compile(r"harness/[\w/]+\.ts")
MAIN = re.compile(r"^(export )?(async )?function main\(", re.M)
ENTRY_PATH = re.compile(r'^\s+path: "([^"]+)",$', re.M)


def tracked_files() -> list[str]:
    listing = subprocess.run(
        ["git", "ls-files", "harness"], capture_output=True, text=True, check=True
    )
    return listing.stdout.splitlines()


def script_paths() -> set[str]:
    scripts = json.loads(Path("package.json").read_text())["scripts"]
    return {path for command in scripts.values() for path in SCRIPT_PATH.findall(command)}


def needs_an_entry(path: str, run_by_script: set[str]) -> bool:
    if not path.endswith(".ts") or path in MACHINERY or SKIPPED_PARTS & set(Path(path).parts):
        return False
    if path in run_by_script:
        return True
    return bool(DIRECT.match(path)) and bool(MAIN.search(Path(path).read_text(errors="replace")))


def indexed_paths(files: list[str]) -> list[str]:
    modules = [INDEX, *(path for path in files if path.startswith(INDEX_PARTS))]
    return [path for module in modules for path in ENTRY_PATH.findall(Path(module).read_text())]


def files_without_an_entry(files: list[str], indexed: set[str]) -> list[str]:
    run_by_script = script_paths()
    return [path for path in files if path not in indexed and needs_an_entry(path, run_by_script)]


def main() -> int:
    files = tracked_files()
    gates = [path for path in files if path.endswith(".ts")]
    require_files("check_gate_index", "TypeScript", {"harness": gates})
    entries = indexed_paths(files)
    unlisted = files_without_an_entry(files, set(entries))
    missing = sorted(set(entries) - set(files))
    for path in unlisted:
        print(f"no entry: {path}")
    for path in missing:
        print(f"no file: {path}")
    print(
        f"{len(entries)} entries, {len(unlisted)} files without an entry, "
        f"{len(missing)} entries without a file"
    )
    return 1 if unlisted or missing else 0


if __name__ == "__main__":
    sys.exit(main())
