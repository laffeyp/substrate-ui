# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A workspace folder's listing, the walk of its files with their ignore rules, and the find by
name."""

from __future__ import annotations

import os
import re
from pathlib import Path

from daemon.workspace.target import WRITE_TEMP_PREFIX, workspace_target


def workspace_list(root: Path, rel: str) -> dict[str, object]:
    """A directory's entries, directories first, each by name: kind (`dir`, `file`, `link`), size,
    modified time. A symlink is listed as `link` and not followed; a write's temp file is not
    listed."""
    target = workspace_target(root, rel or ".")
    if not target.is_dir():
        raise NotADirectoryError(f"{rel!r} is not a directory")
    entries: list[dict[str, object]] = []
    for child in target.iterdir():
        if child.name.startswith(WRITE_TEMP_PREFIX):
            continue
        st = child.lstat()
        kind = "link" if child.is_symlink() else "dir" if child.is_dir() else "file"
        entries.append(
            {"name": child.name, "kind": kind, "size": st.st_size, "modified": st.st_mtime}
        )
    entries.sort(key=lambda e: (e["kind"] != "dir", str(e["name"]).lower(), str(e["name"])))
    base = root.resolve(strict=True)
    return {"dir": str(target.relative_to(base)) if target != base else "", "entries": entries}


# The workspace search: the server's own walk and match, as VS Code's ripgrep does it, with no git.
# The walk skips VS Code's files.exclude names and its search.exclude folders, applies each
# folder's .gitignore and .ignore whether or not the workspace is a git repository (ripgrep
# --no-require-git), searches hidden files, follows no symlink, and skips a file with a NUL byte
# (binary, as ripgrep decides) or that is not UTF-8. Lines split on \n, as the editor counts them;
# a match never spans lines.
WORKSPACE_SKIP_NAMES = frozenset({".git", ".svn", ".hg", ".jj", ".DS_Store", "Thumbs.db"})
WORKSPACE_SKIP_DIRS = frozenset({"node_modules", "bower_components"})
WORKSPACE_IGNORE_FILES = (".gitignore", ".ignore")
WORKSPACE_WALK_MAX_FILES = 50_000


class SearchQueryError(ValueError):
    """The query does not compile, or a glob is malformed."""


def _glob_regex(pat: str) -> str:
    """A gitignore(5) glob as a regex over a /-separated path: `*` and `?` stop at `/`, `**/` is any
    run of folders, a trailing `**` everything below, `[...]` a class (`[!...]` negated), `\\x` the
    literal x."""
    out: list[str] = []
    i = 0
    while i < len(pat):
        c = pat[i]
        if c == "*" and pat[i : i + 2] == "**":
            if pat[i + 2 : i + 3] == "/":
                out.append("(?:.*/)?")
                i += 3
            else:
                out.append(".*")
                i += 2
            continue
        if c == "*":
            out.append("[^/]*")
        elif c == "?":
            out.append("[^/]")
        elif c == "[":
            end = pat.find("]", i + 2 if pat[i + 1 : i + 2] in ("!", "^") else i + 1)
            if end < 0:
                out.append(re.escape(c))
            else:
                body = pat[i + 1 : end]
                neg = body[:1] in ("!", "^")
                body = body[1:] if neg else body
                out.append("[" + ("^" if neg else "") + body.replace("\\", "\\\\") + "]")
                i = end + 1
                continue
        elif c == "\\" and i + 1 < len(pat):
            out.append(re.escape(pat[i + 1]))
            i += 2
            continue
        else:
            out.append(re.escape(c))
        i += 1
    return "".join(out)


class _Glob:
    """One gitignore-style pattern, read from a file in folder `base` (or given as a search glob,
    base ""). A pattern with a `/` before its end is anchored to `base`; one without matches a name
    at any depth."""

    def __init__(self, line: str, base: str) -> None:
        self.negate = line.startswith("!")
        pat = line[1:] if self.negate else line
        if pat.startswith("\\!") or pat.startswith("\\#"):
            pat = pat[1:]
        self.dir_only = pat.endswith("/")
        pat = pat.rstrip("/")
        self.anchored = "/" in pat
        pat = pat.lstrip("/")
        self.base = base
        self.rx = re.compile(_glob_regex(pat), re.DOTALL)

    def matches(self, rel: str, is_dir: bool) -> bool:
        if self.dir_only and not is_dir:
            return False
        if self.base:
            if not rel.startswith(self.base + "/"):
                return False
            rel = rel[len(self.base) + 1 :]
        return bool(self.rx.fullmatch(rel if self.anchored else rel.rsplit("/", 1)[-1]))


def _ignore_rules(folder: Path, base: str) -> list[_Glob]:
    rules: list[_Glob] = []
    for name in WORKSPACE_IGNORE_FILES:
        try:
            text = (folder / name).read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for raw in text.splitlines():
            line = raw.rstrip() if not raw.endswith("\\ ") else raw
            if not line or line.startswith("#"):
                continue
            try:
                rules.append(_Glob(line, base))
            except re.error:
                continue  # a line git would not read either
    return rules


def _ignored(rules: list[_Glob], rel: str, is_dir: bool) -> bool:
    """gitignore's rule: the last pattern that matches decides; `!` re-includes."""
    out = False
    for r in rules:
        if r.matches(rel, is_dir):
            out = not r.negate
    return out


