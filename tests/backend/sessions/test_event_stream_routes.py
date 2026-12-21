# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What the two event streams send: every event past the asked one, each in its frame, and the end
of a record whose run has finished."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from urllib.parse import quote
from urllib.request import Request, urlopen

import pytest
from support.serving import call, serving

import server
from substrate import RUN_FINALISED, read_record

FAR = 10_000


@pytest.fixture
def base() -> Iterator[str]:
    with serving(server.App()) as url:
        yield url


@pytest.fixture
def ended(base: str, tmp_path: Path) -> tuple[str, Path]:
    asked = {"driver": "deterministic", "workspace": str(tmp_path / "workspace")}
    status, created = call("POST", f"{base}/api/session", asked)
    assert status == 200, created
    session = f"{base}/api/session/{created['session_id']}"
    assert call("POST", f"{session}/turn", {"text": "hello"})[0] == 200
    assert call("POST", f"{session}/end", {"source": "user_end"})[0] == 200
    return session, Path(created["record"])


def _streamed(url: str, headers: dict[str, str] | None = None) -> str:
    with urlopen(Request(url, headers=headers or {}), timeout=10) as answer:
        assert answer.headers["Content-Type"] == "text/event-stream"
        return answer.read().decode()


def _by_path(base: str, record: Path, since_seq: int) -> str:
    return f"{base}/api/records/by-path/events?path={quote(str(record))}&since_seq={since_seq}"


def _envelopes(streamed: str) -> list[dict[str, Any]]:
    frames = streamed.removesuffix("\n\n").split("\n\n")
    return [json.loads(frame.removeprefix("data: ")) for frame in frames]


def test_a_records_stream_holds_every_event_and_closes_at_its_end(
    base: str, ended: tuple[str, Path]
) -> None:
    _session, record = ended
    written = list(read_record(record, resolve_blobs=True))
    assert _envelopes(_streamed(_by_path(base, record, -1))) == written
    assert _envelopes(_streamed(_by_path(base, record, 3))) == written[4:]


def test_a_records_stream_gives_its_end_whatever_was_seen(
    base: str, ended: tuple[str, Path]
) -> None:
    _session, record = ended
    [last] = _envelopes(_streamed(_by_path(base, record, FAR)))
    assert last["kind"] == RUN_FINALISED


def test_a_records_stream_refuses_a_folder_that_holds_no_record_of_the_app(
    base: str, tmp_path: Path
) -> None:
    asked = f"{base}/api/records/by-path/events?path="
    absent = str(tmp_path / "absent")
    assert call("GET", asked + quote(absent)) == (
        404,
        {"error": f"no record directory at {absent!r}"},
    )
    assert call("GET", asked + quote(str(tmp_path))) == (
        403,
        {"error": f"path {str(tmp_path)!r} outside allowed record roots"},
    )


def test_a_sessions_stream_numbers_each_frame_and_says_its_end(ended: tuple[str, Path]) -> None:
    session, record = ended
    written = list(read_record(record, resolve_blobs=True))
    *frames, end, rest = _streamed(f"{session}/events").split("\n\n")
    assert [frame.split("\n")[0] for frame in frames] == [f"id: {row['seq']}" for row in written]
    assert [json.loads(frame.split("\ndata: ")[1]) for frame in frames] == written
    assert (end, rest) == ("event: end\ndata: end", "")


@pytest.mark.parametrize(
    ("since_seq", "last_event_id", "first"), [(1, "4", 5), (4, "1", 5), (4, "x", 5)]
)
def test_a_sessions_stream_goes_on_from_the_later_of_the_two_places(
    ended: tuple[str, Path], since_seq: int, last_event_id: str, first: int
) -> None:
    session, _record = ended
    streamed = _streamed(
        f"{session}/events?since_seq={since_seq}", {"Last-Event-ID": last_event_id}
    )
    assert streamed.startswith(f"id: {first}\n")
