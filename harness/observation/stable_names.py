# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Stable names for what changes between two runs of one program: ids by order of first sight,
times, ports, process ids and the folders a run was given, so two runs print the same."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

ID_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("run", re.compile(r"\bs_topo_[0-9a-f]{20}\b")),
    ("session", re.compile(r"\bs_(?:[a-z]+_)*[0-9a-f]{12,24}\b")),
    ("pair", re.compile(r"(?<=pair-)[0-9a-f]{8}\b")),
    ("run", re.compile(r"\br_[0-9a-f]{12}\b")),
    ("task", re.compile(r"\bbg_[0-9a-f]{8}\b")),
    ("ulid", re.compile(r"\b01[0-9A-HJKMNP-TV-Z]{24}\b")),
    ("hash", re.compile(r"\b[0-9a-f]{16}\b")),
)
MOMENT = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?")
DIGEST = re.compile(r"\b(?:[0-9a-f]{64}|[0-9a-f]{12})\b")
COMMIT = re.compile(r"\b[0-9a-f]{40}\b")
DAY = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
PORT_IN_TEXT = re.compile(r"(127\.0\.0\.1:|port=)\d+")
DURATION_IN_TEXT = re.compile(r"\b\d+(\.\d+)?\s?(ms|s)\b")
CALL_SITE_LINE = re.compile(r":\d+$")
PROCESS_ID_IN_TEXT = re.compile(r"\b(pid|PID|process) \d+")
TIME_KEYS = frozenset(
    {"t", "wall", "created_at", "updated_at", "started_at", "ended_at", "timestamp", "ts"}
)
PORT_KEYS = frozenset({"port"})
LINE_KEYS = frozenset({"call_site", "cause"})


class StableNames:
    def __init__(self, folders: list[Path]) -> None:
        self._numbers: dict[tuple[str, str], int] = {}
        self._folders = self._folder_forms(folders)

    @staticmethod
    def _folder_forms(folders: list[Path]) -> list[str]:
        forms: set[str] = set()
        for folder in folders:
            forms.add(str(folder))
            forms.add(str(folder.resolve()))
        return sorted(forms, key=len, reverse=True)

    def name_of(self, kind: str, raw: str) -> str:
        key = (kind, raw)
        if key not in self._numbers:
            self._numbers[key] = 1 + sum(1 for known in self._numbers if known[0] == kind)
        return f"<{kind}-{self._numbers[key]}>"

    def text(self, value: str) -> str:
        for folder in self._folders:
            value = value.replace(folder, "<folder>")
        value = PORT_IN_TEXT.sub(lambda found: found.group(1) + "<port>", value)
        value = PROCESS_ID_IN_TEXT.sub(lambda found: found.group(1) + " <pid>", value)
        value = MOMENT.sub("<time>", value)
        value = DAY.sub("<day>", value)
        value = COMMIT.sub("<commit>", value)
        value = DURATION_IN_TEXT.sub("<duration>", value)
        for kind, pattern in ID_PATTERNS:
            value = pattern.sub(lambda found, kind=kind: self.name_of(kind, found.group(0)), value)
        return DIGEST.sub("<digest>", value)

    def stable(self, value: Any, key: str = "") -> Any:
        if isinstance(value, dict):
            return {
                self.text(str(name)): self.stable(item, str(name)) for name, item in value.items()
            }
        if isinstance(value, (list, tuple)):
            return [self.stable(item, key) for item in value]
        if isinstance(value, str):
            return self._stable_text(value, key)
        if isinstance(value, bool) or value is None:
            return value
        if isinstance(value, (int, float)):
            return self._stable_number(value, key)
        return value

    def _stable_text(self, value: str, key: str) -> str:
        if key in TIME_KEYS:
            return "<time>"
        if key in LINE_KEYS:
            return CALL_SITE_LINE.sub("", value)
        return self.text(value)

    @staticmethod
    def _stable_number(value: float, key: str) -> Any:
        if key in PORT_KEYS:
            return "<port>"
        if key in TIME_KEYS or key.endswith(("_ms", "_s", "_seconds", "_at")):
            return "<duration>"
        if "token" in key:
            return "<tokens>"
        if key == "pid" or key.endswith("_pid") or key == "pids":
            return "<pid>"
        if isinstance(value, float):
            return "<float>"
        return value
