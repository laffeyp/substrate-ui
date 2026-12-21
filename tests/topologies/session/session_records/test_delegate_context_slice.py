# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 213a — path 3: `delegate(task, context=...)` prefixes an extracted slice
of the parent's record to the child's task.

TECH-SPEC-2026-08-25-round6 §5 path 3 + §1.6.5 8 KiB cap. The extractor at
`records/context_slice.py::extract_context_slice` (K263; delegate passes its 8 KiB cap) reads
`parent_record_root` via `api.read_record`, filters events by `context["parent_seq_range"]` and
`context["kinds"]`, caps the serialized slice at 8 KiB with event-boundary drops (post-review
2026-08-25 rule): an event's payload survives whole or is elided whole, and a single event larger
than the cap by itself is included alone with a trailing note.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest
from msgspec import Struct

from substrate import Initial, Producer, Topology
from topologies.session.session_records.context_slice import extract_context_slice
from topologies.session.child_session_delegation.delegate_tool import CONTEXT_SLICE_CAP_BYTES
from topologies.session.child_session_delegation.delegate_tool import prefix_context_slice


def _slice(root: Path, seq_range: tuple[int, int], kinds: tuple[str, ...]) -> Any:
    return extract_context_slice(root, seq_range, kinds, cap_bytes=CONTEXT_SLICE_CAP_BYTES)


def _envelope(seq: int, kind: str, payload: dict[str, Any]) -> dict[str, Any]:
    return {"seq": seq, "kind": kind, "payload": payload}


def test_slice_filters_by_seq_range(monkeypatch: pytest.MonkeyPatch) -> None:
    envs = [
        _envelope(0, "UserMessage", {"text": "a"}),
        _envelope(1, "ModelReply", {"text": "b"}),
        _envelope(2, "UserMessage", {"text": "c"}),
        _envelope(3, "ModelReply", {"text": "d"}),
    ]
    monkeypatch.setattr(
        "topologies.session.session_records.context_slice.read_record",
        lambda root, **_kw: iter(envs),
    )
    text, elided_count, _elided_bytes, single_oversize = _slice(Path("/nowhere"), (1, 2), ())
    assert not single_oversize
    assert elided_count == 0
    assert "seq=1" in text and "seq=2" in text
    assert "seq=0" not in text and "seq=3" not in text


def test_slice_filters_by_kinds(monkeypatch: pytest.MonkeyPatch) -> None:
    envs = [
        _envelope(0, "UserMessage", {"text": "u0"}),
        _envelope(1, "ModelReply", {"text": "m1"}),
        _envelope(2, "FinalAnswer", {"text": "f2"}),
    ]
    monkeypatch.setattr(
        "topologies.session.session_records.context_slice.read_record",
        lambda root, **_kw: iter(envs),
    )
    text, _elided_count, _elided_bytes, _single_oversize = _slice(
        Path("/nowhere"), (0, 10), ("FinalAnswer",)
    )
    assert "seq=2" in text and "kind=FinalAnswer" in text
    assert "seq=0" not in text and "seq=1" not in text


def test_slice_drops_at_event_boundary_when_over_cap(monkeypatch: pytest.MonkeyPatch) -> None:
    big_text = "x" * 4000
    envs = [_envelope(i, "ModelReply", {"text": big_text, "turn_index": i}) for i in range(3)]
    monkeypatch.setattr(
        "topologies.session.session_records.context_slice.read_record",
        lambda root, **_kw: iter(envs),
    )
    text, elided_count, elided_bytes, single_oversize = _slice(Path("/nowhere"), (0, 10), ())
    assert not single_oversize
    assert 1 <= elided_count <= 2
    assert elided_bytes > 0
    assert "events elided" in text
    assert "seq=0" in text
    assert "seq=2" not in text
    kept_markers = text.count("[seq=")
    assert kept_markers + elided_count == 3


