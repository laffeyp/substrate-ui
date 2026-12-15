# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Reading a workspace file whole, by bytes, or by lines."""

from __future__ import annotations

import codecs
import hashlib
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from daemon.text_forms import FILE_ENCODINGS, line_endings
from topologies.session.session_inputs.attachments import decode_any
from topologies.session.workspace_access.folder import workspace_target


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


class WorkspaceConflictError(ValueError):
    pass


def workspace_read(root: Path, rel: str, as_latin1: bool = False) -> dict[str, object]:
    target = workspace_target(root, rel)
    if not target.is_file():
        raise FileNotFoundError(f"{rel!r} is not a file in the workspace")
    st = target.stat()
    base = root.resolve(strict=True)
    out: dict[str, object] = {
        "path": str(target.relative_to(base)),
        "size": st.st_size,
        "modified": st.st_mtime,
        "sha256": file_sha256(target),
        "encoding": None,
        "line_endings": None,
        "text": None,
        "read_only": False,
    }
    data = target.read_bytes()
    decoded = decode_any(data)
    if decoded is None:
        if as_latin1:
            out.update(encoding="binary", text=data.decode("latin-1"), read_only=False)
        else:
            out.update(encoding="binary", read_only=True)
        return out
    text, name = decoded
    encoding = FILE_ENCODINGS[name, data.startswith(b"\xef\xbb\xbf")]
    out.update(
        encoding=encoding,
        line_endings=line_endings(text),
        text=text,
        read_only=False,
    )
    return out


WORKSPACE_BYTES_MAX = 256 * 1024


def workspace_bytes(root: Path, rel: str, offset: int, length: int) -> dict[str, object]:
    import base64

    target = workspace_target(root, rel)
    if not target.is_file():
        raise FileNotFoundError(f"{rel!r} is not a file in the workspace")
    if offset < 0 or length < 0:
        raise ValueError("offset and length must not be negative")
    size = target.stat().st_size
    with target.open("rb") as fh:
        fh.seek(min(offset, size))
        data = fh.read(min(length, WORKSPACE_BYTES_MAX))
    return {
        "size": size,
        "offset": offset,
        "length": len(data),
        "data": base64.b64encode(data).decode("ascii"),
    }


LINES_STEP = 1024
LINES_MAX = 2000
LINE_PIECE = 64 * 1024
_LINE_BLOCK = 1 << 20
_LINE_INDEXES: dict[tuple[str, int, int], _LineIndex] = {}
_LINE_INDEX_LOCK = threading.Lock()
_LINE_INDEX_KEEP = 8
line_index_scans = 0


@dataclass(frozen=True)
class _LineIndex:
    encoding: str
    codec: str
    start: int
    newline: bytes
    lines: int
    marks: tuple[int, ...]


def _aligned_find(data: bytes, nl: bytes, at: int = 0) -> int:
    i = data.find(nl, at)
    while i >= 0 and i % 2:
        i = data.find(nl, i + 1)
    return i


def _scan_lines(target: Path) -> _LineIndex:
    global line_index_scans
    line_index_scans += 1
    with target.open("rb") as fh:
        head = fh.read(3)
    if head.startswith(b"\xef\xbb\xbf"):
        start, nl, codec, name = 3, b"\n", "utf-8", "utf-8-bom"
    elif head.startswith(b"\xff\xfe"):
        start, nl, codec, name = 2, b"\n\x00", "utf-16-le", "utf-16"
    elif head.startswith(b"\xfe\xff"):
        start, nl, codec, name = 2, b"\x00\n", "utf-16-be", "utf-16"
    else:
        start, nl, codec, name = 0, b"\n", "utf-8", "utf-8"
    check = codecs.getincrementaldecoder("utf-8")() if name == "utf-8" else None
    valid = True
    breaks = 0
    marks = [start]
    with target.open("rb") as fh:
        fh.seek(start)
        pos, carry = start, b""
        while True:
            block = fh.read(_LINE_BLOCK)
            if not block:
                break
            if check is not None and valid:
                try:
                    check.decode(block)
                except UnicodeDecodeError:
                    valid = False
            if len(nl) == 1:
                n = block.count(nl)
                if (breaks + n) // LINES_STEP == breaks // LINES_STEP:
                    breaks += n
                else:
                    i = block.find(nl)
                    while i >= 0:
                        breaks += 1
                        if breaks % LINES_STEP == 0:
                            marks.append(pos + i + 1)
                        i = block.find(nl, i + 1)
                pos += len(block)
                continue
            data, base = carry + block, pos - len(carry)
            even = len(data) - len(data) % 2
            i = _aligned_find(data[:even], nl)
            while i >= 0:
                breaks += 1
                if breaks % LINES_STEP == 0:
                    marks.append(base + i + 2)
                i = _aligned_find(data[:even], nl, i + 2)
            carry = data[even:]
            pos += len(block)
    if check is not None and valid:
        try:
            check.decode(b"", final=True)
        except UnicodeDecodeError:
            valid = False
    if not valid:
        codec, name = "latin-1", "latin-1"
    return _LineIndex(name, codec, start, nl, breaks + 1, tuple(marks))


