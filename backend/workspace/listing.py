# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a workspace folder holds: one folder's entries, every file the ignore rules leave, and the
names a query finds."""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import TypedDict

from msgspec import Struct

from backend.workspace.exceptions import SearchQueryError
from topologies.session.workspace_access.folder import workspace_target

WRITE_TEMP_PREFIX = ".substrate-write-"

WORKSPACE_SKIP_NAMES = frozenset({".git", ".svn", ".hg", ".jj", ".DS_Store", "Thumbs.db"})
WORKSPACE_SKIP_DIRS = frozenset({"node_modules", "bower_components"})
WORKSPACE_IGNORE_FILES = (".gitignore", ".ignore")
WORKSPACE_WALK_MAX_FILES = 50_000
WORKSPACE_FIND_MAX_FILES = 512

FolderEntry = TypedDict("FolderEntry", {"name": str, "kind": str, "size": int, "modified": float})
FolderListing = TypedDict("FolderListing", {"dir": str, "entries": list[FolderEntry]})
NamesFound = TypedDict(
    "NamesFound",
    {"files": list[str], "folders": list[str], "truncated": bool, "unreadable": int},
)


def _folder_entry(child: Path) -> FolderEntry:
    facts = child.lstat()
    kind = "link" if child.is_symlink() else "dir" if child.is_dir() else "file"
    return {"name": child.name, "kind": kind, "size": facts.st_size, "modified": facts.st_mtime}


def _folders_first(entry: FolderEntry) -> tuple[bool, str, str]:
    return entry["kind"] != "dir", entry["name"].lower(), entry["name"]


def workspace_list(root: Path, rel: str) -> FolderListing:
    target = workspace_target(root, rel or ".")
    if not target.is_dir():
        raise NotADirectoryError(f"{rel!r} is not a directory")
    entries = [
        _folder_entry(child)
        for child in target.iterdir()
        if not child.name.startswith(WRITE_TEMP_PREFIX)
    ]
    entries.sort(key=_folders_first)
    base = root.resolve(strict=True)
    return {"dir": str(target.relative_to(base)) if target != base else "", "entries": entries}


_GLOB_PART = re.compile(
    r"\*\*/|\*\*|\*|\?|\[(?P<negation>[!^]?)(?P<members>[^\]]*)\]|\\(?P<escaped>.)|.", re.DOTALL
)
_WILDCARDS = {"**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]"}


def _part_regex(part: re.Match[str]) -> str:
    whole, negation, members, escaped = part.group(0, "negation", "members", "escaped")
    if whole in _WILDCARDS:
        return _WILDCARDS[whole]
    if members is None:
        return re.escape(escaped or whole)
    return "[" + ("^" if negation else "") + members.replace("\\", "\\\\") + "]"


class _Glob:
    def __init__(self, line: str, base: str) -> None:
        self.negate = line.startswith("!")
        pattern = line.removeprefix("!")
        if pattern.startswith(("\\!", "\\#")):
            pattern = pattern[1:]
        self._folders_only = pattern.endswith("/")
        pattern = pattern.rstrip("/")
        self._anchored = "/" in pattern
        self._base = base
        self._regex = re.compile(_GLOB_PART.sub(_part_regex, pattern.lstrip("/")), re.DOTALL)

    def matches(self, path: str, *, is_folder: bool) -> bool:
        if self._folders_only and not is_folder:
            return False
        if self._base:
            if not path.startswith(self._base + "/"):
                return False
            path = path[len(self._base) + 1 :]
        return bool(self._regex.fullmatch(path if self._anchored else path.rsplit("/", 1)[-1]))


def _ignore_lines(folder: Path) -> list[str]:
    lines: list[str] = []
    for name in WORKSPACE_IGNORE_FILES:
        try:
            lines += (folder / name).read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            continue
    return [line if line.endswith("\\ ") else line.rstrip() for line in lines]


def _ignore_rules(folder: Path, base: str) -> list[_Glob]:
    rules: list[_Glob] = []
    for line in _ignore_lines(folder):
        if not line or line.startswith("#"):
            continue
        try:
            rules.append(_Glob(line, base))
        except re.error:
            continue
    return rules


def _ignored(rules: list[_Glob], path: str, *, is_folder: bool) -> bool:
    last = next((rule for rule in reversed(rules) if rule.matches(path, is_folder=is_folder)), None)
    return last is not None and not last.negate


def _globs(listed: str) -> list[_Glob]:
    globs: list[_Glob] = []
    for part in listed.split(","):
        pattern = part.strip()
        if pattern.startswith("./"):
            pattern = "/" + pattern[2:]
        if not pattern:
            continue
        try:
            globs.append(_Glob(pattern, ""))
        except re.error as exc:
            raise SearchQueryError(f"glob {pattern!r}: {exc}") from exc
    return globs


def folders_above(path: str) -> list[str]:
    parts = path.split("/")
    return ["/".join(parts[:count]) for count in range(1, len(parts))]


class _Walk:
    def __init__(self, include: str, exclude: str) -> None:
        self._include, self._exclude = _globs(include), _globs(exclude)
        self.files: list[str] = []
        self.unreadable: list[str] = []
        self.truncated = False

    def visit(self, folder: Path, place: str, rules: list[_Glob]) -> None:
        rules = rules + _ignore_rules(folder, place)
        try:
            entries = sorted(os.scandir(folder), key=lambda entry: entry.name)
        except OSError:
            self.unreadable.append(place)
            return
        for entry in entries:
            if self.truncated:
                return
            path = f"{place}/{entry.name}" if place else entry.name
            if self._passes_over(entry, path, rules):
                continue
            if entry.is_dir(follow_symlinks=False):
                self.visit(Path(entry.path), path, rules)
            elif entry.is_file(follow_symlinks=False) and self._includes(path):
                self._add(path)

    def _passes_over(self, entry: os.DirEntry[str], path: str, rules: list[_Glob]) -> bool:
        if entry.name in WORKSPACE_SKIP_NAMES or entry.name.startswith(WRITE_TEMP_PREFIX):
            return True
        if entry.is_symlink():
            return True
        is_folder = entry.is_dir(follow_symlinks=False)
        if is_folder and entry.name in WORKSPACE_SKIP_DIRS:
            return True
        return _ignored(rules, path, is_folder=is_folder) or any(
            glob.matches(path, is_folder=is_folder) for glob in self._exclude
        )

    def _includes(self, path: str) -> bool:
        if not self._include:
            return True
        return any(
            glob.matches(path, is_folder=False)
            or any(glob.matches(folder, is_folder=True) for folder in folders_above(path))
            for glob in self._include
        )

    def _add(self, path: str) -> None:
        if len(self.files) == WORKSPACE_WALK_MAX_FILES:
            self.truncated = True
        else:
            self.files.append(path)


class WalkedFiles(Struct, frozen=True):
    files: list[str]
    truncated: bool
    unreadable: int


def _walk(root: Path, include: str, exclude: str) -> _Walk:
    walk = _Walk(include, exclude)
    walk.visit(root.resolve(strict=True), "", [])
    return walk


def walk_workspace(root: Path, include: str = "", exclude: str = "") -> WalkedFiles:
    walk = _walk(root, include, exclude)
    return WalkedFiles(sorted(walk.files), walk.truncated, len(walk.unreadable))


def workspace_files(
    root: Path, include: str = "", exclude: str = "", unreadable: list[str] | None = None
) -> tuple[list[str], bool]:
    walk = _walk(root, include, exclude)
    if unreadable is not None:
        unreadable += walk.unreadable
    return sorted(walk.files), walk.truncated


def _name_regex(query: str, *, fuzzy: bool) -> re.Pattern[str]:
    letters = [re.escape(letter) for letter in query.lower()]
    return re.compile((".*" if fuzzy else "").join(letters))


def workspace_find_names(root: Path, query: str, *, fuzzy: bool) -> NamesFound:
    if not query:
        return {"files": [], "folders": [], "truncated": False, "unreadable": 0}
    wanted = _name_regex(query, fuzzy=fuzzy)

    def is_found(path: str) -> bool:
        return wanted.search(path.rsplit("/", 1)[-1].lower()) is not None

    walked = walk_workspace(root)
    files = [path for path in walked.files if is_found(path)]
    folders = {folder for path in walked.files for folder in folders_above(path)}
    return {
        "files": files[:WORKSPACE_FIND_MAX_FILES],
        "folders": sorted(folder for folder in folders if is_found(folder)),
        "truncated": walked.truncated or len(files) > WORKSPACE_FIND_MAX_FILES,
        "unreadable": walked.unreadable,
    }
