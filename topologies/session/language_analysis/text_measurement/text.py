# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""substrate-text-1: the split of one text into tokens, sentences and format counts.

The rules are in docs/language/substrate-text-1.md, and the output each one asks for is in
tests/fixtures/language/substrate-text-1.json.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Final

PREPROCESSING: Final = "substrate-text-1"


class _Block(StrEnum):
    NONE = ""
    PARAGRAPH = "paragraph"
    ITEM = "item"
    QUOTE = "quote"


class TokenKind(StrEnum):
    WORD = "word"
    CODE = "code"
    URL = "url"
    EMAIL = "email"


@dataclass(frozen=True, slots=True)
class Token:
    text: str
    kind: TokenKind


@dataclass(slots=True)
class FormatCounts:
    paragraphs: int = 0
    headings: int = 0
    list_items: int = 0
    table_rows: int = 0
    block_quotes: int = 0
    code_blocks: int = 0
    code_spans: int = 0
    bold_spans: int = 0
    em_dashes: int = 0
    exclamations: int = 0
    questions: int = 0
    urls: int = 0


@dataclass(frozen=True, slots=True)
class Parsed:
    tokens: tuple[Token, ...]
    sentences: tuple[tuple[Token, ...], ...]
    units: tuple[tuple[Token, ...], ...]
    format: FormatCounts = field(default_factory=FormatCounts)


_FOLD: Final = str.maketrans(
    {"’": "'", "ʼ": "'", "＇": "'", "‐": "-", "‑": "-", " ": " ", " ": " "}
)
ABBREVIATIONS: Final = frozenset(
    {"mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "cf", "e.g", "i.e", "fig", "approx"}
)

_FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})")
_HEADING = re.compile(r"^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$")
_CLOSING_HASHES = re.compile(r"(?:^|[ \t]+)#+[ \t]*$")
_TABLE = re.compile(r"^ {0,3}\|")
_DELIMITER_ROW = re.compile(r"^[\s|:-]*-[\s|:-]*$")
_BREAK = re.compile(r"^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$")
_ITEM = re.compile(r"^\s*(?:[-*+]|\d{1,9}[.)])[ \t]+(.*)$")
_QUOTE = re.compile(r"^ {0,3}> ?(.*)$")
_LINK = re.compile(r"!?\[([^\]]*)\]\([^)\s]*(?:\s+\"[^\"]*\")?\)")
_AUTOLINK = re.compile(r"<((?:https?://|www\.)[^>\s]+)>")
_URL = re.compile(r"(?:https?://|www\.)\S+")
_URL_TAIL = ".,;:!?)]'\""
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_BOLD = re.compile(r"\*\*(?=\S)(.+?)(?<=\S)\*\*|__(?=\S)(.+?)(?<=\S)__")
_CODE_SPAN = re.compile(r"(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)", re.DOTALL)
_UNDERSCORES = re.compile(r"_+")
_TERMINAL = re.compile(r"([.!?…]+)([)\]\"'”’»*_]*)(?=\s|$)")

_PUA_BASE: Final = 0xE000


def _is_word_char(ch: str) -> bool:
    return ch.isalnum() or ch == "_" or (not ch.isascii() and unicodedata.category(ch)[0] == "M")


def _joins_a_word(text: str, at: int) -> bool:
    if at + 1 >= len(text) or not _is_word_char(text[at + 1]):
        return False
    mark = text[at]
    return mark in "'-." or (mark == "," and text[at - 1].isdigit() and text[at + 1].isdigit())


def _word_end(text: str, start: int) -> int:
    end = start + 1
    while end < len(text):
        if _is_word_char(text[end]):
            end += 1
        elif _joins_a_word(text, end):
            end += 2
        else:
            break
    return end


class _Inline:
    def __init__(self, counts: FormatCounts) -> None:
        self._counts = counts
        self._held: list[Token] = []

    def prepare(self, raw: str) -> str:
        text = _CODE_SPAN.sub(self._hold_code, raw)
        text = _LINK.sub(lambda link: link.group(1), text)
        text = _AUTOLINK.sub(lambda link: self._hold_url(link.group(1)), text)
        text = _URL.sub(self._hold_bare_url, text)
        text = _EMAIL.sub(lambda email: self._hold(Token(email.group(), TokenKind.EMAIL)), text)
        text = self._without_emphasis(text)
        self._counts.em_dashes += text.count("—")
        self._counts.exclamations += text.count("!")
        return text.translate(_FOLD)

    def tokens(self, prepared: str) -> list[Token]:
        found: list[Token] = []
        at = 0
        while at < len(prepared):
            place = ord(prepared[at]) - _PUA_BASE
            end = at + 1
            if 0 <= place < len(self._held):
                found.append(self._held[place])
            elif _is_word_char(prepared[at]):
                end = _word_end(prepared, at)
                found.append(Token(prepared[at:end].casefold(), TokenKind.WORD))
            at = end
        return found

    def sentences(self, prepared: str) -> list[list[Token]]:
        found: list[list[Token]] = []
        start = 0
        for terminal in _TERMINAL.finditer(prepared):
            if self._is_after_an_abbreviation(prepared[start : terminal.start()], terminal):
                continue
            if "?" in terminal.group(1):
                self._counts.questions += 1
            found.append(self.tokens(prepared[start : terminal.end()]))
            start = terminal.end()
        found.append(self.tokens(prepared[start:]))
        return [sentence for sentence in found if sentence]

    def _is_after_an_abbreviation(self, before: str, terminal: re.Match[str]) -> bool:
        if terminal.group(1) != "." or not before or not _is_word_char(before[-1]):
            return False
        last = self.tokens(before.rsplit(None, 1)[-1])[-1]
        if last.kind is not TokenKind.WORD:
            return False
        return last.text in ABBREVIATIONS or (len(last.text) == 1 and last.text.isalpha())

    def _hold(self, token: Token) -> str:
        self._held.append(token)
        return chr(_PUA_BASE + len(self._held) - 1)

    def _hold_code(self, span: re.Match[str]) -> str:
        self._counts.code_spans += 1
        return self._hold(Token(f"`{span.group(2).strip()}`", TokenKind.CODE))

    def _hold_url(self, url: str) -> str:
        self._counts.urls += 1
        return self._hold(Token(url, TokenKind.URL))

    def _hold_bare_url(self, found: re.Match[str]) -> str:
        url = found.group().rstrip(_URL_TAIL)
        return self._hold_url(url) + found.group()[len(url) :]

    def _without_emphasis(self, text: str) -> str:
        self._counts.bold_spans += len(_BOLD.findall(text))
        text = text.replace("*", "").replace("~~", "")

        def inside_a_word(run: re.Match[str]) -> str:
            before = text[run.start() - 1] if run.start() > 0 else " "
            after = text[run.end()] if run.end() < len(text) else " "
            return run.group() if _is_word_char(before) and _is_word_char(after) else ""

        return _UNDERSCORES.sub(inside_a_word, text)


