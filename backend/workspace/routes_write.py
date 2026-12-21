# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The workspace's write routes: a save, and the record of a save the service host made."""

from __future__ import annotations

import contextlib
import hashlib
import os
import tempfile
from pathlib import Path
from typing import Any

from signals_gen import FileWrittenWritten, Signal
from substrate import RecordNotAtRestError

from backend.exceptions import BodyTooLargeError
from backend.exchange import Exchange
from backend.text_forms import WRITE_CODECS, decode_as, encode_as, written_encoding
from backend.trace import TRACE
from backend.workspace.exceptions import WorkspaceConflictError
from backend.workspace.read import file_sha256
from backend.workspace.routes_read import session_workspace_root
from backend.workspace.listing import WRITE_TEMP_PREFIX
from topologies.session.turn_execution.exceptions import TornRecordOnResumeError
from topologies.session.workspace_access.exceptions import WorkspaceEscapeError
from topologies.session.workspace_access.folder import workspace_target


def _current_text(
    target: Path, rel: str, body: dict[str, Any], encoding: str
) -> tuple[str | None, bytes]:
    if not target.exists():
        return None, b""
    base = body.get("base_sha256")
    if base is not None and base != file_sha256(target):
        raise WorkspaceConflictError(f"{rel!r} changed since it was read")
    old_data = target.read_bytes()
    try:
        return decode_as(old_data, encoding), old_data
    except UnicodeDecodeError:
        raise WorkspaceConflictError(f"{rel!r} is not {encoding} text") from None


def session_file_write(h: Exchange, session_id: str, q: dict[str, list[str]]) -> None:
    sessions = h.app.sessions
    if sessions is None:
        h.error(503, "no session registry: the daemon has not started")
        return
    root = session_workspace_root(h, session_id)
    if root is None:
        return
    rel = q.get("path", [""])[0]
    try:
        body = h.read_json_body(capped=False)
        text = body.get("text")
        if not isinstance(text, str):
            raise ValueError("body needs `text`, a string")
        view = str(body.get("view") or "editor")
        encoding = str(body.get("encoding") or "utf-8")
        if encoding not in WRITE_CODECS:
            raise ValueError(f"encoding must be one of {', '.join(WRITE_CODECS)}")
        target = workspace_target(root, rel)
        if not target.parent.is_dir():
            raise FileNotFoundError(f"no folder for {rel!r} in the workspace")
        if target.is_dir():
            raise WorkspaceEscapeError(f"{rel!r} is a folder")
        old_text, old_data = _current_text(target, rel, body, encoding)
        try:
            new_bytes = encode_as(text, encoding, old_data)
        except UnicodeEncodeError as exc:
            raise ValueError(
                f"the text has a character {encoding} cannot hold: {exc.reason}"
            ) from None
        rel_path = str(target.relative_to(root.resolve(strict=True)))
        fd, tmp = tempfile.mkstemp(dir=str(target.parent), prefix=WRITE_TEMP_PREFIX)
        try:
            with os.fdopen(fd, "wb") as fh:
                fh.write(new_bytes)
            written = _append_file_written(h, session_id, rel_path, old_text, text, view)
            os.replace(tmp, target)
        except BaseException:
            with contextlib.suppress(FileNotFoundError):
                os.unlink(tmp)
            raise
    except BodyTooLargeError as exc:
        h.error(413, str(exc))
        return
    except TornRecordOnResumeError as exc:
        h.record_torn(str(exc))
        return
    except WorkspaceEscapeError as exc:
        h.error(400, str(exc))
        return
    except ValueError as exc:
        h.error(409 if isinstance(exc, WorkspaceConflictError) else 400, str(exc))
        return
    except FileNotFoundError as exc:
        h.error(404, str(exc))
        return
    except TimeoutError as exc:
        h.error(503, f"the record was busy, so the file is unchanged: {exc}")
        return
    TRACE.emit(
        Signal.FILE_WRITTEN,
        {
            "session_id": session_id,
            "bytes": len(new_bytes),
            "created": old_text is None,
            "written": FileWrittenWritten(written["written"]),
            "seq": written["seq"],
            "encoding": written_encoding(encoding, old_data or new_bytes),
        },
    )
    h.json(
        {
            "path": rel_path,
            "size": len(new_bytes),
            "sha256": hashlib.sha256(new_bytes).hexdigest(),
            "written": written["written"],
            "seq": written["seq"],
        }
    )


def _append_file_written(
    h: Exchange, session_id: str, rel_path: str, old_text: str | None, new_text: str, view: str
) -> dict[str, Any]:
    from topologies.session.events import FileWritten

    sessions = h.app.sessions
    if sessions is None:
        raise RuntimeError("no session registry: the daemon has not started")
    try:
        written: dict[str, Any] = sessions.appender.append_event(
            session_id,
            FileWritten(path=rel_path, old_text=old_text, new_text=new_text, view=view),
        )
    except RecordNotAtRestError:
        return {"written": "off_record", "seq": None}
    return written


def session_file_written(h: Exchange, session_id: str) -> None:
    sessions = h.app.sessions
    if sessions is None:
        h.error(503, "no session registry: the daemon has not started")
        return
    if sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    try:
        body = h.read_json_body(capped=False)
    except ValueError as exc:
        h.error(400, str(exc))
        return
    path, old_text, new_text, view = (body.get(k) for k in ("path", "old_text", "new_text", "view"))
    if not (isinstance(path, str) and isinstance(new_text, str) and isinstance(view, str)):
        h.error(400, "body needs `path`, `new_text` and `view`, strings")
        return
    if not (old_text is None or isinstance(old_text, str)):
        h.error(400, "`old_text` is a string or null")
        return
    try:
        written = _append_file_written(h, session_id, path, old_text, new_text, view)
    except TimeoutError as exc:
        h.error(503, f"the record was busy, so the file is unchanged: {exc}")
        return
    except TornRecordOnResumeError as exc:
        h.record_torn(str(exc))
        return
    h.json({"written": written["written"], "seq": written["seq"]})
