# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What the four re-read endpoints answer today (sprint 654; connection refactor stage 1).

The pane re-reads four things from the daemon after frames arrive: `GET /api/session/<id>/tasks`,
`/runs`, `/children` and `/language` (`web/vm/session_controller.ts` `refreshTasks`, `refreshRuns`,
`refreshChildren`, `loadLanguage`). Stage 7 replaces each re-read with a fold the window host keeps over
the pane's frames, and proves the fold equal to the endpoint's answer. This file states each answer as
`server.py` gives it now, so a fold that differs fails against a reference, not against a memory.

The records are written here, by the server's own routes and the kernel's writer: a deterministic session
whose script starts three background commands, two delegate children and a build, then a second turn that
lets the session hear of the command and the build that ended. Nothing is copied from a machine. Where a
value is the machine's (a pid, a wall-clock time, a path under the state root) the test pins its relation
to the record instead of its digits: the pid is the one the `ToolResult` holds, the path is the state
root's `bash/<sha1 of the session id>/<task id>.out`, a line's `t` is its frame's `t`.

What the answers hold, and from what:
- tasks: the daemon's `TaskTable`, in start order, one row per background command of the session. The
  record holds the start (a `ToolResult` with the task id and pid) and the end (`BackgroundTaskEnded`);
  a task that still runs has no end frame, and its runtime is read from the clock.
- runs: the daemon's `RunTable`, in start order; the record holds `TopologyRunStarted` and, once the
  session's next model step has run, `TopologyRunEnded`. A run's `running` and `outcome` are the table's.
- children: the registry's manifests whose parent is the session, oldest first; the record holds each
  child's `session_id` in the `ToolResult` of its `delegate` call.
- language: the kernel's `language_view` over the record, whole.

Each answer's refusals are pinned with the server's trace (API_REFUSED, its area and status).
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
from _serving import call, serving

import server
from daemon import paths
from daemon.drivers import cli_versions
from daemon.sessions import build as sessions_build
from signals_gen import ApiRefusedArea, Signal
from substrate_boundary import api, build, language_view, workspace

TRACE = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"

# A CLI that sleeps before it answers, so a build is still running when the test reads its row.
_SLEEPS = [
    sys.executable,
    "-c",
    "import json, time; time.sleep(30); print(json.dumps({'type': 'result', 'result': 'late', 'usage': {}}))",
]


def _wait_for(condition: Callable[[], bool], what: str, seconds: float = 30.0) -> None:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.02)
    raise AssertionError(f"never happened: {what}")


def _mark() -> int:
    return len(TRACE.read_text().splitlines()) if TRACE.exists() else 0


def _refusals(mark: int) -> list[tuple[str, int]]:
    """Each API_REFUSED since `mark` as (area, status). Its `cause` (handler and line) is not pinned."""
    if not TRACE.exists():
        return []
    records = [json.loads(x) for x in TRACE.read_text().splitlines()[mark:]]
    return [
        (r["payload"]["area"], r["payload"]["status"])
        for r in records
        if r["name"] == Signal.API_REFUSED
    ]


def _frames(record_root: str | Path) -> list[dict[str, Any]]:
    return list(api.read_record(Path(record_root), resolve_blobs=True))


def _of_kind(frames: list[dict[str, Any]], kind: str) -> list[dict[str, Any]]:
    return [f for f in frames if f["kind"] == kind]


# ---------------------------------------------------------------- the busy session

# Turn 0 runs this script: a command that exits, two that keep running, two delegate children, a build.
SCRIPT: list[list[Any]] = [
    ["bash", ["echo hi", 120, True]],
    ["bash", ["sleep 600", 120, True]],
    ["bash", ["sleep 601", 120, True]],
    ["delegate", ["first child"]],
    ["delegate", ["second child"]],
    ["build", ["change a.py"]],
]


@dataclass
class Busy:
    """One served console and one session after two turns."""

    app: server.App
    base: str
    sid: str
    record_root: Path
    frames: list[dict[str, Any]]
    tasks_started: list[
        dict[str, Any]
    ]  # the `output` of each background `bash` ToolResult, in order

    def url(self, rest: str) -> str:
        return f"{self.base}/api/session/{self.sid}/{rest}"


