# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An Input's attachments as the text a model reads or a reference line, and decoding any text."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from orchestration.vocabulary.events import Attachment
from orchestration.workspace.folder import workspace_target
from substrate import read_record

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


ATTACH_FILE_INLINE_MAX = 64 * 1024
ATTACH_MESSAGE_INLINE_MAX = 256 * 1024
ATTACH_READ_MAX = 2 * 1024 * 1024
ATTACH_FOLLOW = "read it with your file tools"
ATTACH_NOT_INLINED = "(not inlined: "
ATTACH_NOT_FOUND = "(not found when the message was sent: "
ATTACH_BINARY_SNIFF = 8 * 1024

REFERENCE_BINARY = "binary"
REFERENCE_IMAGE = "image"
REFERENCE_MISSING = "missing"
REFERENCE_UNREADABLE = "unreadable"
REFERENCE_OVER_FILE_LIMIT = "over_file_limit"
REFERENCE_OVER_MESSAGE_LIMIT = "over_message_limit"
REFERENCE_NO_LISTING = "no_listing"


def decode_any(data: bytes) -> tuple[str, str] | None:
    if data.startswith(b"\xef\xbb\xbf"):
        return data[3:].decode("utf-8", errors="replace"), "UTF-8"
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        try:
            return data.decode("utf-16"), "UTF-16"
        except UnicodeDecodeError:
            pass
    if b"\x00" in data[:ATTACH_BINARY_SNIFF]:
        return None
    try:
        return data.decode("utf-8"), "UTF-8"
    except UnicodeDecodeError:
        return data.decode("latin-1"), "Latin-1"


def _image_format(head: bytes) -> str | None:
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
    if len(span) == 4:
        return f"{int(span[0])}:{int(span[1])}–{int(span[2])}:{int(span[3])}"
    if int(span[0]) == int(span[1]):
        return f"line {int(span[0])}"
    return f"lines {int(span[0])}–{int(span[1])}"


def _slice_span(text: str, span: tuple[float, ...]) -> str:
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


def _folder_text(
    reference: str, target: Path, workspace: Path, room: int, given: str | None
) -> tuple[str, int, str | None]:
    if not target.is_dir():
        return f"{ATTACH_NOT_FOUND}{reference}/)", 0, REFERENCE_MISSING
    base = workspace.resolve(strict=True)
    shown = f"{target.relative_to(base) if target != base else '.'}/"
    if given is None:
        return (
            f"{ATTACH_NOT_INLINED}no listing was sent; {shown}; list it with your file tools)",
            0,
            REFERENCE_NO_LISTING,
        )
    size = len(given.encode("utf-8"))
    if size > room:
        return (
            f"{ATTACH_NOT_INLINED}a folder listing, past the 256 KB a message inlines; {shown}; list it with your file tools)",
            0,
            REFERENCE_OVER_MESSAGE_LIMIT,
        )
    return given, size, None