def _line_index(target: Path) -> _LineIndex:
    st = target.stat()
    key = (str(target), st.st_size, st.st_mtime_ns)
    with _LINE_INDEX_LOCK:
        found = _LINE_INDEXES.get(key)
        if found is None:
            found = _scan_lines(target)
            _LINE_INDEXES[key] = found
            while len(_LINE_INDEXES) > _LINE_INDEX_KEEP:
                del _LINE_INDEXES[next(iter(_LINE_INDEXES))]
        return found


def _read_line(fh: Any, nl: bytes) -> tuple[bytes, int]:
    if len(nl) == 1:
        piece = fh.readline(LINE_PIECE)
        if piece.endswith(nl):
            return piece[:-1], 0
        if len(piece) < LINE_PIECE:
            return piece, 0
        more = 0
        while True:
            chunk = fh.readline(_LINE_BLOCK)
            if not chunk:
                return piece, more
            if chunk.endswith(nl):
                return piece, more + len(chunk) - 1
            more += len(chunk)
    got, more = bytearray(), 0
    while True:
        here = fh.tell()
        chunk = fh.read(LINE_PIECE)
        i = _aligned_find(chunk, nl)
        take = chunk if i < 0 else chunk[:i]
        room = LINE_PIECE - len(got)
        got += take[:room]
        more += max(0, len(take) - room)
        if i >= 0:
            fh.seek(here + i + len(nl))
            return bytes(got), more
        if len(chunk) < LINE_PIECE:
            return bytes(got), more


def _whole_characters(piece: bytes, codec: str) -> int:
    if codec == "utf-8":
        j = len(piece) - 1
        while j >= 0 and len(piece) - j <= 4 and piece[j] & 0xC0 == 0x80:
            j -= 1
        if j < 0:
            return len(piece)
        lead = piece[j]
        need = 1 if lead < 0x80 else 2 if 0xC0 <= lead < 0xE0 else 3 if lead < 0xF0 else 4
        return j if len(piece) - j < need else len(piece)
    if codec.startswith("utf-16"):
        n = len(piece) - len(piece) % 2
        if n < 2:
            return n
        high = piece[n - 1] if codec == "utf-16-le" else piece[n - 2]
        return n - 2 if 0xD8 <= high <= 0xDB else n
    return len(piece)


def workspace_lines(root: Path, rel: str, first: int, count: int) -> dict[str, object]:
    target = workspace_target(root, rel)
    if not target.is_file():
        raise FileNotFoundError(f"{rel!r} is not a file in the workspace")
    if first < 0 or count < 0:
        raise ValueError("from and count must not be negative")
    idx = _line_index(target)
    first = min(first, idx.lines)
    end = min(idx.lines, first + min(count, LINES_MAX))
    lines: list[dict[str, object]] = []
    if end > first:
        with target.open("rb") as fh:
            fh.seek(idx.marks[first // LINES_STEP])
            for _ in range(first % LINES_STEP):
                _read_line(fh, idx.newline)
            for _ in range(end - first):
                at = fh.tell()
                piece, more = _read_line(fh, idx.newline)
                if not more:
                    text = piece.decode(idx.codec, errors="replace")
                    lines.append({"text": text[:-1] if text.endswith("\r") else text, "more": 0})
                    continue
                kept = _whole_characters(piece, idx.codec)
                more += len(piece) - kept
                text = piece[:kept].decode(idx.codec, errors="replace")
                lines.append({"text": text, "more": more, "rest": at + kept})
    return {
        "size": target.stat().st_size,
        "encoding": idx.encoding,
        "codec": idx.codec,
        "total": idx.lines,
        "from": first,
        "lines": lines,
    }
