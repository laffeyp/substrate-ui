# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a repository's E501 exemption list grows.

The lists are the `per-file-ignores` entries that name E501 in substrate-ui's `ruff.toml` and in
substrate's `pyproject.toml`. The check fails on a listed file the baseline does not hold, on a
listed file with more lines over 100 columns than its baseline count, on a baseline entry for a
file no longer listed, and on a baseline whose
counts, with the card entries applied, sum to more than the committed baseline file's: a file split
into several takes its count with it, so the new files' counts sum to no more than the old one's.
It also fails, by path and line number, on every line over 100 columns that the staged diff against
`HEAD` (or, with `--base <commit>`, the commits `<commit>...HEAD`) adds to a Python file of either
repository, exempted or not, outside the generated and frozen paths `source_files.skipped` names.
Columns are display widths, as ruff counts them: a tab runs to the next multiple of the
repository's `indent-width`. `--added-only` runs that check alone, `--repository` limits it to one
repository, and `--substrate <path>` reads that substrate checkout, not the one beside this one.
"""

import argparse
import ast
import json
import os
import re
import subprocess
import sys
import tomllib
import unicodedata
from pathlib import Path

from baselines.entries import merged
from source_files import REPOSITORIES, absolute, skipped

BASELINE = Path(__file__).resolve().parent / "baselines" / "e501.json"
NAME = "e501"
COLUMNS = 100
RULE = "E501"
CONFIGS = {
    "substrate-ui": ("ruff.toml", ()),
    "substrate": ("pyproject.toml", ("tool", "ruff")),
}
INDENT_WIDTH = 4
GLOB_CHARACTERS = "*?["
HUNK_HEADER = re.compile(r"^@@ -\S+ \+(\d+)")
ZERO_WIDTH = frozenset({"Cc", "Cf", "Mn", "Me"})
DOUBLE_WIDTH = frozenset({"W", "F"})
LOCATION_VARIABLES = ("GIT_DIR", "GIT_INDEX_FILE", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_PREFIX")
GIT_DIFF = (
    "git -c core.quotepath=true diff --unified=0 --no-color --no-ext-diff"
    " --src-prefix=a/ --dst-prefix=b/ --diff-filter=ACMR"
).split()


def ruff_settings(name: str) -> dict:
    """A repository's ruff configuration table."""
    filename, keys = CONFIGS[name]
    table = tomllib.loads((REPOSITORIES[name] / filename).read_text(encoding="utf-8"))
    for key in keys:
        table = table[key]
    return table


def per_file_ignores(name: str) -> dict[str, list[str]]:
    """The `per-file-ignores` table of a repository's ruff configuration."""
    return ruff_settings(name)["lint"]["per-file-ignores"]


def indent_width(name: str) -> int:
    """The columns a tab advances in a repository, ruff's `indent-width` (4 unless set)."""
    return ruff_settings(name).get("indent-width", INDENT_WIDTH)


def display_width(text: str, tab_width: int = INDENT_WIDTH) -> int:
    """Columns as ruff counts them: a tab to the next multiple of `tab_width`, wide characters
    as two, control, format and combining characters as none."""
    width = 0
    for character in text:
        if character == "\t":
            width += tab_width - width % tab_width
        elif unicodedata.category(character) in ZERO_WIDTH:
            continue
        else:
            width += 2 if unicodedata.east_asian_width(character) in DOUBLE_WIDTH else 1
    return width


def exempted_files(name: str) -> list[str]:
    """The paths, prefixed by the repository name, whose `per-file-ignores` entry names E501."""
    root = REPOSITORIES[name]
    found = set()
    for pattern, rules in per_file_ignores(name).items():
        if RULE not in rules:
            continue
        if not any(character in pattern for character in GLOB_CHARACTERS):
            found.add(f"{name}/{pattern}")
            continue
        matches = [path for path in root.glob(pattern) if path.is_file()]
        names = [f"{name}/{path.relative_to(root).as_posix()}" for path in matches]
        found.update(names or [f"{name}/{pattern}"])
    return sorted(found)


def long_lines(path: str) -> int:
    """The lines of a file over 100 display columns; 0 for a file that is not on disk."""
    file = absolute(Path(path))
    if not file.is_file():
        return 0
    text = file.read_text(encoding="utf-8", errors="replace")
    tab_width = indent_width(Path(path).parts[0])
    return sum(display_width(line, tab_width) > COLUMNS for line in text.splitlines())


def current_counts() -> dict[str, int]:
    return {path: long_lines(path) for name in CONFIGS for path in exempted_files(name)}


def git_path(text: str) -> str:
    """A path as a diff header writes it: double-quoted, with C escapes, when it holds a special
    character (core.quotepath is forced on, so every non-ASCII byte is an octal escape)."""
    if text.startswith('"') and text.endswith('"'):
        return ast.literal_eval("b" + text).decode("utf-8", errors="replace")
    return text