@pytest.fixture(scope="module")
def busy(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Busy]:
    root = tmp_path_factory.mktemp("reread")
    ws = root / "ws"
    ws.mkdir()
    (ws / "a.py").write_text("x = 1\n")
    app = server.App()
    app.install_registry(base=root / "sessions")
    with serving(app) as base:
        status, made = call(
            "POST",
            base + "/api/session",
            {"driver": "deterministic", "workspace": str(ws), "driver_params": {"script": SCRIPT}},
        )
        assert status == 200, made
        sid = made["session_id"]
        status, body = call("POST", f"{base}/api/session/{sid}/turn", {"text": "go"}, timeout=120)
        assert status == 200, body
        # The build runs on its own thread; the next model step reports it only once it has ended.
        _wait_for(
            lambda: not any(app.runs.running(sid, r["run_id"]) for r in app.runs.listing(sid)),
            "the build ended",
        )
        record_root = Path(app.registry.get(sid).record_root)  # type: ignore[union-attr]
        started = [
            f["payload"]["output"]
            for f in _of_kind(_frames(record_root), "ToolResult")
            if f["payload"]["tool"] == "bash" and "task_id" in f["payload"]["output"]
        ]
        # The app stops the third command from its tasks list; the session hears of it on turn 1.
        stop = f"{base}/api/session/{sid}/tasks/{started[2]['task_id']}/stop"
        status, body = call("POST", stop, {})
        assert status == 200, body
        status, body = call(
            "PATCH",
            f"{base}/api/session/{sid}",
            {"driver_params": {"script": [["bash", ["echo two"]]]}, "length": "terse"},
        )
        assert status == 200, body
        status, body = call(
            "POST", f"{base}/api/session/{sid}/turn", {"text": "again"}, timeout=120
        )
        assert status == 200, body
        try:
            yield Busy(app, base, sid, record_root, _frames(record_root), started)
        finally:
            app.tasks.stop_owner(sid, "test teardown")


# ---------------------------------------------------------------- tasks


def test_tasks_answer_one_row_per_background_command_in_start_order(busy: Busy) -> None:
    status, body = call("GET", busy.url("tasks"))
    assert status == 200
    assert list(body) == ["tasks"]
    rows = body["tasks"]
    out_dir = (
        Path(os.environ["SUBSTRATE_HOME"])
        / "bash"
        / hashlib.sha1(busy.sid.encode(), usedforsecurity=False).hexdigest()[:16]
    )
    assert [r["command"] for r in rows] == ["echo hi", "sleep 600", "sleep 601"]
    assert [r["task_id"] for r in rows] == [o["task_id"] for o in busy.tasks_started]
    for row in rows:
        # Nine keys, in this order.
        assert list(row) == [
            "task_id",
            "command",
            "status",
            "exit",
            "stopped_because",
            "pid",
            "runtime_s",
            "stdout_file",
            "stderr_file",
        ]
        assert row["stdout_file"] == str(out_dir / f"{row['task_id']}.out")
        assert row["stderr_file"] == str(out_dir / f"{row['task_id']}.err")
    # The pid and the paths are the ones the start's ToolResult holds.
    assert [r["pid"] for r in rows] == [o["pid"] for o in busy.tasks_started]
    assert [(r["stdout_file"], r["stderr_file"]) for r in rows] == [
        (o["stdout_file"], o["stderr_file"]) for o in busy.tasks_started
    ]
    exited, running, stopped = rows
    assert (exited["status"], exited["exit"], exited["stopped_because"]) == ("exited", 0, None)
    assert (running["status"], running["exit"], running["stopped_because"]) == (
        "running",
        None,
        None,
    )
    assert (stopped["status"], stopped["exit"], stopped["stopped_because"]) == (
        "stopped",
        None,
        "stopped from the app",
    )
    # A task that ended reports what its BackgroundTaskEnded frame holds; the one still running has none.
    ended = {
        f["payload"]["task_id"]: f["payload"] for f in _of_kind(busy.frames, "BackgroundTaskEnded")
    }
    assert set(ended) == {exited["task_id"], stopped["task_id"]}
    for row in (exited, stopped):
        frame = ended[row["task_id"]]
        assert row["runtime_s"] == frame["runtime_s"]
        assert (row["status"], row["exit"], row["stopped_because"], row["command"]) == (
            frame["status"],
            frame["exit"],
            frame["stopped_because"],
            frame["command"],
        )
    # A task still running reports a runtime that grows; every other field of every row stays.
    assert isinstance(running["runtime_s"], float)
    time.sleep(0.15)
    _status, later = call("GET", busy.url("tasks"))
    assert later["tasks"][0] == exited and later["tasks"][2] == stopped
    assert later["tasks"][1]["runtime_s"] > running["runtime_s"]
    assert {k: v for k, v in later["tasks"][1].items() if k != "runtime_s"} == {
        k: v for k, v in running.items() if k != "runtime_s"
    }


