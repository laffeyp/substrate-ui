# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""How the file routes decode and encode text: the encodings, their names and the line endings."""

from __future__ import annotations

from signals_gen import FileReadEncoding, FileWrittenEncoding


def line_endings(text: str) -> str | None:
    crlf = text.count("\r\n")
    lf = text.count("\n") - crlf
    if not crlf and not lf:
        return None
    return "mixed" if crlf and lf else "crlf" if crlf else "lf"


WRITE_CODECS = ("utf-8", "utf-8-bom", "utf-16", "latin-1")


def written_encoding(encoding: str, data: bytes) -> FileWrittenEncoding:
    if encoding == "latin-1":
        return (
            FileWrittenEncoding.BYTES
            if b"\x00" in data[:ATTACH_BINARY_SNIFF]
            else FileWrittenEncoding.LATIN1
        )
    return {
        "utf-8": FileWrittenEncoding.UTF8,
        "utf-8-bom": FileWrittenEncoding.UTF8_BOM,
        "utf-16": FileWrittenEncoding.UTF16,
    }[encoding]


def decode_as(data: bytes, encoding: str) -> str:
    if encoding == "utf-8-bom":
        return data.decode("utf-8-sig")
    if encoding == "utf-16":
        return data.decode("utf-16")
    return data.decode(encoding)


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


ATTACH_BINARY_SNIFF = 8 * 1024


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
