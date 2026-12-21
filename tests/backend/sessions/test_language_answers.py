# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What `/language` answers today, the kernel's language view; see `tests/support/reread.py`."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from support.reread import Busy, record_frames
from support.server_trace import trace_mark, traced_refusals
from support.record_frames import frames_of_kind
from support.serving import call, serving

import server
from signals_gen import ApiRefusedArea
from topologies.session.language_analysis.view import language_view


WATCHED = [
    "words",
    "sentence_length_mean",
    "rate_padding_restatement_opening",
    "rate_padding_offer_of_more_closing",
    "rate_hedges_hyland",
    "rate_boosters_hyland",
    "rate_contractions",
    "rate_liwc_positive_emotion",
    "format_exclamations",
    "rate_kobak_style",
    "format_em_dashes",
    "format_bold_spans",
    "format_list_items",
]

MESSAGE_FIELDS = [
    "topology",
    "session_id",
    "driver_model",
    "model_class",
    "workspace_shape",
    "setting_bundle",
    "setting_driver",
    "setting_handoff",
    "setting_length",
    "setting_tone",
    "seq",
    "t",
    "stream",
    "guidance_sha256",
    "library",
    "preprocessing",
    "instrument_sha256",
    "params",
    "minimums",
    "lexicons",
    "compressor",
    "values",
    "partials",
    "turn",
    "slash_source",
]
ONE_WORD = {
    "tokens": 1,
    "words": 1,
    "sentences": 1,
    "paragraphs": 1,
    "ttr": 1.0,
    "sentence_length_mean": 1.0,
    "compression_ratio": 5.0,
    "flesch_reading_ease": 121.22000000000003,
    "flesch_kincaid_grade": -3.3999999999999986,
    "mattr": None,
    "entropy": None,
}


@pytest.fixture(scope="module")
def language(busy: Busy) -> dict[str, Any]:
    status, answer = call("GET", busy.url("language"))
    assert status == 200
    assert isinstance(answer, dict)
    return answer


def _seqs(entries: list[dict[str, Any]]) -> list[int]:
    return [entry["seq"] for entry in entries]


def _lines_of(language: dict[str, Any], stream: str) -> list[dict[str, Any]]:
    return [line for line in language["lines"] if line["stream"] == stream]


def test_language_answers_the_kernels_view_of_the_record_whole(
    busy: Busy, language: dict[str, Any]
) -> None:
    assert list(language) == ["lines", "lanes", "shifts", "changes", "warmup", "last_seq"]
    assert language == json.loads(json.dumps(language_view(busy.record_root)))
    assert language["last_seq"] == max(_seqs(busy.frames)) == busy.frames[-1]["seq"]
    assert language["warmup"] == 20
    assert language["shifts"] == []
    (changed,) = frames_of_kind(busy.frames, "SessionChanged")
    assert language["changes"] == [
        {"seq": changed["seq"], "turn": 1, "field": "length", "new": "terse", "old": "normal"}
    ]


def _turn_lines(turn: int, steps: int) -> list[tuple[str, int | None, str | None]]:
    step = [("composed", None, None), ("model", turn, None)]
    relations = [("relation", turn, "final"), ("relation", turn, "turn")]
    return [("user", turn, None), *step * steps, *relations]


def test_language_has_a_line_for_each_text_and_each_relation(
    busy: Busy, language: dict[str, Any]
) -> None:
    shown = [(line["stream"], line.get("turn"), line.get("pairing")) for line in language["lines"]]
    assert shown == _turn_lines(0, 7) + _turn_lines(1, 2)
    for stream, kind in (
        ("user", "UserMessage"),
        ("composed", "PromptComposed"),
        ("model", "ModelReply"),
    ):
        assert _seqs(_lines_of(language, stream)) == _seqs(frames_of_kind(busy.frames, kind))
    profiles = [frame["payload"] for frame in frames_of_kind(busy.frames, "LanguageProfile")]
    relations = [profile for profile in profiles if profile["stream"] == "relation"]
    assert [
        (line["seq"], line["turn"], line["pairing"]) for line in _lines_of(language, "relation")
    ] == [
        (profile["source_seq"], profile["turn_index"], profile["pairing"]) for profile in relations
    ]


def test_each_line_has_its_time_its_session_and_the_settings_it_was_written_under(
    busy: Busy, language: dict[str, Any]
) -> None:
    times = {frame["seq"]: frame["t"] for frame in busy.frames}
    (changed,) = frames_of_kind(busy.frames, "SessionChanged")
    for line in language["lines"]:
        assert line["t"] == times[line["seq"]]
        assert line["session_id"] == busy.sid
        assert (line["topology"], line["driver_model"]) == ("session", "deterministic")
        length = "normal" if line["seq"] < changed["seq"] else "terse"
        assert (line["setting_length"], line["setting_bundle"]) == (length, "standard")


