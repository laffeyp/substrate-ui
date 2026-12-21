# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An Input's attachments as the text a model reads or a reference line, and decoding any text."""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from enum import StrEnum
from pathlib import Path

from msgspec import Struct

from topologies.session.session_records.damage import damage_words
from topologies.session.events import Attachment
from topologies.session.workspace_access.folder import workspace_target
from substrate import CRCMismatchError, RecordGapError, read_record


class AttachmentKind(StrEnum):
    FILE = "file"
    FOLDER = "folder"
    LINES = "lines"
    IMAGE = "image"
    TIME_RANGE = "time_range"
    ELEMENT = "element"
    PLAN_ITEM = "plan_item"
    EVENT = "event"


ATTACHMENT_KINDS = tuple(kind.value for kind in AttachmentKind)
KINDS_WITH_A_GIVEN_TEXT = (AttachmentKind.LINES, AttachmentKind.FOLDER)

ATTACH_FILE_INLINE_MAX = 64 * 1024
ATTACH_MESSAGE_INLINE_MAX = 256 * 1024
ATTACH_READ_MAX = 2 * 1024 * 1024
ATTACH_FOLLOW = "read it with your file tools"
ATTACH_NOT_INLINED = "(not inlined: "
ATTACH_NOT_FOUND = "(not found when the message was sent: "
ATTACH_BINARY_SNIFF = 8 * 1024

_COUNTED_AT_ONCE = 1 << 20
_UTF8_MARK = b"\xef\xbb\xbf"
_UTF16_MARKS = (b"\xff\xfe", b"\xfe\xff")

type TextAndRoom = tuple[str, int | None]


class SentAttachment(Struct, frozen=True):
    kind: AttachmentKind
    label: str
    ref: str
    span: tuple[float, ...]
    given: str | None

    @property
    def place(self) -> str:
        if self.kind is AttachmentKind.LINES:
            return f"{self.ref}, {_span_note(self.span)}"
        return self.ref

    @property
    def follow(self) -> str:
        if self.kind is AttachmentKind.LINES:
            return "read them with your file tools"
        return ATTACH_FOLLOW


def decode_any(data: bytes) -> tuple[str, str] | None:
    if data.startswith(_UTF8_MARK):
        return data[3:].decode("utf-8", errors="replace"), "UTF-8"
    if data.startswith(_UTF16_MARKS):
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


def _is_binary(head: bytes) -> bool:
    return not head.startswith((_UTF8_MARK, *_UTF16_MARKS)) and b"\x00" in head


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


def _not_found(place: str) -> TextAndRoom:
    return f"{ATTACH_NOT_FOUND}{place})", None


def _by_reference(why: str, place: str, follow: str) -> TextAndRoom:
    return f"{ATTACH_NOT_INLINED}{why}; {place}; {follow})", None


def _image_by_reference(sent: SentAttachment, target: Path, head: bytes) -> TextAndRoom:
    found = _image_format(head)
    image = f"an image, {found}" if found else "an image"
    size = _human_size(target.stat().st_size)
    return _by_reference(f"{image}, {size}", sent.ref, ATTACH_FOLLOW)


def _head_of(target: Path) -> bytes:
    with target.open("rb") as file:
        return file.read(ATTACH_BINARY_SNIFF)


def _lines_on_disk(target: Path) -> int:
    with target.open("rb") as file:
        return sum(chunk.count(b"\n") for chunk in iter(lambda: file.read(_COUNTED_AT_ONCE), b""))


def _if_it_fits(sent: SentAttachment, text: str, room: int, what: str, opening: str) -> TextAndRoom:
    used = len(text.encode("utf-8"))
    measured = f"{_human_size(used)}, {_line_count(text):,} lines"
    if used > ATTACH_FILE_INLINE_MAX:
        why = f"{measured}, over the 64 KB {what} goes inline"
        return _by_reference(why, sent.place, sent.follow)
    if used > room:
        why = f"{measured}, past the 256 KB a message inlines"
        return _by_reference(why, sent.place, sent.follow)
    return f"({opening})\n{text}", used


def _text_on_disk(sent: SentAttachment, target: Path, head: bytes, room: int) -> TextAndRoom:
    size = target.stat().st_size
    binary = _by_reference(f"{_human_size(size)}, binary", sent.ref, ATTACH_FOLLOW)
    if _is_binary(head):
        return binary
    if size > ATTACH_READ_MAX:
        lines = "" if head.startswith(_UTF16_MARKS) else f", {_lines_on_disk(target):,} lines"
        why = f"{_human_size(size)}{lines}, over the 64 KB a file goes inline"
        return _by_reference(why, sent.place, sent.follow)
    decoded = decode_any(target.read_bytes())
    if decoded is None:
        return binary
    text, encoding = decoded
    if sent.kind is AttachmentKind.LINES:
        text = _slice_span(text, sent.span)
    opening = sent.place if encoding == "UTF-8" else f"{sent.place}, {encoding}"
    return _if_it_fits(sent, text, room, "a file", opening)


def _file_text(sent: SentAttachment, workspace: Path, room: int) -> TextAndRoom:
    target = workspace_target(workspace, sent.ref or ".")
    if not target.is_file():
        return _not_found(sent.place)
    head = _head_of(target)
    if _image_format(head) is not None:
        return _image_by_reference(sent, target, head)
    return _text_on_disk(sent, target, head, room)


def _image_text(sent: SentAttachment, workspace: Path, _room: int) -> TextAndRoom:
    target = workspace_target(workspace, sent.ref or ".")
    if not target.is_file():
        return _not_found(sent.place)
    return _image_by_reference(sent, target, _head_of(target))


