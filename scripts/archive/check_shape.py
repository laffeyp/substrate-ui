# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Report the shape of each layer plan's target, one table of counts per layer."""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "checks"))

from check_names import findings

LIBRARY = "harness/library/"
HARNESS = ("harness",)
WINDOW_EDITOR = (
    "src/renderer/main.tsx",
    "src/renderer/window",
    "src/renderer/editor",
    "src/renderer/views",
    "src/renderer/surface",
)
LINES_AT_LIMIT = 500
COLUMNS = 100


class Check(NamedTuple):
    name: str
    pattern: re.Pattern[str]
    suffix: str | None = None
    excluded: tuple[str, ...] = ()
    within: tuple[str, ...] = ()
    roots: tuple[str, ...] = HARNESS
    on_name: bool = False
    allowed_lines: tuple[tuple[str, re.Pattern[str]], ...] = ()


HARNESS_CHECKS = [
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
    Check("shakeout_lib_files", re.compile(""), None, (), ("harness/shakeout/lib/",)),
    Check(
        "shakeout_lib_importers",
        re.compile(r'shakeout[/]lib[/]|from "\./lib/'),
        None,
        ("scripts/archive/check_shape.py", "scripts/checks/baselines/entries/"),
        (),
        ("harness", "scripts", "package.json"),
    ),
    Check(
        "breaks_reader_copies",
        re.compile(r"function (breaksOf|brokenRules|invariantBreaks)"),
        None,
        ("harness/library/trace_reading.ts",),
    ),
    Check(
        "focus_pane_copies",
        re.compile(r"(async function|const) focusPane\b"),
        None,
        ("harness/library/pane_driving.ts",),
    ),
    Check(
        "record_sizing_copies",
        re.compile(r"function prose\("),
        None,
        ("harness/library/language_record_sizing.ts",),
    ),
    Check(
        "raw_fetch_in_flows_and_library",
        re.compile(r"\bfetch\("),
        None,
        ("harness/library/daemon_client.ts", "harness/flows/node_substrate_client.ts"),
        (
            "harness/flows/",
            "harness/library/",
            "harness/shakeout/lib/",
            "harness/shakeout/language_load.ts",
            "harness/gates/hosts/language_load.ts",
        ),
    ),
    Check(
        "flow_parts_imported_by_gates",
        re.compile(r"flows/(test_server|node_substrate_client|driver_choice|flow_report)"),
        None,
        (),
        ("harness/gates/", "harness/measurements/"),
    ),
    Check("window_load_importers", re.compile(r"lib/window_load")),
    Check("plant_hang_definitions", re.compile(r"function plantHang")),
    Check(
        "main_process_step_copies",
        re.compile(r"getMenuItemById|setContentSize|showOpenDialog =|showMessageBox ="),
        None,
        ("harness/library/main_process_driving.ts",),
    ),
    Check(
        "added_page_global_readers",
        re.compile(
            r"__substrateSettings|__substrateInputBar|__substrateStudio|__substrateCodeParses"
        ),
        None,
        ("harness/library/window_reading.ts",),
    ),
    Check("smoke_setting_name_files", re.compile(r"SMOKE_APP|SMOKE_TARGET")),
]

WINDOW_EDITOR_CHECKS = [
    Check(
        "save_outside_document",
        re.compile(r'method: "PUT"'),
        None,
        ("src/renderer/editor/document.ts",),
        (),
        WINDOW_EDITOR,
    ),
    Check(
        "snapshot_copies",
        re.compile(r"mirrorSnapshot|controllerSnapshots|snapshots\["),
        None,
        (),
        (),
        WINDOW_EDITOR,
    ),
    Check(
        "module_maps_outside_registry",
        re.compile(r"^export const [A-Z_]+ = new (Map|Set)", re.M),
        None,
        ("src/renderer/editor/document_registry.ts",),
        ("src/renderer/editor/",),
        WINDOW_EDITOR,
    ),
    Check(
        "globalthis_outside_allowed_list",
        re.compile(r"globalThis"),
        roots=WINDOW_EDITOR,
    ),
    Check(
        "pane_hard_coded",
        re.compile(r"\.get\(1\)|spawn\(1\)"),
        None,
        (),
        ("src/renderer/main.tsx", "src/renderer/window/", "src/renderer/editor/"),
        WINDOW_EDITOR,
        allowed_lines=(("src/renderer/main.tsx", re.compile(r"spawn\(1\)")),),
    ),
    Check(
        "old_folder_files",
        re.compile(""),
        None,
        (),
        (),
        ("src/renderer/app", "src/renderer/reveal"),
        True,
    ),
]

