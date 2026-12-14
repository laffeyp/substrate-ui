# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Check that every gate file has an index entry and every entry has a tracked file."""

import json
import re
import subprocess
import sys
from pathlib import Path

INDEX = "harness/gate_index.ts"
MACHINERY = {INDEX, "harness/run_gates.ts"}
SKIPPED_PARTS = {"lib", "library", "fixtures", ".scratch"}
DIRECT = re.compile(r"^harness/(shakeout/)?[^/]+\.ts$")
SCRIPT_PATH = re.compile(r"harness/[\w/]+\.ts")
MAIN = re.compile(r"^(export )?(async )?function main\(", re.M)
ENTRY_PATH = re.compile(r'^\s+path: "([^"]+)",$', re.M)


def tracked_files():
    listing = subprocess.run(
        ["git", "ls-files", "harness"], capture_output=True, text=True, check=True
    )
    return listing.stdout.split("\n")[:-1]


def script_paths():
    scripts = json.loads(Path("package.json").read_text())["scripts"]
    return {path for command in scripts.values() for path in SCRIPT_PATH.findall(command)}


def qualifies(path, run_by_script):
    if not path.endswith(".ts") or path in MACHINERY or SKIPPED_PARTS & set(Path(path).parts):
        return False
    if path in run_by_script:
        return True
    return bool(DIRECT.match(path)) and bool(MAIN.search(Path(path).read_text(errors="replace")))


def main():
    files = tracked_files()
    entries = ENTRY_PATH.findall(Path(INDEX).read_text())
    indexed = set(entries)
    run_by_script = script_paths()
    unlisted = [path for path in files if qualifies(path, run_by_script) and path not in indexed]
    missing = [path for path in sorted(indexed) if path not in set(files)]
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
