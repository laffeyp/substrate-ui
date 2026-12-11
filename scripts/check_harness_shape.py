# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Report the test harness's shape: flow homes, helper copies, page-global readers."""

import re
import subprocess
import sys
from pathlib import Path
from typing import NamedTuple

LIBRARY = "harness/library/"


class Check(NamedTuple):
    name: str
    pattern: re.Pattern
    suffix: str | None = None
    excluded: tuple = ()
    on_name: bool = False


CHECKS = [
    Check("flows_outside_flows", re.compile(r"export const flow"), None, ("harness/flows/",)),
    Check(
        "repository_helper_copies",
        re.compile(r'"init", "-q"'),
        ".ts",
        ("harness/library/scratch_repository.ts",),
    ),
    Check("until_copies", re.compile(r"async function until")),
    Check("record_reader_copies", re.compile(r'startsWith\("events-"\)')),
    Check(
        "invariant_reader_copies",
        re.compile(r"function (breaksOf|judgeBreaks)"),
        None,
        (LIBRARY,),
    ),
    Check("packaged_check_copies", re.compile(r"APP_BOOTED packaged")),
    Check(
        "statistics_copies",
        re.compile(r"^\s*(const|async function) (median|p90|nearest|slope)\b", re.M),
        None,
        ("harness/library/statistics.ts",),
    ),
    Check(
        "page_global_readers",
        re.compile(
            r"__vmTape|__substrateEditor|__substrateFind|__substrateStream"
            r"|__routeDeadlines|__windowLinkObserver"
        ),
        None,
        ("harness/library/window_reading.ts",),
    ),
    Check("substrate_boundary_files", re.compile(r"substrate_boundary")),
    Check(
        "main_record_reader_copies",
        re.compile(
            r"function mainRecords"
            r'|readFileSync\(join\(traces, boot, "(main|server)\.jsonl"'
        ),
        None,
        ("harness/library/trace_reading.ts",),
    ),
    Check(
        "language_driving_copies",
        re.compile(r"^const BAR = |async function (type|turn)\(win", re.M),
        None,
        ("harness/library/language_driving.ts",),
    ),
    Check(
        "solid_png_copies",
        re.compile(r"function solidPng"),
        None,
        ("harness/pixel/png.ts",),
    ),
    Check(
        "planted_host_copies",
        re.compile(r"function (plantedApp|plantedHost)"),
        None,
        ("harness/library/planted_host.ts",),
    ),
    Check(
        "retired_words_in_file_names",
        re.compile(r"lens|fold|characterization"),
        on_name=True,
    ),
    Check(
        "session_shapes_callers",
        re.compile(r"shakeout/fixtures/write_session_shapes"),
        None,
        ("harness/shakeout/fixtures/write_session_shapes.py",),
    ),
]


def tracked_files():
    listing = subprocess.run(
        ["git", "ls-files", "harness"], capture_output=True, text=True, check=True
    )
    return listing.stdout.split("\n")[:-1]


def in_scope(path, check):
    if check.suffix and not path.endswith(check.suffix):
        return False
    return not any(path.startswith(e) for e in check.excluded)


def count_of(check, part):
    count = 0
    for path in tracked_files():
        if part is not None and path not in part:
            continue
        if not in_scope(path, check):
            continue
        if check.on_name:
            matched = check.pattern.search(Path(path).name)
        else:
            matched = check.pattern.search(Path(path).read_text(errors="replace"))
        if matched:
            count += 1
    return count


def main(argv):
    part = None
    if len(argv) == 3 and argv[1] == "--part":
        part = {line.removeprefix("substrate-ui/") for line in Path(argv[2]).read_text().split()}
    elif len(argv) != 1:
        print("usage: check_harness_shape.py [--part <reading list>]")
        return 2
    for check in CHECKS:
        print(f"{check.name} {count_of(check, part)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
