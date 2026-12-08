# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The workspace's read routes: a file's bytes and lines, the folder listing, the git diff, and the
change watch."""

from __future__ import annotations

import os
import socket
import time
from pathlib import Path
from typing import Any, cast

import msgspec
from signals_gen import DiffReadBase, Signal

from daemon import waits
from daemon.exchange import Exchange
from daemon.text_forms import FILE_READ_ENCODING
from daemon.trace import TRACE
from daemon.workspace.git import workspace_diff, workspace_hunks
from daemon.workspace.listing import workspace_list
from daemon.workspace.read import (
    LINES_MAX,
    WORKSPACE_BYTES_MAX,
    workspace_bytes,
    workspace_lines,
    workspace_read,
)
from daemon.workspace.target import WRITE_TEMP_PREFIX, WorkspaceEscapeError, resolve_workspace_arg


# Watching a workspace. A snapshot maps each file's path (relative, "/"-separated) to its
# modified time and size; two snapshots give the changes. Links are not followed, and `.git`
# folders are left out. A tree past WATCH_MAX_FILES is cut there, and the snapshot says so.
WATCH_MAX_FILES = 20_000
WATCH_POLL_S = 0.5


def _workspace_snapshot(
    root: Path, max_files: int = WATCH_MAX_FILES
) -> tuple[dict[str, tuple[int, int]], bool]:
    """Each file under `root` with its (modified ns, size); True when the walk stopped at the cap."""
    base = root.resolve(strict=True)
    files: dict[str, tuple[int, int]] = {}
    for dirpath, dirnames, filenames in os.walk(base, followlinks=False):
        # `.git` folders are git's own bookkeeping, rewritten on every commit; the session's
        # workspace is a git repository (VS Code's watcher leaves `**/.git/objects/**` out too).
        dirnames[:] = sorted(d for d in dirnames if d != ".git")
        # A link to a folder is listed among the folders and not followed; here it counts as a file.
        links = [d for d in dirnames if (Path(dirpath) / d).is_symlink()]
        dirnames[:] = [d for d in dirnames if d not in links]
        for name in sorted([*filenames, *links]):
            if name.startswith(WRITE_TEMP_PREFIX):
                continue
            full = Path(dirpath) / name
            try:
                st = full.lstat()
            except OSError:
                continue
            files[full.relative_to(base).as_posix()] = (st.st_mtime_ns, st.st_size)
            if len(files) >= max_files:
                return files, True
    return files, False


def _workspace_changes(
    before: dict[str, tuple[int, int]], after: dict[str, tuple[int, int]]
) -> list[dict[str, str]]:
    """The files created, modified (time or size) and deleted between two snapshots, by path."""
    out = [{"path": p, "change": "created"} for p in after.keys() - before.keys()]
    out += [{"path": p, "change": "deleted"} for p in before.keys() - after.keys()]
    out += [
        {"path": p, "change": "modified"}
        for p in after.keys() & before.keys()
        if after[p] != before[p]
    ]
    return sorted(out, key=lambda c: (c["path"], c["change"]))


def _session_workspace_root(h: Exchange, session_id: str) -> Path | None:
    """The session's workspace as a directory, or None after sending the 404 that says why."""
    manifest = h.app.registry.get(session_id) if h.app.registry is not None else None
    if manifest is None:
        h.error(404, f"unknown session {session_id!r}")
        return None
    raw = str(manifest.workspace or "")
    if not raw:
        h.error(404, f"session {session_id!r} has no workspace")
        return None
    root = Path(resolve_workspace_arg(raw) if raw.startswith("~") else raw)
    if not root.is_dir():
        h.error(404, f"the workspace {raw!r} does not exist")
        return None
    return root


def _session_files_watch(h: Exchange, session_id: str) -> None:
    """GET /api/session/<id>/files/watch, Server-Sent Events. The first event (`event: ready`)
    carries the file count and whether the walk was cut at WATCH_MAX_FILES; each later `data:`
    event carries `{"changes": [{path, change}]}`, change `created`, `modified` or `deleted`,
    found by comparing snapshots every WATCH_POLL_S. A comment every 15 s keeps the stream
    open; a client hanging up ends it."""
    root = _session_workspace_root(h, session_id)
    if root is None:
        return
    h.begin_stream()
    try:
        before, cut = _workspace_snapshot(root)
        sent = 0
        TRACE.emit(
            Signal.FILES_WATCH_OPENED,
            {"session_id": session_id, "files": len(before), "truncated": cut},
        )
        ready = msgspec.json.encode({"files": len(before), "truncated": cut})
        h.wfile.write(b"event: ready\ndata: " + ready + b"\n\n")
        h.wfile.flush()
        last_write = time.monotonic()
        while True:
            time.sleep(WATCH_POLL_S)
            # A client that hung up makes its socket readable with nothing to read; otherwise
            # the hang-up shows only at the second write after it (TCP accepts the first).
            if waits.readable_within(h.connection, 0) and not h.connection.recv(1, socket.MSG_PEEK):
                raise ConnectionResetError("the client closed the watch stream")
            after, _ = _workspace_snapshot(root)
            changes = _workspace_changes(before, after)
            before = after
            if changes:
                h.wfile.write(b"data: " + msgspec.json.encode({"changes": changes}) + b"\n\n")
                h.wfile.flush()
                sent += 1
                last_write = time.monotonic()
            elif time.monotonic() - last_write >= 15.0:
                h.wfile.write(b": ping\n\n")
                h.wfile.flush()
                last_write = time.monotonic()
    except (BrokenPipeError, ConnectionResetError, OSError):
        TRACE.emit(Signal.FILES_WATCH_CLOSED, {"session_id": session_id, "change_events": sent})
        return


