# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""How the file routes decode and encode text: the encodings, their names and the line endings."""

from __future__ import annotations

from signals_gen import FileReadEncoding, FileWrittenEncoding


def _line_endings(text: str) -> str | None:
    """`lf`, `crlf`, `mixed`, or None for a text with no line break."""
    crlf = text.count("\r\n")
    lf = text.count("\n") - crlf
    if not crlf and not lf:
        return None
    return "mixed" if crlf and lf else "crlf" if crlf else "lf"


# The encodings a save writes in.
WRITE_CODECS = ("utf-8", "utf-8-bom", "utf-16", "latin-1")


def _written_encoding(encoding: str, data: bytes) -> FileWrittenEncoding:
    """FILE_WRITTEN's name for a save: `bytes` for a Latin-1 save of a file that is not text (a NUL
    byte in its first 8 KB, before the save or, for a new file, after it)."""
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


def _decode_as(data: bytes, encoding: str) -> str:
    """`data` read in `encoding`; a UTF-8 mark or a UTF-16 mark is not part of the text."""
    if encoding == "utf-8-bom":
        return data.decode("utf-8-sig")
    if encoding == "utf-16":
        return data.decode("utf-16")
    return data.decode(encoding)


def _encode_as(text: str, encoding: str, old: bytes) -> bytes:
    """`text` written in `encoding`: UTF-8 with its mark; UTF-16 with its mark in the old file's byte order
    (little-endian for a new file); Latin-1 one byte a character, so a file that is not text saves byte
    for byte. A character the encoding cannot hold raises UnicodeEncodeError."""
    if encoding == "utf-8-bom":
        return b"\xef\xbb\xbf" + text.encode("utf-8")
    if encoding == "utf-16":
        if old.startswith(b"\xfe\xff"):
            return b"\xfe\xff" + text.encode("utf-16-be")
        return b"\xff\xfe" + text.encode("utf-16-le")
    return text.encode(encoding)


# The file API's encoding as FILE_READ names it.
FILE_READ_ENCODING = {
    "utf-8": FileReadEncoding.UTF8,
    "utf-8-bom": FileReadEncoding.UTF8_BOM,
    "utf-16": FileReadEncoding.UTF16,
    "latin-1": FileReadEncoding.LATIN1,
    "binary": FileReadEncoding.BINARY,
}

# `_decode_any`'s name and whether the bytes open with UTF-8's mark, to the file API's encoding.
FILE_ENCODINGS = {
    ("UTF-8", False): "utf-8",
    ("UTF-8", True): "utf-8-bom",
    ("UTF-16", False): "utf-16",
    ("UTF-16", True): "utf-16",
    ("Latin-1", False): "latin-1",
    ("Latin-1", True): "latin-1",
}


ATTACH_BINARY_SNIFF = 8 * 1024


def _decode_any(data: bytes) -> tuple[str, str] | None:
    """`data` as text with its encoding's name, or None for binary, by ripgrep's rule.

    A byte-order mark names the encoding; without one, a NUL byte in the first 8 KB means binary;
    otherwise UTF-8, and bytes that are not UTF-8 decode one for one as Latin-1, which reads every
    byte."""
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
