# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The workspace's write routes: a save, and the record of a save the service host made."""

from __future__ import annotations

import contextlib
import hashlib
import os
import tempfile
from typing import Any

from signals_gen import FileWrittenWritten, Signal
from substrate_boundary import api

from daemon.exchange import BodyTooLarge, Exchange
from daemon.text_forms import WRITE_CODECS, decode_as, encode_as, written_encoding
from daemon.trace import TRACE
from daemon.workspace.read import WorkspaceConflictError, file_sha256
from daemon.workspace.routes_read import session_workspace_root
from daemon.workspace.target import WRITE_TEMP_PREFIX, WorkspaceEscapeError, workspace_target


def _session_file_write(h: Exchange, session_id: str, q: dict[str, list[str]]) -> None:
    """PUT /api/session/<id>/file?path=<rel>, body `{"text": str, "base_sha256": str?,
    "view": str?, "encoding": str?}`. The new text goes to a temporary file beside the target;
    the edit goes on the session's record as FileWritten (SessionRegistry.append_event); then
    the temporary file replaces the target. A session whose record cannot take the edit (no
    record yet, an ended session) still has its file written, off the record (`written:
    "off_record"`, seq null): the editor works on or off a session. `base_sha256`, the hash
    the read returned, makes a write to a file changed since then a 409 (optimistic
    concurrency, as HTTP's If-Match). A path outside the workspace is 400; a folder that does
    not exist, 404."""
    registry = h.app.registry
    if registry is None:
        h.error(503, "no session registry: the daemon has not started")
        return
    root = session_workspace_root(h, session_id)
    if root is None:
        return
    rel = q.get("path", [""])[0]
    try:
        # A save's body is the file, of any size.
        body = h.read_json_body(capped=False)
        text = body.get("text")
        if not isinstance(text, str):
            raise ValueError("body needs `text`, a string")
        view = str(body.get("view") or "editor")
        # The text is written in the file's own encoding; `latin-1` writes each character as
        # its one byte, so a file that is not text saves byte for byte.
        encoding = str(body.get("encoding") or "utf-8")
        if encoding not in WRITE_CODECS:
            raise ValueError(f"encoding must be one of {', '.join(WRITE_CODECS)}")
        target = workspace_target(root, rel)
        if not target.parent.is_dir():
            raise FileNotFoundError(f"no folder for {rel!r} in the workspace")
        if target.is_dir():
            raise WorkspaceEscapeError(f"{rel!r} is a folder")
        old_text: str | None = None
        old_data = b""
        if target.exists():
            base = body.get("base_sha256")
            if base is not None and base != file_sha256(target):
                raise WorkspaceConflictError(f"{rel!r} changed since it was read")
            old_data = target.read_bytes()
            try:
                old_text = decode_as(old_data, encoding)
            except UnicodeDecodeError:
                raise WorkspaceConflictError(f"{rel!r} is not {encoding} text") from None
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
    except BodyTooLarge as exc:
        h.error(413, str(exc))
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
    """Put a save on the session's record as FileWritten (SessionRegistry.append_event) and
    return `{"written": "at_rest" | "live" | "off_record", "seq": int | None}`. A session whose
    record cannot take the edit (ended, or no record yet) is `off_record`; the file is written
    all the same. Raises TimeoutError when the record stays busy. The one place a save reaches
    the record: the daemon's write route and the service host's write route both call it."""
    from substrate_boundary import FileWritten

    registry = h.app.registry
    if registry is None:
        raise RuntimeError("no session registry: the daemon has not started")
    try:
        written: dict[str, Any] = registry.append_event(
            session_id,
            FileWritten(path=rel_path, old_text=old_text, new_text=new_text, view=view),
        )
    except api.RecordNotAtRestError:
        return {"written": "off_record", "seq": None}
    return written


def _session_file_written(h: Exchange, session_id: str) -> None:
    """POST /api/session/<id>/file/written, body `{"path": str, "old_text": str | null,
    "new_text": str, "view": str}`. The service host's save (the file service writes the file;
    this daemon owns the record) puts its edit on the record here, as `_session_file_write`
    does for its own, and gets `{"written", "seq"}` back. This route writes no file and no
    FILE_WRITTEN: the service host writes the file after the answer and reports the tag. The
    body, the file's old and new text, has no cap, as a save has none."""
    registry = h.app.registry
    if registry is None:
        h.error(503, "no session registry: the daemon has not started")
        return
    if registry.get(session_id) is None:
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
    h.json({"written": written["written"], "seq": written["seq"]})
