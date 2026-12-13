# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A turn's attachments: each kind resolved to the text the model reads, or a reference line."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from substrate_boundary import api

from daemon.text_forms import ATTACH_BINARY_SNIFF, decode_any
from daemon.workspace.listing import workspace_files
from daemon.workspace.target import workspace_target

# A turn's attachments: the kinds the chips carry. File, lines, folder and image resolve through
# `_attachment_text` to content or a reference line; event resolves to the record entry's kind and
# payload; the others are recorded with empty text.
ATTACHMENT_KINDS = (
    "file",
    "folder",
    "lines",
    "image",
    "time_range",
    "element",
    "plan_item",
    "event",
)


# A message is never refused for what it carries. Content goes inline when it is text and small;
# anything else goes as its reference, one line saying why, which the model can follow with its
# own file tools. Two caps keep inlined content, which every later turn sends again, small: 64 KB
# a file (about 16,000 tokens, under Claude Code's 25,000 a read) and 256 KB a message (a quarter
# of the 1 MB argument cap the coding harnesses run under).
ATTACH_FILE_INLINE_MAX = 64 * 1024
ATTACH_MESSAGE_INLINE_MAX = 256 * 1024
ATTACH_FOLDER_LIST_MAX = 200
# A file past this is not read whole to decide what it holds; its lines are counted by LF bytes.
ATTACH_READ_MAX = 2 * 1024 * 1024
ATTACH_FOLLOW = "read it with your file tools"
# The reference line's opening words: the page marks a chip whose text opens with one of them as
# sent by reference. web/views/transcript/sent_attachments.ts holds the same two;
# tests/test_attachment_marks_452.py keeps them equal.
ATTACH_NOT_INLINED = "(not inlined: "
ATTACH_NOT_FOUND = "(not found when the message was sent: "


def _image_format(head: bytes) -> str | None:
    """The image format a file's first bytes name, by signature: JPEG, PNG, GIF or WebP, the four
    formats Claude reads; None for anything else."""
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if head.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if head.startswith((b"GIF87a", b"GIF89a")):
        return "GIF"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "WebP"
    return None


def _human_size(n: int) -> str:
    if n < 1024:
        return f"{n} B"
    if n < 1024 * 1024:
        return f"{n / 1024:.1f} KB"
    return f"{n / (1024 * 1024):.1f} MB"


def _line_count(text: str) -> int:
    return text.count("\n") + (1 if text and not text.endswith("\n") else 0)


def _span_note(span: tuple[float, ...]) -> str:
    """A line range's words on its path line: `lines 85–89` for whole lines, `85:4–89:12` inside
    lines, `line 85` for one whole line (its chip reads "cart.ts 85")."""
    if len(span) == 4:
        return f"{int(span[0])}:{int(span[1])}–{int(span[2])}:{int(span[3])}"
    if int(span[0]) == int(span[1]):
        return f"line {int(span[0])}"
    return f"lines {int(span[0])}–{int(span[1])}"


def _slice_span(text: str, span: tuple[float, ...]) -> str:
    """The text a span names: whole lines for [first, last]; for [line, column, line, column] the
    characters from the first position to the last, both included, columns counting from 1."""
    lines = text.splitlines(keepends=True)
    if len(span) == 2:
        return "".join(lines[int(span[0]) - 1 : int(span[1])])
    l1, c1, l2, c2 = (int(x) for x in span)
    part = lines[l1 - 1 : l2]
    if not part:
        return ""
    if len(part) == 1:
        return part[0][c1 - 1 : c2]
    return part[0][c1 - 1 :] + "".join(part[1:-1]) + part[-1][:c2]