def test_tasks_of_a_session_with_none_and_of_one_the_daemon_does_not_know(
    app: server.App, tmp_path: Path
) -> None:
    app.install_registry(base=tmp_path / "sessions")
    mark = _mark()
    with serving(app) as base:
        _s, made = call("POST", base + "/api/session", {"driver": "deterministic"})
        status, body = call("GET", f"{base}/api/session/{made['session_id']}/tasks")
        assert (status, body) == (200, {"tasks": []})
        status, body = call("GET", f"{base}/api/session/s_nope/tasks")
        assert (status, body) == (404, {"error": "unknown session 's_nope'"})
    assert _refusals(mark) == [(ApiRefusedArea.TASKS, 404)]
    # No registry yet: every session is unknown.
    with serving(server.App()) as base:
        status, body = call("GET", f"{base}/api/session/s_nope/tasks")
        assert (status, body) == (404, {"error": "unknown session 's_nope'"})


# ---------------------------------------------------------------- runs


def test_runs_answer_the_build_the_session_started(busy: Busy) -> None:
    status, body = call("GET", busy.url("runs"))
    assert status == 200
    assert list(body) == ["runs"]
    (started,) = _of_kind(busy.frames, "TopologyRunStarted")
    (ended,) = _of_kind(busy.frames, "TopologyRunEnded")
    run_id = started["payload"]["run_id"]
    assert run_id.startswith("r_") and ended["payload"]["run_id"] == run_id
    home = Path(os.environ["SUBSTRATE_HOME"])
    assert body["runs"] == [
        {
            "run_id": run_id,
            "topology": "build",
            "sessions": [
                {
                    "session_id": f"s_{run_id}",
                    "role": "worker",
                    "record_root": str(home / "sessions" / "runs" / run_id),
                }
            ],
            "running": False,
            "outcome": "done",
        }
    ]
    # Each field of the row is a field of the start frame (sessions) or the end frame (outcome).
    row = body["runs"][0]
    assert list(row) == ["run_id", "topology", "sessions", "running", "outcome"]
    assert row["sessions"] == started["payload"]["sessions"]
    assert (row["topology"], row["outcome"]) == (
        started["payload"]["topology"],
        ended["payload"]["outcome"],
    )
    # The tool call's result names the same run, and the end frame is written by a later model step.
    (build_result,) = [
        f for f in _of_kind(busy.frames, "ToolResult") if f["payload"]["tool"] == "build"
    ]
    assert build_result["payload"]["output"]["run_id"] == run_id
    assert ended["seq"] > started["seq"]


