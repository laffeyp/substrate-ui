# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Shared-store checks reject missing sessions, truncated records, changed content and broken
run linkage; the command preserves failures and requires an explicit two-checkout handoff."""

from __future__ import annotations

import copy
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "harness" / "observation"))

import observe  # noqa: E402
import shared_store as store  # noqa: E402


def runs() -> store.Events:
    return [
        {"seq": 0, "kind": store.STARTED, "payload": {"run_id": "first"}},
        {"seq": 1, "kind": "UserMessage", "payload": {"text": store.FIRST_TEXT}},
        {"seq": 2, "kind": store.FINALISED, "payload": {}},
        {
            "seq": 3,
            "kind": store.STARTED,
            "payload": {"run_id": "second", "previous_run_id": "first"},
        },
        {"seq": 4, "kind": "UserMessage", "payload": {"text": store.SECOND_TEXT}},
        {"seq": 5, "kind": store.FINALISED, "payload": {}},
    ]


def test_complete_linked_runs_and_exact_read() -> None:
    events = runs()
    store.verify_runs(events[:3], events, 5)
    store.compare_events(store.Session("session", "record"), events, copy.deepcopy(events))


@pytest.mark.parametrize("change", ["first", "sequence", "link", "text", "boundary"])
def test_broken_branch_record_is_rejected(change: str) -> None:
    original = runs()
    changed = copy.deepcopy(original)
    if change == "first":
        changed[1]["payload"]["text"] = "rewritten"
    elif change == "sequence":
        changed[4]["seq"] = 8
    elif change == "link":
        changed[3]["payload"]["previous_run_id"] = "unrelated"
    elif change == "text":
        changed[4]["payload"]["text"] = "missing distinctive text"
    else:
        changed.pop()
    with pytest.raises(AssertionError):
        store.verify_runs(original[:3], changed, len(changed) - 1)


def test_main_reader_stopping_at_first_run_is_named() -> None:
    with pytest.raises(AssertionError, match="main read 3 of 6 events.*seq 5"):
        store.compare_events(store.Session("session", "record"), runs(), runs()[:3])


def test_main_reader_changing_content_is_named() -> None:
    changed = runs()
    changed[4]["payload"]["text"] = "lost text"
    with pytest.raises(AssertionError, match=r"main changed session event\[4\]/payload/text"):
        store.compare_events(store.Session("session", "record"), runs(), changed)


def test_missing_session_is_named() -> None:
    with pytest.raises(AssertionError, match="session identities or records differ"):
        store.compare_sessions({"parent": "record", "child": "child-record"}, {"parent": "record"})


@pytest.mark.parametrize("failure", ["", "main_read: main read 3 of 6 events"])
def test_command_hands_off_in_order_and_preserves_failure(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, failure: str
) -> None:
    main, branch = tmp_path / "main", tmp_path / "branch"

    def play(first: Path, second: Path, first_python: str, second_python: str) -> dict[str, str]:
        assert (first, second) == (main, branch)
        assert first_python == second_python == sys.executable
        return {"failed": failure}

    monkeypatch.setattr(store, "play_shared_store", play)
    monkeypatch.setattr(observe, "play_shared_store", play)
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "observe",
            "--scene",
            "shared_store",
            "--python",
            sys.executable,
            "--compare",
            str(main),
            str(branch),
        ],
    )
    assert observe.main() == bool(failure)


@pytest.mark.parametrize("arguments", [[], ["--compare", ".", ".", "--scene", "session_life"]])
def test_shared_store_requires_exclusive_comparison(
    monkeypatch: pytest.MonkeyPatch, arguments: list[str]
) -> None:
    monkeypatch.setattr(sys, "argv", ["observe", "--scene", "shared_store", *arguments])
    with pytest.raises(SystemExit, match="2"):
        observe.arguments()