def _attachment_text(
    kind: str,
    ref: str,
    span: tuple[float, ...],
    workspace: Path,
    room: int,
    given: str | None = None,
) -> tuple[str, int, bool]:
    """A file, line-range, folder or image attachment's text: (the text, the bytes it inlines,
    whether it went as its reference).

    `room` is what is left of the message's 256 KB. `given` is a line range's text from the page,
    the buffer as shown, used in place of the file's. A path outside the workspace raises
    WorkspaceEscapeError, the one refusal besides a malformed request."""
    target = workspace_target(workspace, ref or ".")
    lines_note = f", {_span_note(span)}" if kind == "lines" else ""
    if kind == "lines" and given is not None:
        used = len(given.encode("utf-8"))
        what = f"{_human_size(used)}, {_line_count(given):,} lines"
        if used > ATTACH_FILE_INLINE_MAX:
            return (
                f"{ATTACH_NOT_INLINED}{what}, over the 64 KB a selection goes inline; {ref}{lines_note}; read them with your file tools)",
                0,
                True,
            )
        if used > room:
            return (
                f"{ATTACH_NOT_INLINED}{what}, past the 256 KB a message inlines; {ref}{lines_note}; read them with your file tools)",
                0,
                True,
            )
        return f"({ref}{lines_note})\n{given}", used, False
    if kind == "folder":
        if not target.is_dir():
            return f"{ATTACH_NOT_FOUND}{ref}/)", 0, True
        base = workspace.resolve(strict=True)
        rel_dir = str(target.relative_to(base)) if target != base else ""
        files, cut = (
            workspace_files(workspace, include=rel_dir) if rel_dir else workspace_files(workspace)
        )
        shown = files[:ATTACH_FOLDER_LIST_MAX]
        files_n = lambda n: f"{n:,} file{'' if n == 1 else 's'}"  # noqa: E731
        head = (
            f"({rel_dir or '.'}/, {files_n(len(files))}{', the walk stopped there' if cut else ''})"
        )
        body = "\n".join(
            [head, *shown]
            + (
                [f"(and {files_n(len(files) - len(shown))} more)"]
                if len(files) > len(shown)
                else []
            )
        )
        size = len(body.encode("utf-8"))
        if size > room:
            return (
                f"{ATTACH_NOT_INLINED}a listing of {files_n(len(files))}, past the 256 KB a message inlines; {rel_dir or '.'}/; list it with your file tools)",
                0,
                True,
            )
        return body, size, False
    if not target.is_file():
        return f"{ATTACH_NOT_FOUND}{ref}{lines_note})", 0, True
    size = target.stat().st_size
    with target.open("rb") as fh:
        sniff = fh.read(ATTACH_BINARY_SNIFF)
    # An image goes as its reference, named as an image, whether the chip said image or file (the
    # editor's tree sends a file); the bytes decide, not the name.
    fmt = _image_format(sniff) if kind in ("file", "image") else None
    if kind == "image" or fmt:
        what = f"an image, {fmt}, " if fmt else "an image, "
        return f"{ATTACH_NOT_INLINED}{what}{_human_size(size)}; {ref}; {ATTACH_FOLLOW})", 0, True
    utf16 = sniff.startswith((b"\xff\xfe", b"\xfe\xff"))
    binary = f"{ATTACH_NOT_INLINED}{_human_size(size)}, binary; {ref}; {ATTACH_FOLLOW})"
    if not utf16 and not sniff.startswith(b"\xef\xbb\xbf") and b"\x00" in sniff:
        return binary, 0, True
    follow = "read them with your file tools" if kind == "lines" else ATTACH_FOLLOW
    if size > ATTACH_READ_MAX:
        # Past ATTACH_READ_MAX: too big to inline whatever it holds; its lines are counted by LF
        # bytes where the encoding has one-byte LFs (not UTF-16).
        count = ""
        if not utf16:
            with target.open("rb") as fh:
                n = sum(chunk.count(b"\n") for chunk in iter(lambda: fh.read(1 << 20), b""))
            count = f", {n:,} lines"
        return (
            f"{ATTACH_NOT_INLINED}{_human_size(size)}{count}, over the 64 KB a file goes inline; {ref}{lines_note}; {follow})",
            0,
            True,
        )
    decoded = decode_any(target.read_bytes())
    if decoded is None:
        return binary, 0, True
    text, encoding = decoded
    if kind == "lines":
        text = _slice_span(text, span)
    used = len(text.encode("utf-8"))
    what = f"{_human_size(used)}, {_line_count(text):,} lines"
    if used > ATTACH_FILE_INLINE_MAX:
        return (
            f"{ATTACH_NOT_INLINED}{what}, over the 64 KB a file goes inline; {ref}{lines_note}; {follow})",
            0,
            True,
        )
    if used > room:
        return (
            f"{ATTACH_NOT_INLINED}{what}, past the 256 KB a message inlines; {ref}{lines_note}; {follow})",
            0,
            True,
        )
    enc = "" if encoding == "UTF-8" else f", {encoding}"
    return f"({ref}{lines_note}{enc})\n{text}", used, False


