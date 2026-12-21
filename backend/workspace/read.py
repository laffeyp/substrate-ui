# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Reading a workspace file whole, by bytes, or by lines."""

from __future__ import annotations

import base64
import codecs
import hashlib
import threading
from pathlib import Path
from typing import BinaryIO, NotRequired, TypedDict

from msgspec import Struct

from backend.text_forms import FILE_ENCODINGS, line_endings
from topologies.session.session_inputs.attachments import decode_any
from topologies.session.workspace_access.folder import workspace_target

WORKSPACE_BYTES_MAX = 256 * 1024
LINES_STEP = 1024
LINES_MAX = 2000
LINE_PIECE = 64 * 1024
_LINE_BLOCK = 1 << 20
_LINE_INDEX_KEEP = 8
_BOM = b"\xef\xbb\xbf"

FileText = TypedDict(
    "FileText",
    {
        "path": str,
        "size": int,
        "modified": float,
        "sha256": str,
        "encoding": str,
        "line_endings": str | None,
        "text": str | None,
        "read_only": bool,
    },
)
FileBytes = TypedDict("FileBytes", {"size": int, "offset": int, "length": int, "data": str})
FileLine = TypedDict("FileLine", {"text": str, "more": int, "rest": NotRequired[int]})
FileLines = TypedDict(
    "FileLines",
    {
        "size": int,
        "encoding": str,
        "codec": str,
        "total": int,
        "from": int,
        "lines": list[FileLine],
    },
)


