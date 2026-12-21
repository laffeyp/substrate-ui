# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Print one launch's signals, from every process of the app, as one listing.

A launch writes <logs>/traces/<boot_id>/: main.jsonl, server.jsonl and window-<id>.jsonl, one record
to a line. The listing has a header, the count, then the records in order under a "### <category>"
line each time the category changes, each record as `t=<s>  TAG  [where]  field=value ...`.

Order. Within one file it is that of proc_seq. Across files the listing keeps the pairs the trace
states: the server's SESSION_CREATED before the window's SESSION_OPEN_ACKED of that session, the
server's k-th TURN_ACCEPTED of a session before the window's k-th TURN_ACK of it, main's k-th
SERVER_SPAWNED before the server's k-th SERVER_STARTED, main's WINDOW_OPENED before that window's
first record. What those leave open goes by the wall time. t is seconds from the launch's first wall
time, for reading only.

Join. A record that names a session and a seq (TRANSCRIPT_ROW_DRAWN, whose session is the one its
pane last opened or attached) is followed by the entry at that seq of the session's record, found
through the record_root its manifest names: `↳ kernel seq=<n> <kind> producer=<p> <payload>`. An
entry, a manifest or a record that cannot be read says so in that line.

Damage and closing. A line that is not a whole record is skipped, and the header counts it by file
and line number. The header also says whether the launch closed, which it did when
APP_QUIT_COMPLETED is main's last record, and counts the INVARIANT_BROKEN records by rule.

Usage, from substrate-ui/:
  uv run --project . python scripts/development/read_trace.py [--boot ID] [--home DIR]
      [--category C[,C]] [--window N] [--pane N] [--session ID]
--boot defaults to the latest launch. --home is the app's state root: the logs are
<home>/electron/logs/traces and the sessions <home>/sessions. Without --home: $SUBSTRATE_HOME the
same way, else the installed app's ~/Library/Logs/Substrate/traces and ~/.substrate/sessions.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter, defaultdict, deque
from collections.abc import Iterator
from datetime import datetime
from itertools import chain
from pathlib import Path
from typing import Any

from substrate import read_record

ROOT = Path(__file__).resolve().parents[2]
VOCABULARY = ROOT / "src" / "renderer" / "vocabulary" / "signals" / "versions" / "current.json"
JOINED = {"TRANSCRIPT_ROW_DRAWN"}
OPENS_A_SESSION = {"SESSION_OPEN_ACKED", "SESSION_ATTACH_STARTED"}


class TraceRecord:
    def __init__(self, raw: dict[str, Any]) -> None:
        self.process: str = raw["process"]
        self.name: str = raw["name"]
        self.boot_id: str | None = raw.get("boot_id")
        self.proc_seq: int = raw.get("proc_seq", 0)
        self.wall: str = raw.get("wall", "")
        self.window_id: int | None = raw.get("window_id")
        self.payload: dict[str, Any] = raw.get("payload") or {}
        pane_id = raw.get("pane_id")
        self.pane_id: int | None = self.payload.get("pane_id") if pane_id is None else pane_id


def parse_record(line: str) -> TraceRecord | None:
    try:
        raw = json.loads(line)
    except ValueError:
        return None
    if not isinstance(raw, dict) or "name" not in raw or "process" not in raw:
        return None
    return TraceRecord(raw)


class Launch:
    def __init__(self, folder: Path) -> None:
        self.files = sorted(folder.glob("*.jsonl"))
        self.unreadable: dict[str, list[int]] = {}
        self.records = merge([self._records_of(file) for file in self.files])

    def _records_of(self, file: Path) -> list[TraceRecord]:
        records = []
        text = file.read_text(encoding="utf-8", errors="replace")
        for number, line in enumerate(text.splitlines(), 1):
            if not line.strip():
                continue
            record = parse_record(line)
            if record is None:
                self.unreadable.setdefault(file.name, []).append(number)
            else:
                records.append(record)
        return sorted(records, key=lambda record: record.proc_seq)


def stated_pairs(files: list[list[TraceRecord]]) -> Iterator[tuple[TraceRecord, TraceRecord]]:
    named: dict[tuple[str, str], list[TraceRecord]] = defaultdict(list)
    of_session: dict[tuple[str, str, str], list[TraceRecord]] = defaultdict(list)
    for record in chain.from_iterable(files):
        named[record.process, record.name].append(record)
        session = record.payload.get("session_id")
        if session is not None:
            of_session[record.process, record.name, str(session)].append(record)
    yield from zip(named["main", "SERVER_SPAWNED"], named["server", "SERVER_STARTED"])
    for process, name, session in list(of_session):
        if (process, name) == ("server", "SESSION_CREATED"):
            created = of_session[process, name, session]
            acknowledged = of_session["window", "SESSION_OPEN_ACKED", session]
            yield from zip(created[:1], acknowledged)
        elif (process, name) == ("server", "TURN_ACCEPTED"):
            accepted = of_session[process, name, session]
            yield from zip(accepted, of_session["window", "TURN_ACK", session])
    opened = {record.window_id: record for record in named["main", "WINDOW_OPENED"]}
    for records in files:
        if records and records[0].process == "window" and records[0].window_id in opened:
            yield opened[records[0].window_id], records[0]


