# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Report the test harness's shape: flow homes, helper copies, page-global readers."""

import re
import subprocess
import sys
from pathlib import Path

LIBRARY = "harness/library/"

CHECKS = [
    ("flows_outside_flows", re.compile(r"export const flow"), None, ("harness/flows/",)),
    (
        "repository_helper_copies",
        re.compile(r'"init", "-q"'),
        ".ts",
        ("harness/library/scratch_repository.ts",),
    ),
    ("until_copies", re.compile(r"async function until"), None, ()),
    ("record_reader_copies", re.compile(r'startsWith\("events-"\)'), None, ()),
    (
        "invariant_reader_copies",
        re.compile(r"function (breaksOf|judgeBreaks)"),
        None,
        (LIBRARY,),
    ),
    ("packaged_check_copies", re.compile(r"APP_BOOTED packaged"), None, ()),
    (
        "statistics_copies",
        re.compile(r"^\s*(const|async function) (median|p90|nearest|slope)\b", re.M),
        None,
        ("harness/library/statistics.ts",),
    ),
    (
        "page_global_readers",
        re.compile(
            r"__vmTape|__substrateEditor|__substrateFind|__substrateStream"
            r"|__routeDeadlines|__windowLinkObserver"
        ),
        None,
        ("harness/library/window_reading.ts",),
    ),
]


def tracked_files():
    listing = subprocess.run(
        ["git", "ls-files", "harness"], capture_output=True, text=True, check=True
    )
    return listing.stdout.split("\n")[:-1]


def main(argv):
    files = tracked_files()
    if len(argv) == 3 and argv[1] == "--part":
        part = {line.removeprefix("substrate-ui/") for line in Path(argv[2]).read_text().split()}
        files = [f for f in files if f in part]
    elif len(argv) != 1:
        print("usage: check_harness_shape.py [--part <reading list>]")
        return 2
    for name, pattern, suffix, excluded in CHECKS:
        count = 0
        for path in files:
            if suffix and not path.endswith(suffix):
                continue
            if any(path.startswith(e) for e in excluded):
                continue
            if pattern.search(Path(path).read_text(errors="replace")):
                count += 1
        print(f"{name} {count}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