def test_slice_includes_single_oversize_event_with_note(monkeypatch: pytest.MonkeyPatch) -> None:
    huge = "y" * (CONTEXT_SLICE_CAP_BYTES + 1000)
    envs = [
        _envelope(0, "ModelReply", {"text": huge}),
        _envelope(1, "ModelReply", {"text": "small"}),
        _envelope(2, "ModelReply", {"text": "also-small"}),
    ]
    monkeypatch.setattr(
        "topologies.session.session_records.context_slice.read_record",
        lambda root, **_kw: iter(envs),
    )
    text, elided_count, elided_bytes, single_oversize = _slice(Path("/nowhere"), (0, 10), ())
    assert single_oversize
    assert elided_count == 2, "the two small events after the oversize one must be counted"
    assert elided_bytes > 0
    assert "seq=0" in text
    assert "seq=1" not in text
    assert "seq=2" not in text
    assert "larger than the" in text
    assert "more matching events elided" in text


def test_slice_single_oversize_alone_reports_zero_elided(monkeypatch: pytest.MonkeyPatch) -> None:
    huge = "z" * (CONTEXT_SLICE_CAP_BYTES + 500)
    envs = [_envelope(0, "ModelReply", {"text": huge})]
    monkeypatch.setattr(
        "topologies.session.session_records.context_slice.read_record",
        lambda root, **_kw: iter(envs),
    )
    text, elided_count, elided_bytes, single_oversize = _slice(Path("/nowhere"), (0, 10), ())
    assert single_oversize
    assert elided_count == 0
    assert elided_bytes == 0
    assert "no other events fit" in text


def test_slice_empty_when_no_events_match(monkeypatch: pytest.MonkeyPatch) -> None:
    envs = [_envelope(0, "UserMessage", {})]
    monkeypatch.setattr(
        "topologies.session.session_records.context_slice.read_record",
        lambda root, **_kw: iter(envs),
    )
    text, elided_count, _elided_bytes, single_oversize = _slice(
        Path("/nowhere"), (5, 10), ("FinalAnswer",)
    )
    assert text == ""
    assert elided_count == 0
    assert not single_oversize


def testprefix_context_slice_wraps_task_with_header(monkeypatch: pytest.MonkeyPatch) -> None:
    envs = [_envelope(0, "FinalAnswer", {"text": "the answer is 42"})]
    monkeypatch.setattr(
        "topologies.session.session_records.context_slice.read_record",
        lambda root, **_kw: iter(envs),
    )
    prefixed = prefix_context_slice(
        Path("/nowhere"),
        "please continue",
        {"parent_seq_range": [0, 10], "kinds": ["FinalAnswer"]},
    )
    assert "context from parent record" in prefixed
    assert "the answer is 42" in prefixed
    assert "please continue" in prefixed
    assert prefixed.rindex("please continue") > prefixed.index("the answer is 42")


def test_prefix_returns_task_unchanged_when_slice_is_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "topologies.session.session_records.context_slice.read_record",
        lambda root, **_kw: iter([]),
    )
    prefixed = prefix_context_slice(
        Path("/nowhere"),
        "solo",
        {"parent_seq_range": [0, 10], "kinds": ["FinalAnswer"]},
    )
    assert prefixed == "solo"


async def test_a_large_event_is_elided_and_a_later_small_one_is_kept(tmp_path: Path) -> None:
    class Said(Struct, frozen=True):
        text: str

    async def _say(_given: object) -> AsyncIterator[Said]:
        for text in ("a", "b" * 400, "c"):
            yield Said(text)

    say = Producer(_say, (Said,))
    await Topology(producers=(say,), initial=(Initial(say, {}),)).run(tmp_path)

    cut = extract_context_slice(tmp_path, (0, 2**31), ("Said",), cap_bytes=200)
    one = extract_context_slice(tmp_path, (0, 2**31), ("Said",), cap_bytes=10)

    assert '"a"' in cut.text and '"c"' in cut.text and '"bbb' not in cut.text
    assert (cut.elided_count, cut.is_one_event_cut) == (1, False)
    assert cut.text.endswith(f"\n... 1 events elided; narrow the range ({cut.elided_bytes} bytes)")
    assert (one.elided_count, one.is_one_event_cut) == (2, True)
    assert "larger than the 10-byte slice cap; 2 more matching events elided" in one.text