def _session_bytes(h: Exchange, session_id: str, q: dict[str, list[str]]) -> None:
    """GET /api/session/<id>/bytes?path=<rel>&offset=<n>&length=<n>, a slice of a workspace file
    for the editor's bytes view (FILE_BYTES_READ)."""
    root = _session_workspace_root(h, session_id)
    if root is None:
        return
    try:
        offset = int(q.get("offset", ["0"])[0])
        length = int(q.get("length", [str(WORKSPACE_BYTES_MAX)])[0])
        out = workspace_bytes(root, q.get("path", [""])[0], offset, length)
    except WorkspaceEscapeError as exc:
        h.error(400, str(exc))
        return
    except ValueError as exc:
        h.error(400, str(exc))
        return
    except (FileNotFoundError, NotADirectoryError) as exc:
        h.error(404, str(exc))
        return
    TRACE.emit(
        Signal.FILE_BYTES_READ,
        {"session_id": session_id, "offset": offset, "length": out["length"]},
    )
    h.json(out)


def _session_lines(h: Exchange, session_id: str, q: dict[str, list[str]]) -> None:
    """GET /api/session/<id>/lines?path=<rel>&from=<n>&count=<n>, a range of a text file's
    lines for the editor's lines view (FILE_LINES_READ)."""
    root = _session_workspace_root(h, session_id)
    if root is None:
        return
    try:
        first = int(q.get("from", ["0"])[0])
        count = int(q.get("count", [str(LINES_MAX)])[0])
        out = workspace_lines(root, q.get("path", [""])[0], first, count)
    except WorkspaceEscapeError as exc:
        h.error(400, str(exc))
        return
    except ValueError as exc:
        h.error(400, str(exc))
        return
    except (FileNotFoundError, NotADirectoryError) as exc:
        h.error(404, str(exc))
        return
    TRACE.emit(
        Signal.FILE_LINES_READ,
        {
            "session_id": session_id,
            "from": out["from"],
            "count": len(cast(list[Any], out["lines"])),
        },
    )
    h.json(out)


def _session_files(h: Exchange, session_id: str, what: str, q: dict[str, list[str]]) -> None:
    """GET /api/session/<id>/files?dir=<rel> lists a directory of the session's workspace;
    GET /api/session/<id>/file?path=<rel> reads one file's facts and text. Each path is held
    to the workspace (`workspace_target`)."""
    root = _session_workspace_root(h, session_id)
    if root is None:
        return
    try:
        if what == "files":
            listing = workspace_list(root, q.get("dir", [""])[0])
            TRACE.emit(
                Signal.FILES_LISTED,
                {"session_id": session_id, "entries": len(cast(list[Any], listing["entries"]))},
            )
            h.json(listing)
        else:
            facts = workspace_read(
                root, q.get("path", [""])[0], as_latin1=q.get("as", [""])[0] == "latin-1"
            )
            encoding = FILE_READ_ENCODING[str(facts["encoding"])]
            TRACE.emit(
                Signal.FILE_READ,
                {"session_id": session_id, "bytes": facts["size"], "encoding": encoding},
            )
            h.json(facts)
    except WorkspaceEscapeError as exc:
        h.error(400, str(exc))
    except (FileNotFoundError, NotADirectoryError) as exc:
        h.error(404, str(exc))


def _session_diff(h: Exchange, session_id: str, q: dict[str, list[str]]) -> None:
    """GET /api/session/<id>/diff, the workspace's changes against main (`workspace_diff`),
    written as DIFF_READ with its base and file count. `?path=<rel>` reads that file's hunks
    (`workspace_hunks`), DIFF_READ carrying their count."""
    root = _session_workspace_root(h, session_id)
    if root is None:
        return
    rel = q.get("path", [""])[0]
    if rel:
        try:
            one = workspace_hunks(root, rel)
        except WorkspaceEscapeError as exc:
            h.error(400, str(exc))
            return
        TRACE.emit(
            Signal.DIFF_READ,
            {
                "session_id": session_id,
                "base": one["base"],
                "files": 1 if one["hunks"] else 0,
                "hunks": len(cast(list[Any], one["hunks"])),
            },
        )
        h.json(one)
        return
    diff = workspace_diff(root)
    TRACE.emit(
        Signal.DIFF_READ,
        {
            "session_id": session_id,
            "base": diff["base"],
            "files": len(cast(list[Any], diff["files"])),
            # The repositories read inside a plain workspace.
            **(
                {"repositories": len(cast(list[Any], diff["repos"]))}
                if diff["base"] == DiffReadBase.REPOSITORIES
                else {}
            ),
        },
    )
    h.json(diff)