def git_environment(root: Path) -> dict[str, str]:
    """The environment for git in `root`. A commit hook's GIT_DIR and GIT_INDEX_FILE name the
    repository being committed: they stay when `root` is that repository, go when it is another."""
    if "GIT_DIR" not in os.environ and "GIT_INDEX_FILE" not in os.environ:
        return dict(os.environ)
    bare = {key: value for key, value in os.environ.items() if key not in LOCATION_VARIABLES}
    committing = os.environ.get("GIT_DIR") or str(Path(os.environ["GIT_INDEX_FILE"]).parent)
    own = subprocess.run(
        ["git", "rev-parse", "--absolute-git-dir"],
        cwd=root,
        env=bare,
        capture_output=True,
        encoding="utf-8",
        check=True,
    ).stdout.strip()
    return dict(os.environ) if Path(own).resolve() == Path(committing).resolve() else bare


def diff_command(base: str | None) -> list[str]:
    revisions = [f"{base}...HEAD"] if base else ["--cached", "HEAD"]
    return [*GIT_DIFF, *revisions, "--", "*.py"]


def added_lines(name: str, base: str | None = None) -> list[tuple[str, int, str]]:
    diff = subprocess.run(
        diff_command(base),
        cwd=REPOSITORIES[name],
        env=git_environment(REPOSITORIES[name]),
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        check=True,
    ).stdout
    found = []
    path = ""
    number = 0
    in_header = False
    for line in diff.split("\n"):
        if line.startswith("diff --git "):
            in_header = True
        elif in_header and line.startswith("+++ "):
            path = git_path(line.removeprefix("+++ ").rstrip("\t")).removeprefix("b/")
        elif hunk := HUNK_HEADER.match(line):
            in_header = False
            number = int(hunk.group(1))
        elif not in_header and line.startswith("+"):
            if not skipped(path):
                found.append((f"{name}/{path}", number, line[1:].rstrip("\r")))
            number += 1
    return found


def added_long_lines(names: list[str], base: str | None = None) -> list[str]:
    problems = []
    for name in names:
        try:
            added = added_lines(name, base)
        except subprocess.CalledProcessError as failure:
            problems.append(f"{name}: {' '.join(failure.cmd)} exited {failure.returncode}")
            problems.extend(f"{name}: {line}" for line in failure.stderr.splitlines())
            continue
        tab_width = indent_width(name)
        for path, number, text in added:
            if (width := display_width(text, tab_width)) > COLUMNS:
                problems.append(f"{path}:{number}: added line is {width} columns, over {COLUMNS}")
    return problems


def problems_for(
    current: dict[str, int], held: dict[str, int], shared: dict[str, int]
) -> list[str]:
    problems = []
    for path, count in sorted(current.items()):
        if path not in held:
            problems.append(f"{path}: exempted from {RULE} and not in the baseline")
        elif count > held[path]:
            problems.append(f"{path}: {count} lines over {COLUMNS} columns, baseline {held[path]}")
    for path in sorted(set(held) - set(current)):
        problems.append(f"{path}: in the baseline but no longer exempted; drop its entry")
    if sum(held.values()) > sum(shared.values()):
        problems.append(
            f"baseline entries raise the total from {sum(shared.values())} to {sum(held.values())}"
        )
    return problems


def parse_arguments(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--base", metavar="COMMIT", help="check the lines COMMIT...HEAD adds")
    parser.add_argument("--substrate", type=Path, metavar="PATH", help="the substrate checkout")
    parser.add_argument("--added-only", action="store_true", help="check added lines only")
    parser.add_argument(
        "--repository", action="append", choices=sorted(CONFIGS), help="check this repository only"
    )
    arguments = parser.parse_args(argv)
    if arguments.substrate and not arguments.substrate.is_dir():
        parser.error(f"--substrate: {arguments.substrate} is not a directory")
    return arguments


def main(argv: list[str] | None = None) -> int:
    arguments = parse_arguments(argv)
    if arguments.substrate:
        REPOSITORIES["substrate"] = arguments.substrate.resolve()
    names = arguments.repository or sorted(CONFIGS)
    problems = added_long_lines(names, arguments.base)
    summary = f"check_e501_list: no added line over {COLUMNS} columns in {', '.join(names)}"
    if not arguments.added_only:
        shared = json.loads(BASELINE.read_text(encoding="utf-8")) if BASELINE.exists() else {}
        held = merged(NAME, shared)
        problems = problems_for(current_counts(), held, shared) + problems
        summary = f"check_e501_list: {len(held)} exempted files held in the baseline"
    for problem in problems:
        print(problem)
    if not problems:
        print(summary)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
