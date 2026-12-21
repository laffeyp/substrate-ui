# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""How the file routes decode and encode text: the encodings, their names and the line endings."""

from __future__ import annotations

from topologies.session.session_inputs.attachments import ATTACH_BINARY_SNIFF
from signals_gen import FileReadEncoding, FileWrittenEncoding


WRITE_CODECS = ("utf-8", "utf-8-bom", "utf-16", "latin-1")

_PYTHON_CODECS = {"utf-8-bom": "utf-8-sig"}

_WRITTEN_ENCODINGS = {
    "utf-8": FileWrittenEncoding.UTF8,
    "utf-8-bom": FileWrittenEncoding.UTF8_BOM,
    "utf-16": FileWrittenEncoding.UTF16,
    "latin-1": FileWrittenEncoding.LATIN1,
}


def line_endings(text: str) -> str | None:
    crlf = text.count("\r\n")
    lf = text.count("\n") - crlf
    if crlf and lf:
        return "mixed"
    if crlf:
        return "crlf"
    return "lf" if lf else None


def written_encoding(encoding: str, data: bytes) -> FileWrittenEncoding:
    if encoding == "latin-1" and b"\x00" in data[:ATTACH_BINARY_SNIFF]:
        return FileWrittenEncoding.BYTES
    return _WRITTEN_ENCODINGS[encoding]


def decode_as(data: bytes, encoding: str) -> str:
    return data.decode(_PYTHON_CODECS.get(encoding, encoding))


def encode_as(text: str, encoding: str, old: bytes) -> bytes:
    if encoding == "utf-8-bom":
        return b"\xef\xbb\xbf" + text.encode("utf-8")
    if encoding == "utf-16":
        if old.startswith(b"\xfe\xff"):
            return b"\xfe\xff" + text.encode("utf-16-be")
        return b"\xff\xfe" + text.encode("utf-16-le")
    return text.encode(encoding)


FILE_READ_ENCODING = {
    "utf-8": FileReadEncoding.UTF8,
    "utf-8-bom": FileReadEncoding.UTF8_BOM,
    "utf-16": FileReadEncoding.UTF16,
    "latin-1": FileReadEncoding.LATIN1,
    "binary": FileReadEncoding.BINARY,
}

FILE_ENCODINGS = {
    ("UTF-8", False): "utf-8",
    ("UTF-8", True): "utf-8-bom",
    ("UTF-16", False): "utf-16",
    ("UTF-16", True): "utf-16",
    ("Latin-1", False): "latin-1",
    ("Latin-1", True): "latin-1",
}
