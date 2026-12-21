# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The workspace's write routes: a save, and the record of a save the service host made."""

from __future__ import annotations

import contextlib
import hashlib
import os
import tempfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from msgspec import Struct
from signals_gen import FileWrittenWritten, Signal
from substrate import RecordNotAtRestError

from backend.exchange import Exchange
from backend.text_forms import WRITE_CODECS, decode_as, encode_as, written_encoding
from backend.trace import TRACE
from backend.workspace.exceptions import WorkspaceConflictError
from backend.workspace.listing import WRITE_TEMP_PREFIX
from backend.workspace.read import file_sha256
from backend.workspace.routes_read import session_workspace_root
from topologies.session.events import FileWritten
from topologies.session.session_management.sessions import Sessions
from topologies.session.turn_execution.exceptions import TornRecordOnResumeError
from topologies.session.workspace_access.exceptions import WorkspaceEscapeError
from topologies.session.workspace_access.folder import workspace_target


class _Save(Struct, frozen=True):
    text: str
    view: str
    encoding: str
    base_sha256: object


def _asked_save(body: dict[str, Any]) -> _Save:
    text = body.get("text")
    if not isinstance(text, str):
        raise ValueError("body needs `text`, a string")
    encoding = str(body.get("encoding") or "utf-8")
    if encoding not in WRITE_CODECS:
        raise ValueError(f"encoding must be one of {', '.join(WRITE_CODECS)}")
    view = str(body.get("view") or "editor")
    return _Save(text=text, view=view, encoding=encoding, base_sha256=body.get("base_sha256"))


def _target_file(root: Path, rel: str) -> Path:
    target = workspace_target(root, rel)
    if not target.parent.is_dir():
        raise FileNotFoundError(f"no folder for {rel!r} in the workspace")
    if target.is_dir():
        raise WorkspaceEscapeError(f"{rel!r} is a folder")
    return target


def _current_text(target: Path, rel: str, save: _Save) -> tuple[str | None, bytes]:
    if not target.exists():
        return None, b""
    if save.base_sha256 is not None and save.base_sha256 != file_sha256(target):
        raise WorkspaceConflictError(f"{rel!r} changed since it was read")
    data = target.read_bytes()
    try:
        return decode_as(data, save.encoding), data
    except UnicodeDecodeError as exc:
        raise WorkspaceConflictError(f"{rel!r} is not {save.encoding} text") from exc


def _new_bytes(save: _Save, old_data: bytes) -> bytes:
    try:
        return encode_as(save.text, save.encoding, old_data)
    except UnicodeEncodeError as exc:
        raise ValueError(
            f"the text has a character {save.encoding} cannot hold: {exc.reason}"
        ) from exc


@contextlib.contextmanager
def _replacing(target: Path, data: bytes) -> Iterator[None]:
    descriptor, name = tempfile.mkstemp(dir=str(target.parent), prefix=WRITE_TEMP_PREFIX)
    try:
        with os.fdopen(descriptor, "wb") as file:
            file.write(data)
        yield
        os.replace(name, target)
    except BaseException:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(name)
        raise


def _append_file_written(
    sessions: Sessions, session_id: str, written: FileWritten
) -> dict[str, Any]:
    try:
        return sessions.appender.append_event(session_id, written)
    except RecordNotAtRestError:
        return {"written": FileWrittenWritten.OFF_RECORD, "seq": None}


def _report_save(
    session_id: str, save: _Save, old_data: bytes | None, data: bytes, entry: dict[str, Any]
) -> None:
    TRACE.emit(
        Signal.FILE_WRITTEN,
        {
            "session_id": session_id,
            "bytes": len(data),
            "created": old_data is None,
            "written": FileWrittenWritten(entry["written"]),
            "seq": entry["seq"],
            "encoding": written_encoding(save.encoding, old_data or data),
        },
    )


def session_file_write(exchange: Exchange, session_id: str, query: dict[str, list[str]]) -> None:
    root = session_workspace_root(exchange, session_id)
    if root is None:
        return
    rel = query.get("path", [""])[0]
    try:
        save = _asked_save(exchange.read_json_body(capped=False))
        target = _target_file(root, rel)
        old_text, old_data = _current_text(target, rel, save)
        data = _new_bytes(save, old_data)
        path = str(target.relative_to(root.resolve(strict=True)))
        written = FileWritten(path=path, old_text=old_text, new_text=save.text, view=save.view)
        with _replacing(target, data):
            entry = _append_file_written(exchange.app.sessions, session_id, written)
    except TornRecordOnResumeError as exc:
        exchange.record_torn(str(exc))
        return
    except WorkspaceConflictError as exc:
        exchange.error(409, str(exc))
        return
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    except FileNotFoundError as exc:
        exchange.error(404, str(exc))
        return
    except TimeoutError as exc:
        exchange.error(503, f"the record was busy, so the file is unchanged: {exc}")
        return
    _report_save(session_id, save, None if old_text is None else old_data, data, entry)
    exchange.json(
        {
            "path": path,
            "size": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "written": entry["written"],
            "seq": entry["seq"],
        }
    )


def _told_save(body: dict[str, Any]) -> FileWritten:
    path, new_text, view = body.get("path"), body.get("new_text"), body.get("view")
    if not (isinstance(path, str) and isinstance(new_text, str) and isinstance(view, str)):
        raise ValueError("body needs `path`, `new_text` and `view`, strings")
    old_text = body.get("old_text")
    if not (old_text is None or isinstance(old_text, str)):
        raise ValueError("`old_text` is a string or null")
    return FileWritten(path=path, old_text=old_text, new_text=new_text, view=view)


def session_file_written(exchange: Exchange, session_id: str) -> None:
    sessions = exchange.app.sessions
    if sessions.catalog.get(session_id) is None:
        exchange.error(404, f"unknown session {session_id!r}")
        return
    try:
        written = _told_save(exchange.read_json_body(capped=False))
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    try:
        entry = _append_file_written(sessions, session_id, written)
    except TimeoutError as exc:
        exchange.error(503, f"the record was busy, so the file is unchanged: {exc}")
        return
    except TornRecordOnResumeError as exc:
        exchange.record_torn(str(exc))
        return
    exchange.json({"written": entry["written"], "seq": entry["seq"]})