def merge(files: list[list[TraceRecord]]) -> list[TraceRecord]:
    earlier: dict[int, list[int]] = defaultdict(list)
    for before, after in stated_pairs(files):
        earlier[id(after)].append(id(before))
    merged: list[TraceRecord] = []
    placed: set[int] = set()
    waiting = [deque(records) for records in files]

    def is_free(records: deque[TraceRecord]) -> bool:
        return bool(records) and placed.issuperset(earlier[id(records[0])])

    while free := [records for records in waiting if is_free(records)]:
        record = min(free, key=lambda records: records[0].wall).popleft()
        merged.append(record)
        placed.add(id(record))
    return [*merged, *chain.from_iterable(waiting)]


class SessionEntries:
    def __init__(self, root: str, entries: dict[int, dict[str, Any]]) -> None:
        self._root = root
        self._entries = entries

    def describe(self, session_id: str, seq: int) -> str:
        entry = self._entries.get(seq)
        if entry is not None:
            producer = shortened(entry.get("producer"), 60)
            return f"{entry.get('kind')} producer={producer} {shortened(entry.get('payload'))}"
        ends = f"ends at seq {max(self._entries)}" if self._entries else "is empty"
        return f"not in the record of {session_id} (the record at {self._root} {ends})"


class SessionRecords:
    def __init__(self, sessions: Path) -> None:
        self._sessions = sessions
        self._read: dict[str, SessionEntries | str] = {}

    def describe(self, session_id: str, seq: int) -> str:
        if session_id not in self._read:
            self._read[session_id] = self._entries_or_reason(session_id)
        found = self._read[session_id]
        return found if isinstance(found, str) else found.describe(session_id, seq)

    def _entries_or_reason(self, session_id: str) -> SessionEntries | str:
        manifest = self._sessions / session_id / "manifest.json"
        try:
            root = json.loads(manifest.read_text(encoding="utf-8"))["record_root"]
        except OSError:
            return f"no manifest for session {session_id} at {manifest}"
        except (KeyError, ValueError, TypeError) as error:
            kind = type(error).__name__
            return f"the manifest of {session_id} at {manifest} names no record_root ({kind})"
        try:
            entries = {int(entry["seq"]): entry for entry in read_record(root, resolve_blobs=True)}
        except Exception as error:  # noqa: BLE001 — the listing says why any record cannot be read
            kind = type(error).__name__
            return f"the record of {session_id} at {root} could not be read ({kind})"
        return SessionEntries(str(root), entries)


def shortened(value: object, limit: int = 120) -> str:
    text = (
        value
        if isinstance(value, str)
        else json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    )
    return text if len(text) <= limit else f"{text[: limit - 1]}…"


class Filter:
    def __init__(
        self, category: str | None, window: int | None, pane: int | None, session: str | None
    ) -> None:
        self._given = {"category": category, "window": window, "pane": pane, "session": session}
        self._categories = set(category.split(",")) if category else None
        self._window = window
        self._pane = pane
        self._session = session

    def admits(self, record: TraceRecord, category: str, session: str | None) -> bool:
        return (
            (self._categories is None or category in self._categories)
            and (self._window is None or record.window_id == self._window)
            and (self._pane is None or record.pane_id == self._pane)
            and (self._session is None or session == self._session)
        )

    def describe(self) -> str:
        return ", ".join(
            f"{name}={value}" for name, value in self._given.items() if value is not None
        )


class Listing:
    def __init__(
        self, categories: dict[str, str], sessions: SessionRecords, wanted: Filter
    ) -> None:
        self._categories = categories
        self._sessions = sessions
        self._wanted = wanted
        self._session_of_pane: dict[tuple[int | None, int | None], str | None] = {}
        self._last_category: str | None = None
        self.lines: list[str] = []
        self.shown = 0

    def add(self, record: TraceRecord, seconds: float) -> None:
        session = self._session_of(record)
        category = self._categories.get(record.name, "unknown")
        if not self._wanted.admits(record, category, session):
            return
        if category != self._last_category:
            self.lines += ["", f"### {category}"]
            self._last_category = category
        self.lines.append(signal_line(record, seconds))
        self.shown += 1
        seq = record.payload.get("seq")
        if record.name in JOINED and session and isinstance(seq, int) and seq >= 0:
            entry = self._sessions.describe(str(session), seq)
            self.lines.append(f"      ↳ kernel seq={seq} {entry}")

    def _session_of(self, record: TraceRecord) -> str | None:
        place = (record.window_id, record.pane_id)
        session: str | None = record.payload.get("session_id")
        if record.name in OPENS_A_SESSION and record.pane_id is not None:
            self._session_of_pane[place] = session
        if record.name == "PANE_CLOSED":
            self._session_of_pane.pop(place, None)
        return self._session_of_pane.get(place) if session is None else session