NAMES_WITHIN = (
    "harness/library/",
    "harness/flows/",
    "harness/pixel/editor_anchor_reading.ts",
    "harness/shakeout/lib/",
)


def tracked_files(roots: tuple[str, ...] = HARNESS) -> list[str]:
    listing = subprocess.run(
        ["git", "ls-files", *roots], capture_output=True, text=True, check=True
    )
    return listing.stdout.split("\n")[:-1]


def in_scope(path: str, check: Check) -> bool:
    if check.suffix and not path.endswith(check.suffix):
        return False
    if check.within and not any(path.startswith(w) for w in check.within):
        return False
    return not any(path.startswith(e) for e in check.excluded)


def text_without_allowed_lines(path: str, check: Check) -> str:
    lines = Path(path).read_text(errors="replace").split("\n")
    for allowed_path, allowed in check.allowed_lines:
        if path == allowed_path:
            lines = [line for line in lines if not allowed.search(line)]
    return "\n".join(lines)


def count_of(check: Check, part: set[str] | None) -> int:
    count = 0
    for path in tracked_files(check.roots):
        if part is not None and path not in part:
            continue
        if not in_scope(path, check):
            continue
        if check.on_name:
            matched = check.pattern.search(Path(path).name)
        else:
            matched = check.pattern.search(text_without_allowed_lines(path, check))
        if matched:
            count += 1
    return count


def lines_at_columns(path: str) -> int:
    text = Path(path).read_text(errors="replace")
    return sum(max(1, -(-len(line) // COLUMNS)) for line in text.splitlines())


def files_at_the_size_limit(part: set[str] | None) -> int:
    count = 0
    for path in tracked_files():
        if part is not None and path not in part:
            continue
        if path.startswith("harness/fixtures/"):
            continue
        if lines_at_columns(path) >= LINES_AT_LIMIT:
            count += 1
    return count


def files_with_abbreviated_names(part: set[str] | None) -> int:
    count = 0
    for path in tracked_files():
        if part is not None and path not in part:
            continue
        if not path.endswith((".py", ".ts", ".tsx")):
            continue
        if not any(path.startswith(w) for w in NAMES_WITHIN):
            continue
        if findings(Path("substrate-ui") / path):
            count += 1
    return count


def harness_extras(part: set[str] | None) -> list[tuple[str, int]]:
    return [
        (f"harness_files_at_{LINES_AT_LIMIT}_lines", files_at_the_size_limit(part)),
        ("abbreviated_names_files", files_with_abbreviated_names(part)),
    ]


LAYERS = {
    "harness": (HARNESS_CHECKS, harness_extras),
    "window-editor": (WINDOW_EDITOR_CHECKS, lambda part: []),
}


class Options(NamedTuple):
    layers: list[str]
    part: set[str] | None


def options_of(arguments: list[str]) -> Options | None:
    layers, part = list(LAYERS), None
    while arguments:
        option, values = arguments[0], arguments[1:2]
        if option == "--layer" and values and values[0] in LAYERS:
            layers = values
        elif option == "--part" and values:
            listed = Path(values[0]).read_text().split()
            part = {line.removeprefix("substrate-ui/") for line in listed}
        else:
            return None
        arguments = arguments[2:]
    return Options(layers, part)


def main(arguments: list[str]) -> int:
    options = options_of(arguments)
    if options is None:
        print(f"usage: check_shape.py [--layer {'|'.join(LAYERS)}] [--part <reading list>]")
        return 2
    for name in options.layers:
        checks, extras = LAYERS[name]
        for check in checks:
            print(f"{check.name} {count_of(check, options.part)}")
        for label, count in extras(options.part):
            print(f"{label} {count}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
