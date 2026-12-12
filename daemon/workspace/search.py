# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Searching the workspace's files by text and by name, and the replace that follows a search."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any

from daemon.workspace.listing import SearchQueryError, workspace_files
from daemon.workspace.target import workspace_target


WORKSPACE_SEARCH_MAX_LINES = 2000
WORKSPACE_SEARCH_MAX_TEXT = 1000


def _read_text(path: Path) -> tuple[str, str] | None:
    """A file's text and its SHA-256, at any size, or None when it is binary or not UTF-8."""
    try:
        data = path.read_bytes()
    except OSError:
        return None
    if b"\x00" in data:
        return None
    try:
        return data.decode("utf-8"), hashlib.sha256(data).hexdigest()
    except UnicodeDecodeError:
        return None


def search_regex(query: str, *, regex: bool, case: bool, word: bool) -> re.Pattern[str]:
    """The query as Python's `re` reads it: a pattern, or the text escaped. Whole word adds `\\b` at
    an end that is a word character, as VS Code's createRegExp does."""
    src = query if regex else re.escape(query)
    if word:
        src = (
            ("\\b" if re.match(r"\w", query[:1]) else "")
            + f"(?:{src})"
            + ("\\b" if re.match(r"\w", query[-1:]) else "")
        )
    try:
        return re.compile(src, 0 if case else re.IGNORECASE)
    except re.error as exc:
        raise SearchQueryError(str(exc)) from None


def utf16_index(s: str, i: int) -> int:
    """Index i of s counted in UTF-16 units, as the page's strings count."""
    return i if s.isascii() else len(s[:i].encode("utf-16-le")) // 2


def _lines(text: str) -> list[tuple[str, str]]:
    """Each line's text and its end (`\\r\\n`, `\\n`, or "" for the last)."""
    out: list[tuple[str, str]] = []
    for part in text.split("\n"):
        out.append((part[:-1], "\r\n") if part.endswith("\r") else (part, "\n"))
    out[-1] = (out[-1][0] + ("\r" if out[-1][1] == "\r\n" else ""), "")
    return out


def workspace_search(
    root: Path,
    query: str,
    *,
    regex: bool,
    case: bool,
    word: bool = False,
    include: str = "",
    exclude: str = "",
    buffers: dict[str, str] | None = None,
) -> dict[str, object]:
    """The workspace's matches. Each file is `{path, lines: [{line, text, ranges}]}`, ranges the
    [start, end) of each match in UTF-16 units; `lines` and `matches` count them; `truncated` marks
    a result cut at WORKSPACE_SEARCH_MAX_LINES or a walk cut at WORKSPACE_WALK_MAX_FILES.

    `buffers`, the editor's unsaved text by path, is searched in place of the file on disk, as VS
    Code searches an open editor's text (searchService.ts `getOpenEditorResults`); `buffers` in the
    result counts the walked files read from them."""
    buffers = buffers or {}
    if not query:
        return {
            "names": [],
            "files": [],
            "lines": 0,
            "matches": 0,
            "truncated": False,
            "buffers": 0,
            "unreadable": 0,
        }
    rx = search_regex(query, regex=regex, case=case, word=word)
    unreadable: list[str] = []
    paths, truncated = workspace_files(root, include, exclude, unreadable)
    names = _name_matches(paths, rx)
    base = root.resolve(strict=True)
    files: list[dict[str, object]] = []
    count = matches = from_buffers = 0
    for rel in paths:
        got = (buffers[rel], "") if rel in buffers else _read_text(base / rel)
        from_buffers += rel in buffers
        if got is None:
            continue
        hits: list[dict[str, object]] = []
        for n, (line, _end) in enumerate(_lines(got[0]), 1):
            ranges = [
                [utf16_index(line, m.start()), utf16_index(line, m.end())]
                for m in rx.finditer(line)
                if m.end() > m.start()
            ]
            if not ranges:
                continue
            if count == WORKSPACE_SEARCH_MAX_LINES:
                truncated = True
                break
            text = line[:WORKSPACE_SEARCH_MAX_TEXT]
            cap = utf16_index(line, len(text))
            hits.append({"line": n, "text": text, "ranges": [r for r in ranges if r[0] < cap]})
            count += 1
            matches += len(ranges)
        if hits:
            files.append({"path": rel, "lines": hits})
        if count == WORKSPACE_SEARCH_MAX_LINES and truncated:
            break
    return {
        "names": names,
        "files": files,
        "lines": count,
        "matches": matches,
        "truncated": truncated,
        "buffers": from_buffers,
        "unreadable": len(unreadable),
    }


# The search bar finds names as well as text, by the bar's one rule.
WORKSPACE_SEARCH_MAX_NAMES = 500