def signal_line(record: TraceRecord, seconds: float) -> str:
    where = record.process if record.process != "window" else f"window {record.window_id}"
    if record.pane_id is not None:
        where += f" pane {record.pane_id}"
    fields = "  ".join(f"{name}={shortened(value, 80)}" for name, value in record.payload.items())
    return f"  t={seconds:.3f}  {record.name}  [{where}]  {fields}".rstrip()


def seconds_between(start: str, wall: str) -> float:
    try:
        began, now = (datetime.fromisoformat(time.replace("Z", "+00:00")) for time in (start, wall))
    except ValueError:
        return 0.0
    return (now - began).total_seconds()


def context_line(launch: Launch, boot: str, wanted: Filter) -> str:
    records = launch.records
    named = records[0].boot_id if records and records[0].boot_id is not None else boot
    started = next((record.payload for record in records if record.name == "APP_BOOTED"), {})
    files = ", ".join(file.name for file in launch.files)
    filters = wanted.describe()
    only = f"; only {filters}" if filters else ""
    return (
        f"Context: launch {named}; app {started.get('app_commit')}, "
        f"kernel {started.get('kernel_commit')}, vocabulary {started.get('vocab_version')}; "
        f"files {files}{only}"
    )


def closing_line(records: list[TraceRecord], later: list[str]) -> str:
    of_main = [record.name for record in records if record.process == "main"]
    if of_main and of_main[-1] == "APP_QUIT_COMPLETED":
        return "Closed: yes (APP_QUIT_COMPLETED is main's last record)"
    last = of_main[-1] if of_main else "no main record"
    reason = (
        f"a later launch ({later[0]}) is in the folder, so this one ended without closing (S2 broken)"
        if later
        else "no later launch: still running, or ended without closing"
    )
    return f"Closed: no; main's last record is {last}; {reason}"


def damage_lines(launch: Launch) -> list[str]:
    broken = Counter(
        str(record.payload.get("rule"))
        for record in launch.records
        if record.name == "INVARIANT_BROKEN"
    )
    rules = ", ".join(f"{rule} {count}" for rule, count in sorted(broken.items())) or "none"
    lines = [f"Rule breaks: {rules}"]
    if launch.unreadable:
        skipped = "; ".join(
            f"{name} line {', '.join(map(str, numbers))}"
            for name, numbers in sorted(launch.unreadable.items())
        )
        lines.append(f"Unreadable lines (skipped): {skipped}")
    return lines


def state_folders(home: str | None) -> tuple[Path, Path]:
    if home:
        return Path(home) / "electron" / "logs" / "traces", Path(home) / "sessions"
    return (
        Path.home() / "Library" / "Logs" / "Substrate" / "traces",
        Path.home() / ".substrate" / "sessions",
    )


def categories_by_tag() -> dict[str, str]:
    vocabulary = json.loads(VOCABULARY.read_text(encoding="utf-8"))
    return {tag["name"]: tag["category"] for tag in vocabulary["tags"]}


def parser() -> argparse.ArgumentParser:
    command = argparse.ArgumentParser(description="Print one launch's signals for an AI reader.")
    command.add_argument("--boot")
    command.add_argument("--home")
    command.add_argument("--category")
    command.add_argument("--window", type=int)
    command.add_argument("--pane", type=int)
    command.add_argument("--session")
    return command


def main(words: list[str] | None = None) -> int:
    given = parser().parse_args(words)
    traces, sessions = state_folders(given.home or os.environ.get("SUBSTRATE_HOME"))
    boots = sorted(folder.name for folder in traces.glob("*") if folder.is_dir())
    boot = given.boot or (boots[-1] if boots else None)
    if not boot or not (traces / boot).is_dir():
        which = f"named {given.boot}" if given.boot else "at all"
        print(f"read_trace: no launch {which} under {traces}", file=sys.stderr)
        return 1
    launch = Launch(traces / boot)
    wanted = Filter(given.category, given.window, given.pane, given.session)
    listing = Listing(categories_by_tag(), SessionRecords(sessions), wanted)
    start = min((record.wall for record in launch.records), default="")
    for record in launch.records:
        listing.add(record, seconds_between(start, record.wall))
    header = [
        "## Signal Capture",
        context_line(launch, boot, wanted),
        f"Total signals: {listing.shown} of {len(launch.records)}",
        closing_line(launch.records, [other for other in boots if other > boot]),
        *damage_lines(launch),
    ]
    print("\n".join(header))
    print("\n".join(listing.lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
