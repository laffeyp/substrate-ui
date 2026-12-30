# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A review. One reviewer per style, each a run session in a detached worktree at the target with
read-only tools, for one turn; its reply is the review."""

from __future__ import annotations

from pathlib import Path

import pytest

from substrate_testing.tool_arguments import run_decoded
from substrate import Initial, Runtime, read_record
from substrate_tools.tool import Tool, ToolContext
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.build_and_review_runs.run_specification import RunDriver
from topologies.session.model_drivers.context_window import ContextSource
from topologies.session.model_drivers.context_window import ContextWindow
from topologies.session.build_and_review_runs.run_table import CallerRuns
from run_waits import wait_until_ended
from topologies.session.build_and_review_runs.run_table import RunTable
from topologies.session.build_and_review_runs.review import REVIEW_STYLES
from topologies.session.build_and_review_runs.review import REVIEW_TOOLS
from topologies.session.build_and_review_runs.review import make_review_tool
from topologies.session.build_and_review_runs.review import resolve_target
from topologies.session.build_and_review_runs.review import start_review
from topologies.session.build_and_review_runs.review import style_text
from topologies.session.session_vocabulary.kinds import RunOutcome
from topologies.session.workspace_access.git_rules import ensure_repository
from support.session_build import session_config
import asyncio
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.build_and_review_runs.run_tool import make_run_tool
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from substrate_tools.tool_arguments import named_to_positional
from support.git_commands import git_value
from support.session_turns import record_events

_WINDOW = ContextWindow(8192, ContextSource.FIXED)

CALLER = ParentLink("caller")
CALLING_SESSION = ParentLink("s_caller")


def _repo_with_branch(tmp_path: Path) -> Path:
    repo = tmp_path / "repo"
    repo.mkdir()
    (repo / "a.py").write_text("x = 1\n")
    ensure_repository(repo)
    git_value(repo, "checkout", "-qb", "feature")
    (repo / "a.py").write_text("x = 2\n")
    (repo / "b.py").write_text("y = x / 0\n")
    git_value(repo, "add", "-A")
    git_value(repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "feature")
    git_value(repo, "checkout", "-q", "-")
    return repo


def _start(
    table: RunTable, tmp_path: Path, repo: Path, target: str, styles: list[str]
) -> list[str]:
    return start_review(
        CallerRuns(table, CALLER, worktrees=tmp_path / "wt", records=tmp_path / "records"),
        run_id="r_rev",
        repo=repo,
        target=target,
        styles=styles,
        focus="the division",
        driver=RunDriver("deterministic", _WINDOW, lambda _wt: DeterministicResponder(seed=0), ""),
    )


def test_each_style_has_its_text() -> None:
    assert REVIEW_STYLES == ("defects", "design", "security")
    for style in REVIEW_STYLES:
        assert len(style_text(style)) > 200
    with pytest.raises(ValueError, match="style must be one of"):
        style_text("vibes")


def test_a_branch_target_is_its_changes_since_it_left_head(tmp_path: Path) -> None:
    repo = _repo_with_branch(tmp_path)
    head, changed, diff = resolve_target(repo, "feature")
    assert head == "feature" and sorted(changed) == ["a.py", "b.py"]
    assert "+y = x / 0" in diff
    assert resolve_target(repo, "a.py") == ("HEAD", ["a.py"], "")
    base = git_value(repo, "rev-parse", "HEAD")
    head, changed, _ = resolve_target(repo, f"{base}..feature")
    assert head == "feature" and sorted(changed) == ["a.py", "b.py"]


def test_one_reviewer_per_style_each_ends_done_with_its_review(tmp_path: Path) -> None:
    repo = _repo_with_branch(tmp_path)
    table = RunTable()
    run_ids = _start(table, tmp_path, repo, "feature", ["defects", "security"])
    assert run_ids == ["r_rev-defects", "r_rev-security"]
    for rid in run_ids:
        wait_until_ended(table, CALLER, rid)
    ended = {e.run_id: e for e in table.drain_ended(CALLER)}
    assert set(ended) == set(run_ids)
    for rid, style in zip(run_ids, ["defects", "security"]):
        e = ended[rid]
        assert e.outcome is RunOutcome.DONE and e.report is not None
        assert e.report.reply.strip()
        assert e.report.files == []
        assert e.report.branch is None
        wt = tmp_path / "wt" / rid
        assert (wt / "b.py").read_text() == "y = x / 0\n"
        assert git_value(wt, "rev-parse", "--abbrev-ref", "HEAD") == "HEAD"
        events = read_record(tmp_path / "records" / rid)
        suite = next(ev for ev in events if ev["kind"] == "PromptFragment")
        assert suite["payload"]["provenance"]["tool_names"] == sorted(REVIEW_TOOLS)
        first = next(ev for ev in events if ev["kind"] == "UserMessage")
        text = first["payload"]["text"]
        assert style_text(style).strip()[:80] in text
        assert "the division" in text and "+y = x / 0" in text
    assert git_value(repo, "rev-parse", "--abbrev-ref", "HEAD") != "feature"


def test_an_unknown_style_starts_nothing(tmp_path: Path) -> None:
    repo = _repo_with_branch(tmp_path)
    table = RunTable()
    with pytest.raises(ValueError, match="style must be one of"):
        _start(table, tmp_path, repo, "feature", ["defects", "vibes"])
    assert not (tmp_path / "wt").exists()
    assert table.drain_ended(CALLER) == []


def test_the_review_tool_reads_the_form() -> None:
    calls: list[tuple[str, list[str], str]] = []

    def _start(target: str, styles: list[str], focus: str, _ctx: object = None) -> list[str]:
        calls.append((target, styles, focus))
        return [f"r-{s}" for s in styles]

    tool = make_review_tool(_start)
    out = run_decoded(tool, [{"target": "feature"}])
    assert (out["runs"], out["styles"]) == (["r-defects"], ["defects"]) and "report comes" in out[
        "next"
    ]
    run_decoded(tool, [{"target": "main..x", "styles": ["design"], "focus": "names"}])
    assert calls[-1] == ("main..x", ["design"], "names")
    with pytest.raises(ValueError, match="target"):
        run_decoded(tool, [{}])
    assert tool.schema is not None and set(REVIEW_TOOLS) == {
        "read_file",
        "list_dir",
        "glob",
        "grep",
    }


def _review_tool(tmp_path: Path, repo: Path, table: RunTable, *, waits: bool) -> Tool:
    def start(target: str, styles: list[str], focus: str, ctx: ToolContext | None) -> list[str]:
        runs = CallerRuns(
            table,
            CALLING_SESSION,
            worktrees=tmp_path / "wt",
            records=tmp_path / "records",
            tool_context=ctx,
        )
        started = start_review(
            runs,
            run_id="r_c",
            repo=repo,
            target=target,
            styles=styles,
            focus=focus,
            driver=RunDriver(
                "deterministic", _WINDOW, lambda _wt: DeterministicResponder(seed=0), ""
            ),
        )
        for run_id in started if waits else ():
            wait_until_ended(table, CALLING_SESSION, run_id)
        return started

    return make_review_tool(start)


def _caller_turn(root: Path, repo: Path, table: RunTable, tool: Tool, text: str, turn: int) -> None:
    review = ("review", [{"target": "feature", "styles": ["defects", "design"]}])
    topology = SessionTopology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            context_window=8192,
            tools={"review": tool},
            session_id=CALLING_SESSION.session_id,
            workspace_path=str(repo),
            script=[review] if turn == 0 else [],
            runs=table,
        )
    )
    message = UserMessage(text=text, turn_index=turn, assembled_prompt="", slash_source="chat")
    runtime = Runtime(root, persistent=True)
    asyncio.run(runtime.resume_with(topology, Initial(SESSION_INPUT, message)))


@pytest.mark.parametrize("ended_before_the_turn_returns", [False, True])
def test_a_caller_starts_two_reviews_and_reads_both(
    tmp_path: Path, *, ended_before_the_turn_returns: bool
) -> None:
    repo = _repo_with_branch(tmp_path)
    table = RunTable()
    tool = _review_tool(tmp_path, repo, table, waits=ended_before_the_turn_returns)
    root = tmp_path / "caller"

    _caller_turn(root, repo, table, tool, "review it", 0)
    for run_id in ("r_c-defects", "r_c-design"):
        wait_until_ended(table, CALLING_SESSION, run_id)
    _caller_turn(root, repo, table, tool, "and?", 1)

    events = record_events(root)
    starts = {e["payload"]["run_id"] for e in events if e["kind"] == "TopologyRunStarted"}
    ends = {e["payload"]["run_id"]: e["payload"] for e in events if e["kind"] == "TopologyRunEnded"}
    assert starts == set(ends) == {"r_c-defects", "r_c-design"}
    told = [e["payload"]["text"] for e in events if e["kind"] == "PromptComposed"][-1]
    for run_id, payload in ends.items():
        reply = payload["report"]["reply"].strip()
        assert payload["outcome"] == "done" and reply
        assert f"[run {run_id} (review) ended done: {reply}" in told


def test_a_models_named_call_reaches_review_and_run_as_one_dict(tmp_path: Path) -> None:
    seen: list[tuple[str, list[str], str]] = []
    review = make_review_tool(lambda t, s, f, _c: seen.append((t, s, f)) or ["r"])
    run = make_run_tool(ParentLink("s_nobody"))
    suite = {"review": review, "run": run}
    run_decoded(review, named_to_positional("review", {"target": "feature", "focus": "x"}, suite))
    assert seen == [("feature", ["defects"], "x")]
    with pytest.raises(ValueError, match="no run 'r_none'; this session has no runs"):
        run_decoded(run, named_to_positional("run", {"run_id": "r_none", "action": "stop"}, suite))