def _name_matches(paths: list[str], rx: re.Pattern[str]) -> list[dict[str, object]]:
    """The walked files and their folders whose name or path the query matches: `{path, kind,
    ranges}`, kind `file` or `dir`, ranges the matches in the path in UTF-16 units. A match in the
    name ranks above one only in the folders, a shorter path above a longer one, then the path's
    order; at most WORKSPACE_SEARCH_MAX_NAMES. A binary file's name is matched like any other."""
    dirs = sorted({"/".join(p.split("/")[:n]) for p in paths for n in range(1, p.count("/") + 1)})
    found: list[tuple[int, int, str, dict[str, object]]] = []
    for path, kind in [*((d, "dir") for d in dirs), *((f, "file") for f in paths)]:
        at = path.rfind("/") + 1
        spans = [(m.start(), m.end()) for m in rx.finditer(path) if m.end() > m.start()]
        if not spans:
            continue
        in_name = any(start >= at for start, _ in spans)
        found.append(
            (
                0 if in_name else 1,
                len(path),
                path,
                {
                    "path": path,
                    "kind": kind,
                    "ranges": [[utf16_index(path, a), utf16_index(path, b)] for a, b in spans],
                },
            )
        )
    found.sort(key=lambda x: (x[0], x[1], x[2]))
    return [x[3] for x in found[:WORKSPACE_SEARCH_MAX_NAMES]]


def _expand_replacement(template: str, m: re.Match[str]) -> str:
    """A regex replacement as editors write it: `$1`–`$99`, `$<name>`, `$&` the match, `$$` a
    dollar, and `\\n`, `\\t`, `\\\\`; anything else as written."""
    out: list[str] = []
    i = 0
    while i < len(template):
        c, nxt = template[i], template[i + 1 : i + 2]
        if c == "$" and nxt == "$":
            out.append("$")
            i += 2
        elif c == "$" and nxt == "&":
            out.append(m.group(0))
            i += 2
        elif c == "$" and nxt.isdigit():
            two = template[i + 1 : i + 3]
            k = int(two) if two.isdigit() and int(two) <= (m.re.groups or 0) else int(nxt)
            if 0 < k <= (m.re.groups or 0):
                out.append(m.group(k) or "")
                i += 1 + len(str(k))
            else:
                out.append(c)
                i += 1
        elif c == "$" and nxt == "<" and ">" in template[i + 2 :]:
            name = template[i + 2 : template.index(">", i + 2)]
            if name in m.re.groupindex:
                out.append(m.group(name) or "")
                i += 3 + len(name)
            else:
                out.append(c)
                i += 1
        elif c == "\\" and nxt in ("n", "t", "\\"):
            out.append({"n": "\n", "t": "\t", "\\": "\\"}[nxt])
            i += 2
        else:
            out.append(c)
            i += 1
    return "".join(out)


def _replaced(
    text: str,
    rx: re.Pattern[str],
    replacement: str,
    *,
    regex: bool,
    line: int | None = None,
    index: int | None = None,
) -> tuple[str, int]:
    """The text with its matches replaced line by line, as the search found them (so `^` and `$` are
    each line's), and how many: every match, the matches on one line, or the index-th match on that
    line."""
    out: list[str] = []
    done = 0
    for n, (body, end) in enumerate(_lines(text), 1):
        if line is not None and n != line:
            out.append(body + end)
            continue
        seen = 0

        def sub(m: re.Match[str]) -> str:
            nonlocal seen, done
            if m.end() == m.start():
                return m.group(0)
            seen += 1
            if index is not None and seen - 1 != index:
                return m.group(0)
            done += 1
            return _expand_replacement(replacement, m) if regex else replacement

        out.append(rx.sub(sub, body) + end)
    return "".join(out), done


def workspace_replace(
    root: Path,
    query: str,
    replacement: str,
    *,
    regex: bool,
    case: bool,
    word: bool = False,
    include: str = "",
    exclude: str = "",
    path: str | None = None,
    line: int | None = None,
    index: int | None = None,
    buffers: dict[str, str] | None = None,
) -> dict[str, object]:
    """The new text of each file a replace changes, not written: every file the search finds, the
    one `path`, or one match (`path`, `line`, `index`).

    Each file is `{path, text, before, sha256, replaced, buffer}`: `before` the text replaced in
    (for the replace's one undo); `sha256` the hash of the file on disk, for the write's conflict
    check; `buffer` true when the text came from the editor's unsaved buffer (`buffers`), which
    the page then changes and saves."""
    buffers = buffers or {}
    rx = search_regex(query, regex=regex, case=case, word=word)
    base = root.resolve(strict=True)
    if path is not None:
        workspace_target(root, path)
        paths = [path]
    else:
        paths = workspace_files(root, include, exclude)[0]
    files: list[dict[str, object]] = []
    total = 0
    for rel in paths:
        disk = _read_text(base / rel)
        got = (buffers[rel], disk[1] if disk else "") if rel in buffers else disk
        if got is None:
            continue
        text, n = _replaced(got[0], rx, replacement, regex=regex, line=line, index=index)
        if n:
            files.append(
                {
                    "path": rel,
                    "text": text,
                    "before": got[0],
                    "sha256": got[1],
                    "replaced": n,
                    "buffer": rel in buffers,
                }
            )
            total += n
    return {"files": files, "replaced": total}


def body_buffers(body: dict[str, Any]) -> dict[str, str]:
    """A request body's `buffers`: the editor's unsaved text by workspace path, strings only."""
    raw = body.get("buffers")
    return (
        {str(k): v for k, v in raw.items() if isinstance(v, str)} if isinstance(raw, dict) else {}
    )