def _lines_text(sent: SentAttachment, workspace: Path, room: int) -> TextAndRoom:
    target = workspace_target(workspace, sent.ref or ".")
    if sent.given is not None:
        return _if_it_fits(sent, sent.given, room, "a selection", sent.place)
    if not target.is_file():
        return _not_found(sent.place)
    return _text_on_disk(sent, target, _head_of(target), room)


def _folder_text(sent: SentAttachment, workspace: Path, room: int) -> TextAndRoom:
    target = workspace_target(workspace, sent.ref or ".")
    if not target.is_dir():
        return _not_found(f"{sent.ref}/")
    base = workspace.resolve(strict=True)
    shown = f"{target.relative_to(base) if target != base else '.'}/"
    follow = "list it with your file tools"
    if sent.given is None:
        return _by_reference("no listing was sent", shown, follow)
    size = len(sent.given.encode("utf-8"))
    if size > room:
        why = "a folder listing, past the 256 KB a message inlines"
        return _by_reference(why, shown, follow)
    return sent.given, size


def _no_text(_sent: SentAttachment, _workspace: Path, _room: int) -> TextAndRoom:
    return "", 0


WORKSPACE_TEXTS: dict[AttachmentKind, Callable[[SentAttachment, Path, int], TextAndRoom]] = {
    AttachmentKind.FILE: _file_text,
    AttachmentKind.FOLDER: _folder_text,
    AttachmentKind.LINES: _lines_text,
    AttachmentKind.IMAGE: _image_text,
    AttachmentKind.TIME_RANGE: _no_text,
    AttachmentKind.ELEMENT: _no_text,
    AttachmentKind.PLAN_ITEM: _no_text,
}


def _workspace_text(sent: SentAttachment, workspace: Path, room: int) -> TextAndRoom:
    try:
        return WORKSPACE_TEXTS[sent.kind](sent, workspace, room)
    except OSError as exc:
        why = f"it could not be read, {exc.strerror or type(exc).__name__}"
        return _by_reference(why, sent.ref, ATTACH_FOLLOW)


def _event_text(record_root: Path, reference: str, index: int) -> str:
    found = re.fullmatch(r"seq:(\d+)", reference)
    if found is None:
        raise ValueError(f"attachments[{index}].ref must be seq:<n> for an event")
    seq = int(found.group(1))
    try:
        entry = next((e for e in read_record(record_root) if e.get("seq") == seq), None)
    except (RecordGapError, CRCMismatchError) as exc:
        raise ValueError(damage_words(exc)) from exc
    if entry is None:
        raise ValueError(f"the record has no event at seq {seq}")
    return json.dumps(
        {"kind": entry.get("kind"), "payload": entry.get("payload")}, ensure_ascii=False
    )


def _is_line_range(span: tuple[float, ...]) -> bool:
    if any(x != int(x) for x in span):
        return False
    if len(span) == 2:
        return 1 <= span[0] <= span[1]
    if len(span) != 4:
        return False
    first_line, first_column, last_line, last_column = span
    return (
        1 <= first_line <= last_line
        and first_column >= 1
        and last_column >= 0
        and (first_line < last_line or first_column <= last_column + 1)
    )


def _sent_span(raw: object, kind: AttachmentKind, index: int) -> tuple[float, ...]:
    if not (
        isinstance(raw, list)
        and all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in raw)
    ):
        raise ValueError(f"attachments[{index}].span must be a list of numbers")
    span = tuple(float(x) for x in raw)
    if kind is AttachmentKind.LINES and not _is_line_range(span):
        raise ValueError(
            f"attachments[{index}].span must be [first, last] lines or "
            "[line, column, line, column], from 1"
        )
    return span


def _sent_text(raw: object, kind: AttachmentKind, index: int) -> str | None:
    if raw is None:
        return None
    if kind not in KINDS_WITH_A_GIVEN_TEXT or not isinstance(raw, str):
        raise ValueError(
            f"attachments[{index}].text is a folder's listing or a line range's text, a string"
        )
    return raw


def _sent_attachment(item: object, index: int) -> SentAttachment:
    if not isinstance(item, dict):
        raise ValueError(f"attachments[{index}] must be an object")
    if item.get("kind") not in ATTACHMENT_KINDS:
        raise ValueError(f"attachments[{index}].kind must be one of {', '.join(ATTACHMENT_KINDS)}")
    kind, label, ref = AttachmentKind(item["kind"]), item.get("label"), item.get("ref")
    if not isinstance(label, str) or not label:
        raise ValueError(f"attachments[{index}].label must be a non-empty string")
    if not isinstance(ref, str):
        raise ValueError(f"attachments[{index}].ref must be a string")
    span = _sent_span(item.get("span", []), kind, index)
    return SentAttachment(kind, label, ref, span, _sent_text(item.get("text"), kind, index))


def resolve_attachments(
    raw: object, workspace: Path, record_root: Path
) -> tuple[tuple[Attachment, ...], int]:
    if raw is None:
        return (), 0
    if not isinstance(raw, list):
        raise ValueError("attachments must be a list or absent")
    out: list[Attachment] = []
    room = ATTACH_MESSAGE_INLINE_MAX
    by_reference = 0
    for index, item in enumerate(raw):
        sent = _sent_attachment(item, index)
        text: str
        used: int | None
        if sent.kind is AttachmentKind.EVENT:
            text, used = _event_text(record_root, sent.ref, index), 0
        else:
            text, used = _workspace_text(sent, workspace, room)
        if used is None:
            by_reference += 1
        else:
            room -= used
        out.append(Attachment(sent.kind.value, sent.label, sent.ref, sent.span, text))
    return tuple(out), by_reference