def file_sha256(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def _file_in(root: Path, rel: str) -> Path:
    target = workspace_target(root, rel)
    if not target.is_file():
        raise FileNotFoundError(f"{rel!r} is not a file in the workspace")
    return target


def workspace_read(root: Path, rel: str, *, as_latin1: bool = False) -> FileText:
    target = _file_in(root, rel)
    facts = target.stat()
    read: FileText = {
        "path": str(target.relative_to(root.resolve(strict=True))),
        "size": facts.st_size,
        "modified": facts.st_mtime,
        "sha256": file_sha256(target),
        "encoding": "binary",
        "line_endings": None,
        "text": None,
        "read_only": False,
    }
    data = target.read_bytes()
    decoded = decode_any(data)
    if decoded is not None:
        text, name = decoded
        encoding = FILE_ENCODINGS[name, data.startswith(_BOM)]
        return {**read, "encoding": encoding, "line_endings": line_endings(text), "text": text}
    if as_latin1:
        return {**read, "text": data.decode("latin-1")}
    return {**read, "read_only": True}


def workspace_bytes(root: Path, rel: str, offset: int, length: int) -> FileBytes:
    target = _file_in(root, rel)
    if offset < 0 or length < 0:
        raise ValueError("offset and length must not be negative")
    size = target.stat().st_size
    with target.open("rb") as file:
        file.seek(min(offset, size))
        data = file.read(min(length, WORKSPACE_BYTES_MAX))
    return {
        "size": size,
        "offset": offset,
        "length": len(data),
        "data": base64.b64encode(data).decode("ascii"),
    }


class _Encoding(Struct, frozen=True):
    name: str
    codec: str
    start: int
    newline: bytes


_UTF8 = _Encoding("utf-8", "utf-8", 0, b"\n")
_LATIN1 = _Encoding("latin-1", "latin-1", 0, b"\n")
_MARKED_ENCODINGS = {
    _BOM: _Encoding("utf-8-bom", "utf-8", 3, b"\n"),
    b"\xff\xfe": _Encoding("utf-16", "utf-16-le", 2, b"\n\x00"),
    b"\xfe\xff": _Encoding("utf-16", "utf-16-be", 2, b"\x00\n"),
}


def _opening_encoding(head: bytes) -> _Encoding:
    marked = (encoding for mark, encoding in _MARKED_ENCODINGS.items() if head.startswith(mark))
    return next(marked, _UTF8)


def _find_break(data: bytes, newline: bytes, start: int = 0) -> int:
    place = data.find(newline, start)
    while place > 0 and place % len(newline):
        place = data.find(newline, place + 1)
    return place


class _BreakCount:
    def __init__(self, encoding: _Encoding) -> None:
        self._newline = encoding.newline
        self.total = 0
        self.marks = [encoding.start]

    def add(self, data: bytes, at: int) -> None:
        if len(self._newline) == 1:
            inside = data.count(self._newline)
            if self.total % LINES_STEP + inside < LINES_STEP:
                self.total += inside
                return
        place = _find_break(data, self._newline)
        while place >= 0:
            after = place + len(self._newline)
            self.total += 1
            if self.total % LINES_STEP == 0:
                self.marks.append(at + after)
            place = _find_break(data, self._newline, after)


class _Utf8Check:
    def __init__(self) -> None:
        self._decoder = codecs.getincrementaldecoder("utf-8")()
        self.holds = True

    def add(self, block: bytes, *, final: bool = False) -> None:
        if not self.holds:
            return
        try:
            self._decoder.decode(block, final=final)
        except UnicodeDecodeError:
            self.holds = False


class _LineIndex(Struct, frozen=True):
    encoding: _Encoding
    lines: int
    marks: tuple[int, ...]


def _scan_lines(target: Path) -> _LineIndex:
    with target.open("rb") as file:
        encoding = _opening_encoding(file.read(3))
        file.seek(encoding.start)
        breaks, utf8 = _BreakCount(encoding), _Utf8Check()
        at, carried = encoding.start, b""
        while block := file.read(_LINE_BLOCK):
            if encoding is _UTF8:
                utf8.add(block)
            data = carried + block
            whole = len(data) - len(data) % len(encoding.newline)
            breaks.add(data[:whole], at)
            at, carried = at + whole, data[whole:]
    utf8.add(b"", final=True)
    return _LineIndex(encoding if utf8.holds else _LATIN1, breaks.total + 1, tuple(breaks.marks))


class LineIndexes:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._kept: dict[tuple[str, int, int], _LineIndex] = {}
        self.scans = 0

    def index_of(self, target: Path) -> _LineIndex:
        facts = target.stat()
        key = (str(target), facts.st_size, facts.st_mtime_ns)
        with self._lock:
            if key not in self._kept:
                self._kept[key] = _scan_lines(target)
                self.scans += 1
            while len(self._kept) > _LINE_INDEX_KEEP:
                del self._kept[next(iter(self._kept))]
            return self._kept[key]


LINE_INDEXES = LineIndexes()


def _read_byte_line(file: BinaryIO) -> tuple[bytes, int]:
    piece = file.readline(LINE_PIECE)
    if piece.endswith(b"\n"):
        return piece[:-1], 0
    more = 0
    while len(piece) == LINE_PIECE and (rest := file.readline(_LINE_BLOCK)):
        if rest.endswith(b"\n"):
            return piece, more + len(rest) - 1
        more += len(rest)
    return piece, more


def _read_wide_line(file: BinaryIO, newline: bytes) -> tuple[bytes, int]:
    kept, more = bytearray(), 0
    while True:
        at = file.tell()
        chunk = file.read(LINE_PIECE)
        end = _find_break(chunk, newline)
        taken = chunk if end < 0 else chunk[:end]
        room = LINE_PIECE - len(kept)
        kept += taken[:room]
        more += max(0, len(taken) - room)
        if end >= 0:
            file.seek(at + end + len(newline))
            return bytes(kept), more
        if len(chunk) < LINE_PIECE:
            return bytes(kept), more


def _read_line(file: BinaryIO, newline: bytes) -> tuple[bytes, int]:
    return _read_byte_line(file) if len(newline) == 1 else _read_wide_line(file, newline)


def _utf8_width(lead: int) -> int:
    if lead < 0x80:
        return 1
    if 0xC0 <= lead < 0xE0:
        return 2
    return 3 if lead < 0xF0 else 4


def _whole_utf8(piece: bytes) -> int:
    last = len(piece) - 1
    while last >= 0 and len(piece) - last <= 4 and piece[last] & 0xC0 == 0x80:
        last -= 1
    is_cut = last >= 0 and len(piece) - last < _utf8_width(piece[last])
    return last if is_cut else len(piece)


def _whole_characters(piece: bytes, codec: str) -> int:
    if codec == "utf-8":
        return _whole_utf8(piece)
    decoder = codecs.getincrementaldecoder(codec)(errors="replace")
    decoder.decode(piece)
    cut_character, _state = decoder.getstate()
    return len(piece) - len(cut_character)


def _file_line(file: BinaryIO, encoding: _Encoding) -> FileLine:
    at = file.tell()
    piece, more = _read_line(file, encoding.newline)
    if not more:
        whole = piece.decode(encoding.codec, errors="replace")
        return {"text": whole.removesuffix("\r"), "more": 0}
    kept = _whole_characters(piece, encoding.codec)
    text = piece[:kept].decode(encoding.codec, errors="replace")
    return {"text": text, "more": more + len(piece) - kept, "rest": at + kept}


def workspace_lines(root: Path, rel: str, first: int, count: int) -> FileLines:
    target = _file_in(root, rel)
    if first < 0 or count < 0:
        raise ValueError("from and count must not be negative")
    index = LINE_INDEXES.index_of(target)
    first = min(first, index.lines)
    wanted = min(count, LINES_MAX, index.lines - first)
    lines: list[FileLine] = []
    if wanted:
        with target.open("rb") as file:
            file.seek(index.marks[first // LINES_STEP])
            for _ in range(first % LINES_STEP):
                _read_line(file, index.encoding.newline)
            lines = [_file_line(file, index.encoding) for _ in range(wanted)]
    return {
        "size": target.stat().st_size,
        "encoding": index.encoding.name,
        "codec": index.encoding.codec,
        "total": index.lines,
        "from": first,
        "lines": lines,
    }
