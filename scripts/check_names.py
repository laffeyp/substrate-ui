# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a declared name holds an abbreviation and the baseline does not hold the file."""

import ast
import json
import re
import sys
from pathlib import Path

from baselines.entries import entries_without_files, merged
from source_files import absolute, source_files

HERE = Path(__file__).resolve().parent
BASELINE = HERE / "baselines" / "names.json"
NAME = "names"
ABBREVIATIONS = frozenset(json.loads((HERE / "abbreviations.json").read_text(encoding="utf-8")))
NAMES_SET_OUTSIDE = frozenset({"tmp_path", "tmp_path_factory"})
WORD_BREAK = re.compile(r"[_$]|(?<=[a-z0-9])(?=[A-Z])")
RETIRED_BREAK = re.compile(r"[_$]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])")
IDENTIFIER = r"([A-Za-z_$][\w$]*)"
TYPESCRIPT_DECLARATION = re.compile(
    rf"\b(?:(?:const|let|var)\s+(?!enum\b){IDENTIFIER}"
    rf"|function\s*\*?\s*{IDENTIFIER}"
    rf"|class\s+{IDENTIFIER}"
    rf"|interface\s+{IDENTIFIER}"
    rf"|type\s+{IDENTIFIER}\s*[=<]"
    rf"|enum\s+{IDENTIFIER})"
)


def abbreviated(name: str) -> bool:
    if name in NAMES_SET_OUTSIDE:
        return False
    return any(word.lower() in ABBREVIATIONS for word in WORD_BREAK.split(name) if word)


def retired_words(name: str, retired: frozenset[str]) -> list[str]:
    words = (word.lower() for word in RETIRED_BREAK.split(name) if word)
    return [word for word in words if word in retired]


def target_names(target: ast.expr) -> list[ast.Name]:
    if isinstance(target, ast.Name):
        return [target]
    if isinstance(target, ast.Tuple | ast.List):
        return [name for element in target.elts for name in target_names(element)]
    if isinstance(target, ast.Starred):
        return target_names(target.value)
    return []


def python_declarations(text: str) -> list[tuple[int, str]]:
    declared: list[tuple[int, str]] = []
    for node in ast.walk(ast.parse(text)):
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
            declared.append((node.lineno, node.name))
        elif isinstance(node, ast.arg):
            declared.append((node.lineno, node.arg))
        elif isinstance(node, ast.Assign):
            for target in node.targets:
                declared.extend((name.lineno, name.id) for name in target_names(target))
        elif isinstance(node, ast.AnnAssign | ast.AugAssign | ast.NamedExpr):
            declared.extend((name.lineno, name.id) for name in target_names(node.target))
        elif isinstance(node, ast.alias) and node.asname:
            declared.append((node.lineno, node.asname))
    return declared


def typescript_declarations(text: str) -> list[tuple[int, str]]:
    declared: list[tuple[int, str]] = []
    for number, line in enumerate(text.splitlines(), start=1):
        for match in TYPESCRIPT_DECLARATION.finditer(line):
            declared.append((number, next(group for group in match.groups() if group)))
    return declared


def declarations(path: Path) -> list[tuple[int, str]]:
    text = absolute(path).read_text(encoding="utf-8", errors="replace")
    if path.suffix == ".py":
        try:
            return python_declarations(text)
        except SyntaxError:
            return []
    return typescript_declarations(text)


def findings(path: Path) -> list[tuple[int, str]]:
    return sorted((line, name) for line, name in declarations(path) if abbreviated(name))


def retired_findings(path: Path, retired: frozenset[str]) -> list[tuple[int, str]]:
    declared = declarations(path)
    return sorted((line, name) for line, name in declared if retired_words(name, retired))


def report_retired(words: str, folders: list[str]) -> int:
    retired = frozenset(word.lower() for word in words.split(",") if word)
    prefix = "substrate-ui/"
    found = 0
    for path in source_files():
        relative = path.as_posix().removeprefix(prefix)
        if not path.as_posix().startswith(prefix):
            continue
        if not any(
            relative == folder or relative.startswith(f"{folder.rstrip('/')}/")
            for folder in folders
        ):
            continue
        for line, name in retired_findings(path, retired):
            print(f"{relative}:{line} {name}")
            found += 1
    print(f"check_names: {found} names hold a retired word", file=sys.stderr)
    return 0


def main(arguments: list[str]) -> int:
    if "--retired" in arguments:
        position = arguments.index("--retired")
        return report_retired(arguments[position + 1], arguments[position + 2 :])
    current = {path.as_posix(): findings(path) for path in source_files()}
    counts = {path: len(found) for path, found in current.items() if found}
    if "--update" in arguments:
        BASELINE.write_text(json.dumps(counts, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    shared = json.loads(BASELINE.read_text(encoding="utf-8")) if BASELINE.exists() else {}
    held = merged(NAME, shared)
    problems = entries_without_files(held)
    for path, count in sorted(counts.items()):
        if count > held.get(path, 0):
            problems.append(f"{path}: {count} abbreviated names, baseline {held.get(path, 0)}")
            problems.extend(f"  {path}:{line} {name}" for line, name in current[path])
    for problem in problems:
        print(problem)
    if not problems:
        print(f"check_names: {sum(held.values())} findings in {len(held)} files held")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
