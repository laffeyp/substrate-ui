# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The workspace's search routes: the search, the quick-open list, the find by name, and the replace."""

from __future__ import annotations

from typing import Any, cast

from signals_gen import FilesReplacePreparedScope, Signal

from daemon.exchange import BodyTooLarge, Exchange
from daemon.trace import TRACE
from daemon.workspace.listing import SearchQueryError, workspace_files, workspace_find_names
from daemon.workspace.routes_read import session_workspace_root
from daemon.workspace.search import body_buffers, workspace_replace, workspace_search
from daemon.workspace.target import WorkspaceEscapeError


def _session_search(
    h: Exchange, session_id: str, q: dict[str, list[str]], buffers: dict[str, str] | None = None
) -> None:
    """GET /api/session/<id>/search?q=<query>&regex=1&case=1, the workspace's matching lines
    (`workspace_search`), written as FILES_SEARCHED with its counts and no query or path (E1).
    A query git grep refuses is a 400 with git's message."""
    root = session_workspace_root(h, session_id)
    if root is None:
        return

    def flag(key: str) -> bool:
        return q.get(key, ["0"])[0] == "1"

    regex, word = flag("regex"), flag("word")
    try:
        out = workspace_search(
            root,
            q.get("q", [""])[0],
            regex=regex,
            case=flag("case"),
            word=word,
            include=q.get("include", [""])[0],
            exclude=q.get("exclude", [""])[0],
            buffers=buffers,
        )
    except SearchQueryError as exc:
        h.error(400, str(exc))
        return
    TRACE.emit(
        Signal.FILES_SEARCHED,
        {
            "session_id": session_id,
            "regex": regex,
            "word": word,
            "files": len(cast(list[Any], out["files"])),
            "lines": out["lines"],
            "matches": out["matches"],
            "truncated": out["truncated"],
            "buffers": out["buffers"],
            "unreadable": out["unreadable"],
            "names": len(cast(list[Any], out["names"])),
        },
    )
    h.json(out)


def _session_search_posted(h: Exchange, session_id: str) -> None:
    """The search, with the editor's unsaved buffers in its body."""
    try:
        body = h.read_json_body()
    except (BodyTooLarge, ValueError) as exc:
        h.error(400, str(exc))
        return
    args = {
        k: ["1" if v is True else "0" if v is False else str(v)]
        for k, v in body.items()
        if k in ("q", "regex", "case", "word", "include", "exclude")
    }
    _session_search(h, session_id, args, body_buffers(body))


def _session_files_list(h: Exchange, session_id: str) -> None:
    """GET /api/session/<id>/files/list, every file of the workspace the search's walk reaches
    (`workspace_files`: ignore files applied in or out of a git repository, VS Code's skipped
    names and folders), for quick open; written as FILES_LISTED_ALL with its counts and no
    path (E1)."""
    root = session_workspace_root(h, session_id)
    if root is None:
        return
    unreadable: list[str] = []
    files, truncated = workspace_files(root, unreadable=unreadable)
    TRACE.emit(
        Signal.FILES_LISTED_ALL,
        {
            "session_id": session_id,
            "files": len(files),
            "truncated": truncated,
            "unreadable": len(unreadable),
        },
    )
    h.json({"files": files, "truncated": truncated, "unreadable": len(unreadable)})


def _session_find_names(h: Exchange, session_id: str, q: dict[str, list[str]]) -> None:
    """GET /api/session/<id>/files/find?q=<name>&fuzzy=1, the files and folders whose name
    matches (`workspace_find_names`), written as FILES_FOUND with its counts and no name or
    path (E1)."""
    root = session_workspace_root(h, session_id)
    if root is None:
        return
    fuzzy = q.get("fuzzy", ["0"])[0] == "1"
    out = workspace_find_names(root, q.get("q", [""])[0], fuzzy=fuzzy)
    TRACE.emit(
        Signal.FILES_FOUND,
        {
            "session_id": session_id,
            "fuzzy": fuzzy,
            "name_length": len(q.get("q", [""])[0]),
            "files": len(cast(list[Any], out["files"])),
            "folders": len(cast(list[Any], out["folders"])),
            "truncated": out["truncated"],
            "unreadable": out["unreadable"],
        },
    )
    h.json(out)


def _session_search_replace(h: Exchange, session_id: str) -> None:
    """POST /api/session/<id>/search/replace, body `{q, regex, case, word, include, exclude,
    replace, path?, line?, index?}`: the new text of each file the replace changes, and the
    hash each was read at (`workspace_replace`). Nothing is written here; the page writes each
    file through PUT …/file, one FileWritten each, and a file changed since is refused there
    (409)."""
    root = session_workspace_root(h, session_id)
    if root is None:
        return
    try:
        body = h.read_json_body()
        line, index = body.get("line"), body.get("index")
        out = workspace_replace(
            root,
            str(body.get("q") or ""),
            str(body.get("replace") or ""),
            regex=body.get("regex") is True,
            case=body.get("case") is True,
            word=body.get("word") is True,
            include=str(body.get("include") or ""),
            exclude=str(body.get("exclude") or ""),
            path=str(body["path"]) if body.get("path") else None,
            line=line if isinstance(line, int) else None,
            index=index if isinstance(index, int) else None,
            buffers=body_buffers(body),
        )
    except BodyTooLarge as exc:
        h.error(413, str(exc))
        return
    except (SearchQueryError, WorkspaceEscapeError) as exc:
        h.error(400, str(exc))
        return
    except ValueError as exc:
        h.error(400, str(exc))
        return
    scope = (
        FilesReplacePreparedScope.ONE
        if body.get("index") is not None
        else FilesReplacePreparedScope.FILE
        if body.get("path")
        else FilesReplacePreparedScope.ALL
    )
    TRACE.emit(
        Signal.FILES_REPLACE_PREPARED,
        {
            "session_id": session_id,
            "scope": scope,
            "files": len(cast(list[Any], out["files"])),
            "replaced": out["replaced"],
        },
    )
    h.json(out)