def _attachment_text(
    kind: str,
    ref: str,
    span: tuple[float, ...],
    workspace: Path,
    room: int,
    given: str | None = None,
) -> tuple[str, int, str | None]:
    target = workspace_target(workspace, ref or ".")
    lines_note = f", {_span_note(span)}" if kind == "lines" else ""
    if kind == "lines" and given is not None:
        used = len(given.encode("utf-8"))
        what = f"{_human_size(used)}, {_line_count(given):,} lines"
        if used > ATTACH_FILE_INLINE_MAX:
            return (
                f"{ATTACH_NOT_INLINED}{what}, over the 64 KB a selection goes inline; {ref}{lines_note}; read them with your file tools)",
                0,
                REFERENCE_OVER_FILE_LIMIT,
            )
        if used > room:
            return (
                f"{ATTACH_NOT_INLINED}{what}, past the 256 KB a message inlines; {ref}{lines_note}; read them with your file tools)",
                0,
                REFERENCE_OVER_MESSAGE_LIMIT,
            )
        return f"({ref}{lines_note})\n{given}", used, None
    if kind == "folder":
        return _folder_text(ref, target, workspace, room, given)
    if not target.is_file():
        return f"{ATTACH_NOT_FOUND}{ref}{lines_note})", 0, REFERENCE_MISSING
    size = target.stat().st_size
    with target.open("rb") as fh:
        sniff = fh.read(ATTACH_BINARY_SNIFF)
    fmt = _image_format(sniff) if kind in ("file", "image") else None
    if kind == "image" or fmt:
        what = f"an image, {fmt}, " if fmt else "an image, "
        return (
            f"{ATTACH_NOT_INLINED}{what}{_human_size(size)}; {ref}; {ATTACH_FOLLOW})",
            0,
            REFERENCE_IMAGE,
        )
    utf16 = sniff.startswith((b"\xff\xfe", b"\xfe\xff"))
    binary = f"{ATTACH_NOT_INLINED}{_human_size(size)}, binary; {ref}; {ATTACH_FOLLOW})"
    if not utf16 and not sniff.startswith(b"\xef\xbb\xbf") and b"\x00" in sniff:
        return binary, 0, REFERENCE_BINARY
    follow = "read them with your file tools" if kind == "lines" else ATTACH_FOLLOW
    if size > ATTACH_READ_MAX:
        count = ""
        if not utf16:
            with target.open("rb") as fh:
                n = sum(chunk.count(b"\n") for chunk in iter(lambda: fh.read(1 << 20), b""))
            count = f", {n:,} lines"
        return (
            f"{ATTACH_NOT_INLINED}{_human_size(size)}{count}, over the 64 KB a file goes inline; {ref}{lines_note}; {follow})",
            0,
            REFERENCE_OVER_FILE_LIMIT,
        )
    decoded = decode_any(target.read_bytes())
    if decoded is None:
        return binary, 0, REFERENCE_BINARY
    text, encoding = decoded
    if kind == "lines":
        text = _slice_span(text, span)
    used = len(text.encode("utf-8"))
    what = f"{_human_size(used)}, {_line_count(text):,} lines"
    if used > ATTACH_FILE_INLINE_MAX:
        return (
            f"{ATTACH_NOT_INLINED}{what}, over the 64 KB a file goes inline; {ref}{lines_note}; {follow})",
            0,
            REFERENCE_OVER_FILE_LIMIT,
        )
    if used > room:
        return (
            f"{ATTACH_NOT_INLINED}{what}, past the 256 KB a message inlines; {ref}{lines_note}; {follow})",
            0,
            REFERENCE_OVER_MESSAGE_LIMIT,
        )
    enc = "" if encoding == "UTF-8" else f", {encoding}"
    return f"({ref}{lines_note}{enc})\n{text}", used, None


def _text_or_unreadable(
    kind: str,
    reference: str,
    span: tuple[float, ...],
    workspace: Path,
    room: int,
    given: str | None,
) -> tuple[str, int, str | None]:
    try:
        return _attachment_text(kind, reference, span, workspace, room, given)
    except OSError as exc:
        return (
            f"{ATTACH_NOT_INLINED}it could not be read, {exc.strerror or type(exc).__name__}; {reference}; {ATTACH_FOLLOW})",
            0,
            REFERENCE_UNREADABLE,
        )


def resolve_attachments(
    raw: object, workspace: Path, record_root: Path
) -> tuple[tuple[Any, ...], tuple[str, ...]]:
    if raw is None:
        return (), ()
    if not isinstance(raw, list):
        raise ValueError("attachments must be a list or absent")
    out: list[Any] = []
    room = ATTACH_MESSAGE_INLINE_MAX
    references: list[str] = []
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
        if given is not None and (kind not in ("lines", "folder") or not isinstance(given, str)):
            raise ValueError(
                f"attachments[{i}].text is a folder's listing or a line range's text, a string"
            )
        text = ""
        if kind in ("file", "lines", "folder", "image"):
            text, used, reason = _text_or_unreadable(kind, ref, span, workspace, room, given)
            room -= used
            if reason is not None:
                references.append(f"{kind}:{reason}")
        elif kind == "event":
            m = re.fullmatch(r"seq:(\d+)", ref)
            if m is None:
                raise ValueError(f"attachments[{i}].ref must be seq:<n> for an event")
            seq = int(m.group(1))
            entry = next((e for e in read_record(record_root) if e.get("seq") == seq), None)
            if entry is None:
                raise ValueError(f"the record has no event at seq {seq}")
            text = json.dumps(
                {"kind": entry.get("kind"), "payload": entry.get("payload")}, ensure_ascii=False
            )
        out.append(Attachment(kind=kind, label=label, ref=ref, span=span, text=text))
    return tuple(out), tuple(references)