def test_a_run_that_is_still_working_answers_running_with_no_outcome_then_stopped(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sessions = tmp_path / "sessions"
    sessions.mkdir()
    monkeypatch.setattr(paths, "sessions_base", lambda: sessions)
    monkeypatch.setattr(cli_versions, "cli_command", lambda app, name, version=None: list(_SLEEPS))
    app.install_registry(base=sessions)
    repo = tmp_path / "repo"
    repo.mkdir()
    (repo / "a.py").write_text("x = 1\n")
    workspace.ensure_repository(repo)
    caller = app.registry.create(  # type: ignore[union-attr]
        session_id="s_caller_654",
        name=None,
        driver="claude",
        workspace=str(repo),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    run_id, _branch = sessions_build._start_build(app, caller, build.Card(task="look at a.py"))
    row = {
        "run_id": run_id,
        "topology": "build",
        "sessions": [
            {
                "session_id": f"s_{run_id}",
                "role": "worker",
                "record_root": str(sessions / "runs" / run_id),
            }
        ],
    }
    with serving(app) as base:
        status, body = call("GET", f"{base}/api/session/s_caller_654/runs")
        assert (status, body) == (200, {"runs": [{**row, "running": True, "outcome": None}]})
        status, stopped = call("POST", f"{base}/api/session/s_caller_654/runs/{run_id}/stop", {})
        assert status == 200
        _wait_for(lambda: not app.runs.running("s_caller_654", run_id), "the stop ended the build")
        status, body = call("GET", f"{base}/api/session/s_caller_654/runs")
        assert (status, body) == (200, {"runs": [{**row, "running": False, "outcome": "stopped"}]})
        assert list(stopped) == ["runs"] and stopped["runs"][0]["run_id"] == run_id
    app.runs.drain_ended("s_caller_654")


def test_runs_of_a_session_with_none_and_of_one_the_daemon_does_not_know(
    app: server.App, tmp_path: Path
) -> None:
    app.install_registry(base=tmp_path / "sessions")
    mark = _mark()
    with serving(app) as base:
        _s, made = call("POST", base + "/api/session", {"driver": "deterministic"})
        status, body = call("GET", f"{base}/api/session/{made['session_id']}/runs")
        assert (status, body) == (200, {"runs": []})
        status, body = call("GET", f"{base}/api/session/s_nope/runs")
        assert (status, body) == (404, {"error": "unknown session 's_nope'"})
    assert _refusals(mark) == [(ApiRefusedArea.RUNS, 404)]


# ---------------------------------------------------------------- children


def test_children_answer_the_delegate_children_oldest_first(busy: Busy) -> None:
    status, body = call("GET", busy.url("children"))
    assert status == 200
    assert list(body) == ["children"]
    delegated = [
        f["payload"]["output"]
        for f in _of_kind(busy.frames, "ToolResult")
        if f["payload"]["tool"] == "delegate"
    ]
    assert len(delegated) == 2
    rows = body["children"]
    # The order is the order the calls ran; the ids are the ones the calls returned.
    assert [r["session_id"] for r in rows] == [d["session_id"] for d in delegated]
    for row, result in zip(rows, delegated, strict=True):
        assert list(row) == ["session_id", "name", "driver", "created_at"]
        assert (row["name"], row["driver"]) == (None, "deterministic")
        manifest = busy.app.registry.get(row["session_id"])  # type: ignore[union-attr]
        assert manifest.composite_of == busy.sid
        assert row["created_at"] == manifest.created_at and isinstance(row["created_at"], float)
        assert result["child_root"].endswith(f"{row['session_id']}/record")
    assert rows[0]["created_at"] < rows[1]["created_at"]
    # A child's own children are not listed under its parent.
    status, own = call("GET", f"{busy.base}/api/session/{rows[0]['session_id']}/children")
    assert (status, own) == (200, {"children": []})


def test_children_of_an_unknown_session_and_of_one_with_none(
    app: server.App, tmp_path: Path
) -> None:
    app.install_registry(base=tmp_path / "sessions")
    mark = _mark()
    with serving(app) as base:
        _s, made = call("POST", base + "/api/session", {"driver": "deterministic"})
        status, body = call("GET", f"{base}/api/session/{made['session_id']}/children")
        assert (status, body) == (200, {"children": []})
        status, body = call("GET", f"{base}/api/session/s_nope/children")
        assert (status, body) == (404, {"error": "unknown session 's_nope'"})
    assert _refusals(mark) == [(ApiRefusedArea.CHILDREN, 404)]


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
    (changed,) = _of_kind(frames, "SessionChanged")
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
    # Each line's seq and t are its frame's. A relation line carries the seq of the reply it measures,
    # as its LanguageProfile's `source_seq`.
    by_seq = {f["seq"]: f for f in frames}
    seqs = {
        stream: [x["seq"] for x in lines if x["stream"] == stream]
        for stream in ("user", "composed", "model", "relation")
    }
    assert seqs["user"] == [f["seq"] for f in _of_kind(frames, "UserMessage")]
    assert seqs["composed"] == [f["seq"] for f in _of_kind(frames, "PromptComposed")]
    assert seqs["model"] == [f["seq"] for f in _of_kind(frames, "ModelReply")]
    relations = [
        f["payload"]
        for f in _of_kind(frames, "LanguageProfile")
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
    # Lanes: the user and model streams, each with the thirteen watched measures; one point per text.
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
    """Twenty-two short user messages warm the detector up (20 values); a 300-word one raises an alarm
    on `words` and on `sentence_length_mean`, each recorded as a LanguageDrift and answered as a shift."""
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
        frames = _frames(app.registry.get(sid).record_root)  # type: ignore[union-attr]
    assert status == 200
    drifts = _of_kind(frames, "LanguageDrift")
    assert len(drifts) == 2
    user_seqs = [f["seq"] for f in _of_kind(frames, "UserMessage")]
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
    # A shift row is the drift frame's payload, with its seq and the turn its source text belongs to.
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
    mark = _mark()
    with serving(app) as base:
        status, body = call("GET", f"{base}/api/session/s_nope/language")
        assert (status, body) == (404, {"error": "unknown session_id 's_nope'"})
    with serving(server.App()) as base:
        status, body = call("GET", f"{base}/api/session/s_nope/language")
        assert (status, body) == (
            503,
            {"error": "session registry not initialized (boot ordering)"},
        )
    assert _refusals(mark) == [
        (ApiRefusedArea.LANGUAGE, 404),
        (ApiRefusedArea.LANGUAGE, 503),
    ]