class _BlockReader:
    def __init__(self) -> None:
        self._counts = FormatCounts()
        self._inline = _Inline(self._counts)
        self._tokens: list[Token] = []
        self._sentences: list[tuple[Token, ...]] = []
        self._units: list[tuple[Token, ...]] = []
        self._kind = _Block.NONE
        self._lines: list[str] = []
        self._closing_fence: re.Pattern[str] | None = None
        self._forms: tuple[tuple[re.Pattern[str], Callable[[re.Match[str]], None]], ...] = (
            (_FENCE, self._open_fence),
            (_HEADING, self._take_heading),
            (_TABLE, self._take_table_row),
            (_BREAK, self._take_break),
            (_ITEM, self._take_item),
            (_QUOTE, self._take_quote),
        )

    def read(self, line: str) -> None:
        if self._closing_fence is not None:
            if self._closing_fence.match(line):
                self._closing_fence = None
            return
        if not line.strip():
            self._end_block()
            return
        for form, take in self._forms:
            found = form.match(line)
            if found is not None:
                take(found)
                return
        self._take_prose(line)

    def parsed(self) -> Parsed:
        self._end_block()
        return Parsed(tuple(self._tokens), tuple(self._sentences), tuple(self._units), self._counts)

    def _open_fence(self, fence: re.Match[str]) -> None:
        self._end_block()
        self._counts.code_blocks += 1
        marks = fence.group(1)
        self._closing_fence = re.compile(rf"^ {{0,3}}{re.escape(marks[0])}{{{len(marks)},}}[ \t]*$")

    def _take_heading(self, heading: re.Match[str]) -> None:
        self._end_block()
        self._counts.headings += 1
        self._add_unit(_CLOSING_HASHES.sub("", heading.group(2) or ""))

    def _take_table_row(self, row: re.Match[str]) -> None:
        self._end_block()
        line = row.string
        if _DELIMITER_ROW.match(line):
            return
        self._counts.table_rows += 1
        for cell in line.strip().strip("|").split("|"):
            self._add_unit(cell)

    def _take_break(self, _rule: re.Match[str]) -> None:
        self._end_block()

    def _take_item(self, item: re.Match[str]) -> None:
        self._start_block(_Block.ITEM, item.group(1))
        self._counts.list_items += 1

    def _take_quote(self, quote: re.Match[str]) -> None:
        if self._kind is _Block.QUOTE:
            self._lines.append(quote.group(1))
            return
        self._start_block(_Block.QUOTE, quote.group(1))
        self._counts.block_quotes += 1

    def _take_prose(self, line: str) -> None:
        if self._kind is not _Block.NONE:
            self._lines.append(line)
            return
        self._start_block(_Block.PARAGRAPH, line)
        self._counts.paragraphs += 1

    def _start_block(self, kind: _Block, first_line: str) -> None:
        self._end_block()
        self._kind, self._lines = kind, [first_line]

    def _end_block(self) -> None:
        segment: list[str] = []
        for line in self._lines:
            ends_hard = line.endswith(("  ", "\\"))
            segment.append(line.rstrip(" \\") if ends_hard else line.strip())
            if ends_hard:
                self._add_sentences(" ".join(segment))
                segment = []
        if segment:
            self._add_sentences(" ".join(segment))
        self._kind, self._lines = _Block.NONE, []

    def _add_unit(self, raw: str) -> None:
        unit = tuple(self._inline.tokens(self._inline.prepare(raw)))
        if unit:
            self._tokens.extend(unit)
            self._units.append(unit)

    def _add_sentences(self, raw: str) -> None:
        for sentence in map(tuple, self._inline.sentences(self._inline.prepare(raw))):
            self._tokens.extend(sentence)
            self._units.append(sentence)
            self._sentences.append(sentence)


def parse(text: str) -> Parsed:
    reader = _BlockReader()
    unified = unicodedata.normalize("NFC", text).replace("\r\n", "\n").replace("\r", "\n")
    for line in unified.split("\n"):
        reader.read(line)
    return reader.parsed()


def words(parsed: Parsed) -> list[str]:
    return [t.text for t in parsed.tokens if t.kind is TokenKind.WORD]
