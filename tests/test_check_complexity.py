# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Complexity verdicts on fixture data and source discovery through Ruff on a scratch tree."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import check_complexity as cc
import pytest
from _gate_repositories import git
from baselines import entries
from python_sources import python_sources


def _finding(path: Path, name: str, complexity: int, row: int, code: str = "C901") -> dict:
    return {
        "code": code,
        "filename": str(path),
        "message": f"`{name}` is too complex ({complexity} > 10)",
        "location": {"row": row, "column": 5},
    }


@pytest.fixture
def repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    git(tmp_path, "init", "-q")
    (tmp_path / "scripts").mkdir()
    monkeypatch.setattr(cc, "ROOT", tmp_path)
    monkeypatch.setattr(cc, "BASELINE", tmp_path / "scripts" / "complexity_baseline.json")
    monkeypatch.setattr(entries, "ENTRIES", tmp_path / "entries")
    return tmp_path


def _module(repo: Path) -> Path:
    path = repo / "a.py"
    path.write_text(
        "import os\n"
        "def big():\n"
        "    return os\n"
        "\n"
        "class Box:\n"
        "    def method(self):\n"
        "        return 1\n"
        "\n"
        "    class Nested:\n"
        "        async def far(self):\n"
        "            return 2\n"
        "\n"
        "def outer():\n"
        "    def inner():\n"
        "        return 3\n"
        "    return inner\n",
        encoding="utf-8",
    )
    return path


def test_qualified_names_gives_class_method_nested_and_inner(repo: Path) -> None:
    names = cc.qualified_names(_module(repo))
    assert names == {
        2: "big",
        6: "Box.method",
        10: "Box.Nested.far",
        13: "outer",
        14: "outer.inner",
    }


def test_a_function_over_the_limit_and_not_in_the_baseline_fails() -> None:
    found = {("a.py", "big"): (12, 2)}
    assert cc.failures(found, {}) == ["a.py:2 big complexity 12 (not in baseline)"]


def test_a_baselined_function_whose_complexity_rose_fails() -> None:
    found = {("a.py", "big"): (14, 2)}
    assert cc.failures(found, {("a.py", "big"): 12}) == ["a.py:2 big complexity 14 (baseline 12)"]


def test_a_baselined_function_at_its_number_passes() -> None:
    assert cc.failures({("a.py", "big"): (12, 2)}, {("a.py", "big"): 12}) == []


def test_a_baselined_function_below_its_number_fails() -> None:
    found = {("a.py", "other"): (11, 30)}
    assert cc.failures(found, {("a.py", "other"): 15}) == [
        "a.py:30 other complexity 11 (baseline 15)"
    ]


def test_a_stale_entry_fails_with_line_zero() -> None:
    out = cc.failures({}, {("a.py", "gone"): 13})
    assert out == ["a.py:0 gone complexity 13 (stale)"]


def test_failures_come_out_sorted_by_path_then_name_findings_before_stale() -> None:
    found = {("b.py", "z"): (11, 1), ("a.py", "y"): (11, 2)}
    out = cc.failures(found, {("c.py", "w"): 10})
    assert [line.split(" ")[0] for line in out] == ["a.py:2", "b.py:1", "c.py:0"]


def test_pruned_drops_stale_lowers_and_never_adds_or_raises() -> None:
    baseline = {
        ("a.py", "kept"): 12,
        ("a.py", "simpler"): 15,
        ("a.py", "gone"): 11,
        ("a.py", "rose"): 11,
    }
    found = {
        ("a.py", "kept"): (12, 1),
        ("a.py", "simpler"): (13, 2),
        ("a.py", "rose"): (20, 3),
        ("a.py", "new"): (30, 4),
    }
    assert cc.pruned(found, baseline) == {
        ("a.py", "kept"): 12,
        ("a.py", "simpler"): 13,
        ("a.py", "rose"): 11,
    }


def test_load_baseline_is_empty_without_a_file_and_round_trips_write(repo: Path) -> None:
    assert cc.load_baseline() == {}
    entries = {("b.py", "f"): 12, ("a.py", "g"): 11}
    cc.write_baseline(entries)
    assert cc.load_baseline() == entries
    document = json.loads(cc.BASELINE.read_text(encoding="utf-8"))
    assert document["limit"] == 10
    assert [e["path"] for e in document["functions"]] == ["a.py", "b.py"]
    assert cc.BASELINE.read_text(encoding="utf-8").endswith("}\n")


