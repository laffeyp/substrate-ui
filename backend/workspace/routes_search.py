# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The workspace's search routes: the search, the quick-open list, the find by name, and the
replace."""

from __future__ import annotations

from typing import Any

from signals_gen import FilesReplacePreparedScope, Signal

from backend.exceptions import BodyTooLargeError
from backend.exchange import Exchange
from backend.trace import TRACE
from backend.workspace.exceptions import SearchQueryError
from backend.workspace.listing import walk_workspace, workspace_find_names
from backend.workspace.routes_read import session_workspace_root
from backend.workspace.search import body_buffers, workspace_replace, workspace_search

_POSTED_SEARCH_KEYS = ("q", "regex", "case", "word", "include", "exclude")
_FLAG_WORDS = {True: "1", False: "0"}


def _is_on(query: dict[str, list[str]], key: str) -> bool:
    return query.get(key, ["0"])[0] == "1"


def session_search(
    exchange: Exchange,
    session_id: str,
    query: dict[str, list[str]],
    buffers: dict[str, str] | None = None,
) -> None:
    root = session_workspace_root(exchange, session_id)
    if root is None:
        return
    regex, word = _is_on(query, "regex"), _is_on(query, "word")
    try:
        answer = workspace_search(
            root,
            query.get("q", [""])[0],
            regex=regex,
            case=_is_on(query, "case"),
            word=word,
            include=query.get("include", [""])[0],
            exclude=query.get("exclude", [""])[0],
            buffers=buffers,
        )
    except SearchQueryError as exc:
        exchange.error(400, str(exc))
        return
    TRACE.emit(
        Signal.FILES_SEARCHED,
        {
            "session_id": session_id,
            "regex": regex,
            "word": word,
            "files": len(answer["files"]),
            "lines": answer["lines"],
            "matches": answer["matches"],
            "truncated": answer["truncated"],
            "buffers": answer["buffers"],
            "unreadable": answer["unreadable"],
            "names": len(answer["names"]),
        },
    )
    exchange.json(answer)


def _query_of(body: dict[str, Any]) -> dict[str, list[str]]:
    return {
        key: [_FLAG_WORDS[value] if isinstance(value, bool) else str(value)]
        for key, value in body.items()
        if key in _POSTED_SEARCH_KEYS
    }


def session_search_posted(exchange: Exchange, session_id: str) -> None:
    try:
        body = exchange.read_json_body()
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    session_search(exchange, session_id, _query_of(body), body_buffers(body))


def session_files_list(exchange: Exchange, session_id: str) -> None:
    root = session_workspace_root(exchange, session_id)
    if root is None:
        return
    walked = walk_workspace(root)
    TRACE.emit(
        Signal.FILES_LISTED_ALL,
        {
            "session_id": session_id,
            "files": len(walked.files),
            "truncated": walked.truncated,
            "unreadable": walked.unreadable,
        },
    )
    exchange.json(walked)


def session_find_names(exchange: Exchange, session_id: str, query: dict[str, list[str]]) -> None:
    root = session_workspace_root(exchange, session_id)
    if root is None:
        return
    name, fuzzy = query.get("q", [""])[0], _is_on(query, "fuzzy")
    answer = workspace_find_names(root, name, fuzzy=fuzzy)
    TRACE.emit(
        Signal.FILES_FOUND,
        {
            "session_id": session_id,
            "fuzzy": fuzzy,
            "name_length": len(name),
            "files": len(answer["files"]),
            "folders": len(answer["folders"]),
            "truncated": answer["truncated"],
            "unreadable": answer["unreadable"],
        },
    )
    exchange.json(answer)


def _replace_scope(body: dict[str, Any]) -> FilesReplacePreparedScope:
    if body.get("index") is not None:
        return FilesReplacePreparedScope.ONE
    if body.get("path"):
        return FilesReplacePreparedScope.FILE
    return FilesReplacePreparedScope.ALL


def session_search_replace(exchange: Exchange, session_id: str) -> None:
    root = session_workspace_root(exchange, session_id)
    if root is None:
        return
    try:
        body = exchange.read_json_body()
        line, index = body.get("line"), body.get("index")
        answer = workspace_replace(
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
    except BodyTooLargeError as exc:
        exchange.error(413, str(exc))
        return
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    TRACE.emit(
        Signal.FILES_REPLACE_PREPARED,
        {
            "session_id": session_id,
            "scope": _replace_scope(body),
            "files": len(answer["files"]),
            "replaced": answer["replaced"],
        },
    )
    exchange.json(answer)