def resolve_attachments(
    raw: object, workspace: Path, record_root: Path
) -> tuple[tuple[Any, ...], int]:
    """The body's `attachments`, each {kind, label, ref, span?, text?}, as kernel `Attachment`s with
    their text read now through `_attachment_text`, and how many went as their reference.

    ValueError names a malformed one, and WorkspaceEscapeError a path outside the workspace;
    nothing else refuses a message."""
    from substrate_boundary import Attachment

    if raw is None:
        return (), 0
    if not isinstance(raw, list):
        raise ValueError("attachments must be a list or absent")
    out: list[Any] = []
    room = ATTACH_MESSAGE_INLINE_MAX
    by_reference = 0
    for i, item in enumerate(raw):
        if not isinstance(item, dict):
            raise ValueError(f"attachments[{i}] must be an object")
        kind, label, ref = item.get("kind"), item.get("label"), item.get("ref")
        if kind not in ATTACHMENT_KINDS:
            raise ValueError(f"attachments[{i}].kind must be one of {', '.join(ATTACHMENT_KINDS)}")
        if not isinstance(label, str) or not label:
            raise ValueError(f"attachments[{i}].label must be a non-empty string")
        if not isinstance(ref, str):
            raise ValueError(f"attachments[{i}].ref must be a string")
        span_raw = item.get("span", [])
        if not (
            isinstance(span_raw, list)
            and all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in span_raw)
        ):
            raise ValueError(f"attachments[{i}].span must be a list of numbers")
        span = tuple(float(x) for x in span_raw)
        if kind == "lines" and not (
            all(x == int(x) for x in span)
            and (
                (len(span) == 2 and 1 <= span[0] <= span[1])
                or (
                    len(span) == 4
                    and 1 <= span[0] <= span[2]
                    and span[1] >= 1
                    and span[3] >= 0
                    and (span[0] < span[2] or span[1] <= span[3] + 1)
                )
            )
        ):
            raise ValueError(
                f"attachments[{i}].span must be [first, last] lines or [line, column, line, column], from 1"
            )
        given = item.get("text")
        if given is not None and (kind != "lines" or not isinstance(given, str)):
            raise ValueError(f"attachments[{i}].text is a line range's text, a string")
        text = ""
        if kind in ("file", "lines", "folder", "image"):
            try:
                text, used, referred = _attachment_text(kind, ref, span, workspace, room, given)
            except OSError as exc:
                # A file the server cannot open (permission, a vanished folder) still goes, as its
                # reference.
                text, used, referred = (
                    f"{ATTACH_NOT_INLINED}it could not be read, {exc.strerror or type(exc).__name__}; {ref}; {ATTACH_FOLLOW})",
                    0,
                    True,
                )
            room -= used
            by_reference += int(referred)
        elif kind == "event":
            m = re.fullmatch(r"seq:(\d+)", ref)
            if m is None:
                raise ValueError(f"attachments[{i}].ref must be seq:<n> for an event")
            seq = int(m.group(1))
            entry = next((e for e in api.read_record(record_root) if e.get("seq") == seq), None)
            if entry is None:
                raise ValueError(f"the record has no event at seq {seq}")
            text = json.dumps(
                {"kind": entry.get("kind"), "payload": entry.get("payload")}, ensure_ascii=False
            )
        out.append(Attachment(kind=kind, label=label, ref=ref, span=span, text=text))
    return tuple(out), by_reference
