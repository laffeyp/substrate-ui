# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What `/language` answers today, the kernel's language view; see `tests/_reread.py`."""

from __future__ import annotations

import json
from pathlib import Path

from _reread import Busy, record_frames, trace_mark, frames_of_kind, traced_refusals
from _serving import call, serving

import server
from signals_gen import ApiRefusedArea
from substrate_boundary import language_view

# ---------------------------------------------------------------- language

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


def test_language_answers_the_kernels_view_of_the_record_whole(busy: Busy) -> None:
    status, view = call("GET", busy.url("language"))
    assert status == 200
    assert list(view) == ["lines", "lanes", "shifts", "changes", "warmup", "last_seq"]
    # The answer is the kernel's view of the record, through JSON.
    assert view == json.loads(json.dumps(language_view(busy.record_root)))
    frames = busy.frames
    assert view["last_seq"] == max(f["seq"] for f in frames) == frames[-1]["seq"]
    assert view["warmup"] == 20
    assert view["shifts"] == []
    (changed,) = frames_of_kind(frames, "SessionChanged")
    assert view["changes"] == [
        {"seq": changed["seq"], "turn": 1, "field": "length", "new": "terse", "old": "normal"}
    ]

    def turn(index: int, pairs: int) -> list[tuple[str, int | None, str | None]]:
        """A turn's lines in record order: the user message, each model step's composed prompt and
        reply, then the two relation lines."""
        return [
            ("user", index, None),
            *[x for _ in range(pairs) for x in (("composed", None, None), ("model", index, None))],
            ("relation", index, "final"),
            ("relation", index, "turn"),
        ]

    # Turn 0 ran six scripted steps and a final reply; turn 1 ran one and a final.
    lines = view["lines"]
    assert [(x["stream"], x.get("turn"), x.get("pairing")) for x in lines] == turn(0, 7) + turn(
        1, 2
    )
    # Each line's seq and t are its frame's. A relation line carries the seq of the reply it
    # measures, as its LanguageProfile's `source_seq`.
    by_seq = {f["seq"]: f for f in frames}
    seqs = {
        stream: [x["seq"] for x in lines if x["stream"] == stream]
        for stream in ("user", "composed", "model", "relation")
    }
    assert seqs["user"] == [f["seq"] for f in frames_of_kind(frames, "UserMessage")]
    assert seqs["composed"] == [f["seq"] for f in frames_of_kind(frames, "PromptComposed")]
    assert seqs["model"] == [f["seq"] for f in frames_of_kind(frames, "ModelReply")]
    relations = [
        f["payload"]
        for f in frames_of_kind(frames, "LanguageProfile")
        if f["payload"]["stream"] == "relation"
    ]
    assert seqs["relation"] == [p["source_seq"] for p in relations]
    assert [(x["turn"], x["pairing"]) for x in lines if x["stream"] == "relation"] == [
        (p["turn_index"], p["pairing"]) for p in relations
    ]
    for line in lines:
        assert line["t"] == by_seq[line["seq"]]["t"]
        assert (line["session_id"], line["topology"], line["driver_model"]) == (
            busy.sid,
            "session",
            "deterministic",
        )
        assert (line["setting_length"], line["setting_bundle"]) == (
            "normal" if line["seq"] < changed["seq"] else "terse",
            "standard",
        )
    # The first user line: the text "go", measured.
    first = lines[0]
    assert list(first) == [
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
    assert (first["turn"], first["slash_source"], first["library"]) == (0, "daemon", "0.2.1")
    assert list(first["values"]) == ["text", "window"]
    text = first["values"]["text"]
    assert len(text) == 74 and len(first["values"]["window"]) == 76
    keep = (
        "tokens",
        "words",
        "sentences",
        "paragraphs",
        "ttr",
        "sentence_length_mean",
        "compression_ratio",
        "flesch_reading_ease",
        "flesch_kincaid_grade",
        "mattr",
        "entropy",
    )
    assert {k: text[k] for k in keep} == {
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
    assert {k: v for k, v in first["values"]["window"].items() if k.startswith("window_")} == {
        "window_words": 1,
        "window_texts": 1,
    }
    # A relation line holds the relation measures and the window's lsm, and no `text` or `window`.
    relation = next(x for x in lines if x["stream"] == "relation")
    assert list(relation["values"]) == [
        "length_ratio",
        "lexical_echo",
        "phrase_copy_shared",
        "phrase_copy_share",
        "phrase_copy_longest_run",
        "ncd",
        "lsm",
        "window_lsm",
    ]
    # Lanes: the user and model streams, each with the thirteen watched measures; one point per
    # text.
    assert list(view["lanes"]) == ["user", "model"]
    for stream in ("user", "model"):
        assert list(view["lanes"][stream]) == WATCHED
    assert view["lanes"]["user"]["words"] == {
        "warmup_span": None,
        "warmup_end_seq": None,
        "mean": None,
        "sd": None,
        "points": [
            {"seq": seqs["user"][0], "turn": 0, "value": 1.0, "window": 1.0, "deviation": None},
            {"seq": seqs["user"][1], "turn": 1, "value": 1.0, "window": 1.0, "deviation": None},
        ],
    }
    # The model lane holds each turn's final reply (stop reason end_turn), at that reply's seq.
    finals = [x for x in lines if x["stream"] == "model" and x["stop_reason"] == "end_turn"]
    points = view["lanes"]["model"]["words"]["points"]
    assert [(p["seq"], p["turn"]) for p in points] == [(x["seq"], x["turn"]) for x in finals]
    assert [p["value"] for p in points] == [float(x["values"]["text"]["words"]) for x in finals]


def test_language_shifts_name_the_text_that_broke_a_series(app: server.App, tmp_path: Path) -> None:
    """Twenty-two short user messages warm the detector up (20 values); a 300-word one raises an
    alarm on `words` and on `sentence_length_mean`, each recorded as a LanguageDrift and answered as
    a shift."""
    app.install_registry(base=tmp_path / "sessions")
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
        frames = record_frames(app.registry.get(sid).record_root)  # type: ignore[union-attr]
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
    # A shift row is the drift frame's payload, with its seq and the turn its source text belongs
    # to.
    for shift, frame in zip(view["shifts"], drifts, strict=True):
        assert {k: v for k, v in shift.items() if k not in ("seq", "turn")} == frame["payload"]
    # The lane's warm-up is the first 20 values.
    words = view["lanes"]["user"]["words"]
    assert words["warmup_span"] == 20
    assert words["warmup_end_seq"] == user_seqs[19]
    assert len(words["points"]) == 23 and words["points"][22]["value"] == 300.0
    assert view["lanes"]["user"]["rate_hedges_hyland"]["warmup_span"] is None


def test_language_is_the_empty_view_before_a_record_and_with_the_module_off(
    app: server.App, tmp_path: Path
) -> None:
    empty = {"lines": [], "lanes": {}, "shifts": [], "changes": [], "last_seq": -1}
    app.install_registry(base=tmp_path / "sessions")
    with serving(app) as base:
        _s, made = call("POST", base + "/api/session", {"driver": "deterministic"})
        sid = made["session_id"]
        # No turn yet, so no record: the empty view, with no `warmup` key.
        assert call("GET", f"{base}/api/session/{sid}/language") == (200, empty)
        call("POST", f"{base}/api/session/{sid}/turn", {"text": "one"}, timeout=60)
        status, on = call("GET", f"{base}/api/session/{sid}/language")
        assert status == 200 and on["lines"] and "warmup" in on
        # The module off: the empty view again, though the record holds the frames.
        status, _p = call("PATCH", f"{base}/api/session/{sid}", {"language": False})
        assert status == 200
        assert call("GET", f"{base}/api/session/{sid}/language") == (200, empty)


def test_language_of_an_unknown_session_and_of_a_daemon_with_no_registry(
    app: server.App, tmp_path: Path
) -> None:
    app.install_registry(base=tmp_path / "sessions")
    mark = trace_mark()
    with serving(app) as base:
        status, body = call("GET", f"{base}/api/session/s_nope/language")
        assert (status, body) == (404, {"error": "unknown session_id 's_nope'"})
    with serving(server.App()) as base:
        status, body = call("GET", f"{base}/api/session/s_nope/language")
        assert (status, body) == (
            503,
            {"error": "session registry not initialized (boot ordering)"},
        )
    assert traced_refusals(mark) == [
        (ApiRefusedArea.LANGUAGE, 404),
        (ApiRefusedArea.LANGUAGE, 503),
    ]