def _globs(spec: str) -> list[_Glob]:
    """VS Code's "files to include / exclude": comma-separated globs, read as ripgrep's -g reads
    them, the way .gitignore patterns are read; a leading `./` anchors to the workspace."""
    out: list[_Glob] = []
    for part in spec.split(","):
        p = part.strip()
        if p.startswith("./"):
            p = "/" + p[2:]
        if p:
            try:
                out.append(_Glob(p, ""))
            except re.error as exc:
                raise SearchQueryError(f"glob {p!r}: {exc}") from None
    return out


def workspace_files(
    root: Path, include: str = "", exclude: str = "", unreadable: list[str] | None = None
) -> tuple[list[str], bool]:
    """The workspace's searchable files, relative and /-separated, in path order, and whether the
    walk stopped at WORKSPACE_WALK_MAX_FILES. An include glob keeps a file when it or one of its
    folders matches. A folder the walk cannot read is added to `unreadable` (its relative path) and
    skipped."""
    base = root.resolve(strict=True)
    inc, exc = _globs(include), _globs(exclude)
    found: list[str] = []
    cut = False

    def included(rel: str) -> bool:
        if not inc:
            return True
        parts = rel.split("/")
        return any(
            g.matches("/".join(parts[:n]), n < len(parts))
            for g in inc
            for n in range(1, len(parts) + 1)
        )

    def walk(folder: Path, rel_dir: str, rules: list[_Glob]) -> None:
        nonlocal cut
        rules = rules + _ignore_rules(folder, rel_dir)
        try:
            entries = sorted(os.scandir(folder), key=lambda e: e.name)
        except OSError:
            if unreadable is not None:
                unreadable.append(rel_dir)
            return
        for entry in entries:
            if cut:
                return
            if (
                entry.name in WORKSPACE_SKIP_NAMES
                or entry.name.startswith(WRITE_TEMP_PREFIX)
                or entry.is_symlink()
            ):
                continue
            rel = f"{rel_dir}/{entry.name}" if rel_dir else entry.name
            is_dir = entry.is_dir(follow_symlinks=False)
            if is_dir and entry.name in WORKSPACE_SKIP_DIRS:
                continue
            if _ignored(rules, rel, is_dir) or any(g.matches(rel, is_dir) for g in exc):
                continue
            if is_dir:
                walk(Path(entry.path), rel, rules)
            elif entry.is_file(follow_symlinks=False) and included(rel):
                if len(found) == WORKSPACE_WALK_MAX_FILES:
                    cut = True
                    return
                found.append(rel)

    walk(base, "", [])
    found.sort()
    return found, cut


# The tree's find by name, as VS Code's ExplorerFindProvider (explorerViewer.ts): files whose name
# matches, at most 512, and folders whose name matches, both from the same walk as the search (so
# ignored files are not found), case ignored; fuzzy reads `abc` as `*a*b*c*`, else `*abc*`.
WORKSPACE_FIND_MAX_FILES = 512


def _name_regex(query: str, *, fuzzy: bool) -> re.Pattern[str]:
    q = query.lower()
    return re.compile(".*".join(re.escape(c) for c in q) if fuzzy else re.escape(q))


def workspace_find_names(root: Path, query: str, *, fuzzy: bool) -> dict[str, object]:
    """The files and folders whose name matches `query`, relative and in path order;
    `truncated` when more than WORKSPACE_FIND_MAX_FILES files matched or the walk was cut."""
    if not query:
        return {"files": [], "folders": [], "truncated": False, "unreadable": 0}
    rx = _name_regex(query, fuzzy=fuzzy)
    unreadable: list[str] = []
    paths, truncated = workspace_files(root, unreadable=unreadable)
    files: list[str] = []
    folders: set[str] = set()
    for rel in paths:
        parts = rel.split("/")
        for n in range(1, len(parts)):
            if rx.search(parts[n - 1].lower()):
                folders.add("/".join(parts[:n]))
        if rx.search(parts[-1].lower()):
            if len(files) == WORKSPACE_FIND_MAX_FILES:
                truncated = True
            else:
                files.append(rel)
    return {
        "files": files,
        "folders": sorted(folders),
        "truncated": truncated,
        "unreadable": len(unreadable),
    }