def test_current_findings_names_by_line_and_skips_other_codes(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = _module(repo)
    monkeypatch.setattr(
        cc,
        "run_ruff",
        lambda: [
            _finding(path, "method", 12, 6),
            _finding(path, "inner", 11, 14),
            _finding(path, "unknown", 13, 99),
            _finding(path, "big", 40, 2, code="E501"),
        ],
    )
    assert cc.current_findings() == {
        ("a.py", "Box.method"): (12, 6),
        ("a.py", "outer.inner"): (11, 14),
        ("a.py", "unknown"): (13, 99),
    }


def test_an_unrecognised_c901_message_exits_naming_it(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = _module(repo)
    bad = _finding(path, "big", 12, 2)
    bad["message"] = "too complicated"
    monkeypatch.setattr(cc, "run_ruff", lambda: [bad])
    with pytest.raises(SystemExit) as raised:
        cc.current_findings()
    assert "unrecognised C901 message: 'too complicated'" in str(raised.value)


def _fake_run(returncode: int, stdout: str, stderr: str = "") -> object:
    real_run = subprocess.run

    def run(
        command: list[str], **kwargs: object
    ) -> SimpleNamespace | subprocess.CompletedProcess[bytes]:
        if command[0] == "git":
            return real_run(command, **kwargs)
        run.command = command  # type: ignore[attr-defined]
        run.kwargs = kwargs  # type: ignore[attr-defined]
        return SimpleNamespace(returncode=returncode, stdout=stdout, stderr=stderr)

    return run


def test_run_ruff_passes_the_limit_and_the_modules_and_parses_the_json(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _module(repo)
    (repo / "scripts" / "b_tool.py").write_text("", encoding="utf-8")
    (repo / "scripts" / "a_tool.py").write_text("", encoding="utf-8")
    git(repo, "add", ".")
    fake = _fake_run(0, '[{"code": "C901"}]')
    monkeypatch.setattr(subprocess, "run", fake)
    assert cc.run_ruff() == [{"code": "C901"}]
    command = fake.command  # type: ignore[attr-defined]
    assert command[command.index("--select") + 1] == "C901"
    assert command[command.index("--config") + 1] == "lint.mccabe.max-complexity = 10"
    assert "--exit-zero" in command
    files = command[command.index("--") + 1 :]
    assert files == ["a.py", "scripts/a_tool.py", "scripts/b_tool.py"]
    assert fake.kwargs["cwd"] == repo  # type: ignore[attr-defined]


def test_run_ruff_passes_nested_files_under_packages_and_scripts(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (repo / "daemon" / "sessions").mkdir(parents=True)
    (repo / "daemon" / "__init__.py").touch()
    (repo / "daemon" / "sessions" / "turn.py").write_text("", encoding="utf-8")
    (repo / "orchestration" / "turns").mkdir(parents=True)
    (repo / "orchestration" / "turns" / "queue.py").write_text("", encoding="utf-8")
    (repo / "orchestration" / "__init__.py").touch()
    (repo / "command_line").mkdir()
    (repo / "command_line" / "__init__.py").touch()
    (repo / "command_line" / "chat.py").write_text("", encoding="utf-8")
    (repo / "scripts" / "nested").mkdir()
    (repo / "scripts" / "nested" / "tool.py").touch()
    git(repo, "add", ".")
    fake = _fake_run(0, "[]")
    monkeypatch.setattr(subprocess, "run", fake)
    cc.run_ruff()
    command = fake.command  # type: ignore[attr-defined]
    files = command[command.index("--") + 1 :]
    assert files == [
        "command_line/__init__.py",
        "command_line/chat.py",
        "daemon/__init__.py",
        "daemon/sessions/turn.py",
        "orchestration/__init__.py",
        "orchestration/turns/queue.py",
        "scripts/nested/tool.py",
    ]


def test_run_ruff_exits_when_ruff_itself_fails(repo: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _module(repo)
    git(repo, "add", "a.py")
    monkeypatch.setattr(subprocess, "run", _fake_run(2, "", "boom\n"))
    with pytest.raises(SystemExit) as raised:
        cc.run_ruff()
    assert str(raised.value) == "check_complexity: ruff exited 2: boom"


@pytest.mark.parametrize("report", ["{}", '[{"code": null}]'])
def test_run_ruff_rejects_a_report_without_valid_diagnostics(
    repo: Path, monkeypatch: pytest.MonkeyPatch, report: str
) -> None:
    _module(repo)
    git(repo, "add", "a.py")
    monkeypatch.setattr(subprocess, "run", _fake_run(0, report))
    with pytest.raises(SystemExit, match="expected a JSON list of diagnostics from ruff"):
        cc.run_ruff()


def test_ruff_reports_new_modules_and_stops_reporting_deleted_ones(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    violation = "def planted():\n" + "    if True:\n        pass\n" * 10
    included = ["fresh_module.py", "fresh_package/nested/module.py"]
    excluded = [
        "signals_gen.py",
        "harness/fixtures/module.py",
        "build/module.py",
        "fresh_package/node_modules/module.py",
        "captures/module.py",
    ]
    for relative in included + excluded:
        path = repo / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(violation, encoding="utf-8")
    for package in ("fresh_package", "fresh_package/nested", "harness", "build", "captures"):
        (repo / package / "__init__.py").touch()

    git(repo, "add", "-f", ".")
    (repo / ".gitignore").write_text("ignored.py\n", encoding="utf-8")
    (repo / "ignored.py").write_text(violation, encoding="utf-8")
    (repo / "scratch.py").write_text(violation, encoding="utf-8")

    assert cc.main([]) == 1
    assert capsys.readouterr().out.splitlines() == [
        f"{relative}:1 planted complexity 11 (not in baseline)" for relative in included
    ]

    (repo / "fresh_module.py").unlink()
    assert cc.main([]) == 1
    assert capsys.readouterr().out.splitlines() == [
        "fresh_package/nested/module.py:1 planted complexity 11 (not in baseline)"
    ]
    (repo / "fresh_package" / "nested" / "module.py").unlink()
    assert cc.main([]) == 0
    assert capsys.readouterr().out == ""
    assert not cc.BASELINE.exists()


def test_python_sources_handles_git_path_delimiters_and_ignores_symlinks(repo: Path) -> None:
    unusual = 'quoted "name"\nmodule.py'
    (repo / unusual).touch()
    (repo / "linked.py").symlink_to(repo / unusual)
    nested = repo / "scripts" / "nested"
    nested.mkdir()
    (nested / "replacement.py").touch()
    (nested / "live.py").touch()
    (nested / "linked.py").touch()
    orphan = repo / "orphan"
    orphan.mkdir()
    (orphan / "module.py").touch()
    git(repo, "add", ".")
    (orphan / "__init__.py").touch()
    (nested / "linked.py").unlink()
    (nested / "linked.py").symlink_to(nested / "live.py")
    moved = repo / "moved"
    nested.rename(moved)
    nested.symlink_to(moved, target_is_directory=True)

    assert python_sources(repo) == [unusual]

    nested.unlink()
    moved.rename(nested)
    (nested / "replacement.py").unlink()
    (nested / "replacement.py").mkdir()
    assert python_sources(repo) == [unusual, "scripts/nested/live.py"]


def test_python_sources_reports_git_failure(tmp_path: Path) -> None:
    with pytest.raises(SystemExit, match="git ls-files exited .*not a git repository"):
        python_sources(tmp_path)


def _ruff_reports(
    monkeypatch: pytest.MonkeyPatch, repo: Path, rows: list[tuple[str, int, int]]
) -> None:
    path = repo / "a.py"
    monkeypatch.setattr(
        cc, "run_ruff", lambda: [_finding(path, name, n, row) for name, n, row in rows]
    )


def test_main_exits_0_when_findings_match_the_baseline(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _module(repo)
    cc.write_baseline({("a.py", "big"): 12})
    _ruff_reports(monkeypatch, repo, [("big", 12, 2)])
    assert cc.main([]) == 0
    assert capsys.readouterr().out == ""


def test_main_exits_1_and_prints_each_failure(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _module(repo)
    cc.write_baseline({("a.py", "big"): 12, ("a.py", "gone"): 11})
    _ruff_reports(monkeypatch, repo, [("big", 13, 2), ("method", 11, 6)])
    assert cc.main([]) == 1
    assert capsys.readouterr().out.splitlines() == [
        "a.py:6 Box.method complexity 11 (not in baseline)",
        "a.py:2 big complexity 13 (baseline 12)",
        "a.py:0 gone complexity 11 (stale)",
    ]


def test_main_without_prune_never_writes(repo: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _module(repo)
    _ruff_reports(monkeypatch, repo, [("big", 12, 2)])
    assert cc.main([]) == 1
    assert not cc.BASELINE.exists()


def test_main_prune_writes_the_first_baseline_from_every_finding(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _module(repo)
    _ruff_reports(monkeypatch, repo, [("big", 12, 2), ("method", 14, 6)])
    assert cc.main(["--prune"]) == 0
    assert "check_complexity: wrote scripts/complexity_baseline.json" in capsys.readouterr().out
    assert cc.load_baseline() == {("a.py", "big"): 12, ("a.py", "Box.method"): 14}


def test_main_prune_lowers_and_drops_but_does_not_add_or_raise(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _module(repo)
    cc.write_baseline({("a.py", "big"): 15, ("a.py", "gone"): 11})
    _ruff_reports(monkeypatch, repo, [("big", 12, 2), ("method", 14, 6)])
    assert cc.main(["--prune"]) == 1
    out = capsys.readouterr().out
    assert "a.py:6 Box.method complexity 14 (not in baseline)" in out
    assert cc.load_baseline() == {("a.py", "big"): 12}