def test_a_line_of_a_message_has_its_fields_and_its_measures(language: dict[str, Any]) -> None:
    first = language["lines"][0]
    assert list(first) == MESSAGE_FIELDS
    assert (first["turn"], first["slash_source"], first["library"]) == (0, "daemon", "0.2.1")
    assert list(first["values"]) == ["text", "window"]
    text, window = first["values"]["text"], first["values"]["window"]
    assert (len(text), len(window)) == (74, 76)
    assert {measure: text[measure] for measure in ONE_WORD} == ONE_WORD
    sizes = {name: value for name, value in window.items() if name.startswith("window_")}
    assert sizes == {"window_words": 1, "window_texts": 1}


def test_a_line_of_a_relation_has_its_measures(language: dict[str, Any]) -> None:
    assert list(_lines_of(language, "relation")[0]["values"]) == [
        "length_ratio",
        "lexical_echo",
        "phrase_copy_shared",
        "phrase_copy_share",
        "phrase_copy_longest_run",
        "ncd",
        "lsm",
        "window_lsm",
    ]


def test_the_lanes_follow_the_watched_measures_of_each_side(language: dict[str, Any]) -> None:
    lanes = language["lanes"]
    assert list(lanes) == ["user", "model"]
    for stream in ("user", "model"):
        assert list(lanes[stream]) == WATCHED
    messages = _seqs(_lines_of(language, "user"))
    assert lanes["user"]["words"] == {
        "warmup_span": None,
        "warmup_end_seq": None,
        "mean": None,
        "sd": None,
        "points": [
            {"seq": messages[0], "turn": 0, "value": 1.0, "window": 1.0, "deviation": None},
            {"seq": messages[1], "turn": 1, "value": 1.0, "window": 1.0, "deviation": None},
        ],
    }
    replies = _lines_of(language, "model")
    finals = [line for line in replies if line["stop_reason"] == "end_turn"]
    points = lanes["model"]["words"]["points"]
    assert [(point["seq"], point["turn"]) for point in points] == [
        (line["seq"], line["turn"]) for line in finals
    ]
    assert [point["value"] for point in points] == [
        float(line["values"]["text"]["words"]) for line in finals
    ]


def test_language_shifts_name_the_text_that_broke_a_series(app: server.App, tmp_path: Path) -> None:
    with serving(app) as base:
        _s, made = call(
            "POST", base + "/api/session", {"driver": "deterministic", "workspace": str(tmp_path)}
        )
        sid = made["session_id"]
        messages = [" ".join(["word"] * (3 + i % 4)) for i in range(22)] + [
            " ".join(["longer"] * 300)
        ]
        for text in messages:
            status, _b = call("POST", f"{base}/api/session/{sid}/turn", {"text": text}, timeout=120)
            assert status == 200
        status, view = call("GET", f"{base}/api/session/{sid}/language")
        frames = record_frames(app.sessions.catalog.get(sid).record_root)  # type: ignore[union-attr]
    assert status == 200
    drifts = frames_of_kind(frames, "LanguageDrift")
    assert len(drifts) == 2
    user_seqs = [f["seq"] for f in frames_of_kind(frames, "UserMessage")]
    common = {
        "turn": 22,
        "delta": 0.25,
        "direction": "up",
        "series_length": 23,
        "source_seq": user_seqs[22],
        "statistic": 246.23625938995653,
        "stream": "user",
        "threshold": 10,
        "warmup": 20,
    }
    assert view["shifts"] == [
        {"seq": drifts[0]["seq"], "measure": "words", **common},
        {"seq": drifts[1]["seq"], "measure": "sentence_length_mean", **common},
    ]
    for shift, frame in zip(view["shifts"], drifts, strict=True):
        assert {k: v for k, v in shift.items() if k not in ("seq", "turn")} == frame["payload"]
    words = view["lanes"]["user"]["words"]
    assert words["warmup_span"] == 20
    assert words["warmup_end_seq"] == user_seqs[19]
    assert len(words["points"]) == 23 and words["points"][22]["value"] == 300.0
    assert view["lanes"]["user"]["rate_hedges_hyland"]["warmup_span"] is None


def test_language_is_the_empty_view_before_a_record_and_with_the_module_off(
    app: server.App,
) -> None:
    empty = {"lines": [], "lanes": {}, "shifts": [], "changes": [], "last_seq": -1}
    with serving(app) as base:
        _s, made = call("POST", base + "/api/session", {"driver": "deterministic"})
        sid = made["session_id"]
        assert call("GET", f"{base}/api/session/{sid}/language") == (200, empty)
        call("POST", f"{base}/api/session/{sid}/turn", {"text": "one"}, timeout=60)
        status, on = call("GET", f"{base}/api/session/{sid}/language")
        assert status == 200 and on["lines"] and "warmup" in on
        status, _p = call("PATCH", f"{base}/api/session/{sid}", {"language": False})
        assert status == 200
        assert call("GET", f"{base}/api/session/{sid}/language") == (200, empty)


def test_language_of_an_unknown_session_is_refused(app: server.App) -> None:
    mark = trace_mark()
    with serving(app) as base:
        status, body = call("GET", f"{base}/api/session/s_nope/language")
        assert (status, body) == (404, {"error": "unknown session_id 's_nope'"})
    assert traced_refusals(mark) == [(ApiRefusedArea.LANGUAGE, 404)]
