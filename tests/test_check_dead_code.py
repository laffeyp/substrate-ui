# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Dead-code verdicts on fixture reports and source discovery through real Vulture."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import check_dead_code as cdc
import pytest
from _gate_repositories import git
from baselines import entries


@pytest.fixture
def repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    git(tmp_path, "init", "-q")
    (tmp_path / "scripts").mkdir()
    monkeypatch.setattr(cdc, "ROOT", tmp_path)
    monkeypatch.setattr(cdc, "BASELINE", tmp_path / "scripts" / "dead_code_baseline.json")
    monkeypatch.setattr(entries, "ENTRIES", tmp_path / "entries")
    return tmp_path


def _fake_tools(
    monkeypatch: pytest.MonkeyPatch,
    knip: str = '{"issues": []}',
    vulture: str = "",
    knip_code: int = 0,
    vulture_code: int = 0,
) -> list[list[str]]:
    commands: list[list[str]] = []
    real_run = subprocess.run

    def run(
        command: list[str], **kwargs: object
    ) -> SimpleNamespace | subprocess.CompletedProcess[bytes]:
        if command[0] == "git":
            return real_run(command, **kwargs)
        commands.append(command)
        assert kwargs["cwd"] == cdc.ROOT
        if command[0] == "uvx":
            return SimpleNamespace(returncode=vulture_code, stdout=vulture, stderr="v-err\n")
        return SimpleNamespace(returncode=knip_code, stdout=knip, stderr="k-err\n")

    monkeypatch.setattr(subprocess, "run", run)
    return commands


def _knip_json(*rows: dict) -> str:
    return json.dumps({"issues": list(rows)})


def test_knip_findings_key_each_issue_by_file_kind_and_symbol(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    report = _knip_json(
        {
            "file": "web/a.ts",
            "owners": [{"name": "@x"}],
            "exports": [{"name": "dead", "line": 12, "col": 1, "pos": 3}],
            "types": [{"name": "Gone", "line": 4}],
            "enumMembers": [{"namespace": "Mode", "name": "OFF", "line": 9}],
            "duplicates": [[{"name": "b"}, {"name": "a"}]],
            "dependencies": [],
        },
        {"file": "web/b.ts", "files": [{"name": "web/b.ts"}]},
    )
    commands = _fake_tools(monkeypatch, knip=report)
    assert cdc.knip_findings() == {
        ("web/a.ts", "exports", "dead"): 12,
        ("web/a.ts", "types", "Gone"): 4,
        ("web/a.ts", "enumMembers", "Mode.OFF"): 9,
        ("web/a.ts", "duplicates", "a|b"): 0,
        ("web/b.ts", "files", "web/b.ts"): 0,
    }
    command = commands[0]
    assert command[0] == "node_modules/.bin/knip"
    assert command[command.index("--reporter") + 1] == "json"
    assert "--no-exit-code" in command


def test_knip_failing_exits_naming_it(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_tools(monkeypatch, knip_code=2)
    with pytest.raises(SystemExit) as raised:
        cdc.knip_findings()
    assert str(raised.value) == "check_dead_code: knip exited 2: k-err"


@pytest.mark.parametrize(
    ("report", "message"),
    [
        ('{"issues": {}}', "expected a JSON issues list from knip"),
        (_knip_json({}), "expected a file path for each knip issue row"),
        (_knip_json({"file": "a.ts", "exports": {}}), "expected a knip findings list"),
    ],
)
def test_knip_rejects_a_malformed_report(
    monkeypatch: pytest.MonkeyPatch, report: str, message: str
) -> None:
    _fake_tools(monkeypatch, knip=report)
    with pytest.raises(SystemExit, match=message):
        cdc.knip_findings()


def test_vulture_findings_parse_named_findings_and_unnamed_ones(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (repo / "m.py").write_text(
        "def f():\n    raise ValueError\n    yield 1  # never runs\n", encoding="utf-8"
    )
    (repo / "scripts" / "t.py").touch()
    git(repo, "add", ".")
    lines = (
        "m.py:1: unused function 'f' (60% confidence)\n"
        "scripts/t.py:7: unused variable 'x' (60% confidence, 2 lines)\n"
        "m.py:3: unreachable code after 'raise' (100% confidence, 1 line)\n"
    )
    commands = _fake_tools(monkeypatch, vulture=lines, vulture_code=3)
    assert cdc.vulture_findings() == {
        ("m.py", "unused function", "f"): 1,
        ("scripts/t.py", "unused variable", "x"): 7,
        ("m.py", "unreachable code", "yield 1  # never runs"): 3,
    }
    command = commands[0]
    assert command[:2] == ["uvx", "vulture@2.16"]
    assert command[command.index("--min-confidence") + 1] == "60"
    assert command[command.index("--") + 1 :] == ["m.py", "scripts/t.py", "vulture_whitelist.py"]


def test_vulture_clean_run_passes_only_live_source_and_the_whitelist(
    repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for relative in (
        "fresh_module.py",
        "fresh_package/__init__.py",
        "fresh_package/nested/module.py",
        "fresh_package/.venv/vendor.py",
        "harness/__init__.py",
        "harness/fixtures/__init__.py",
        "harness/fixtures/sample.py",
        "signals_gen.py",
        "vulture_whitelist.py",
    ):
        path = repo / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.touch()
    git(repo, "add", "-f", ".")
    commands = _fake_tools(monkeypatch, vulture="", vulture_code=0)
    assert cdc.vulture_findings() == {}
    expected = [
        "fresh_module.py",
        "fresh_package/__init__.py",
        "fresh_package/nested/module.py",
        "harness/__init__.py",
        "vulture_whitelist.py",
    ]
    assert commands[0][commands[0].index("--") + 1 :] == expected

    (repo / "fresh_module.py").unlink()
    assert cdc.vulture_findings() == {}
    assert commands[1][commands[1].index("--") + 1 :] == expected[1:]


def test_vulture_reports_staged_modules_and_skips_deleted_and_untracked_sources(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(cdc, "knip_findings", dict)
    (repo / "vulture_whitelist.py").touch()
    included = {
        "fresh_module.py": "planted_root",
        "fresh_package/nested/module.py": "planted_nested",
    }
    excluded = {
        "signals_gen.py": "planted_generated",
        "harness/fixtures/module.py": "planted_fixture",
        "build/module.py": "planted_build",
    }
    for relative, name in (included | excluded).items():
        path = repo / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(f"{name} = 1\n", encoding="utf-8")
    for package in ("fresh_package", "harness", "build"):
        (repo / package / "__init__.py").touch()
    git(repo, "add", "-f", ".")
    (repo / ".gitignore").write_text("ignored.py\n", encoding="utf-8")
    (repo / "ignored.py").write_text("planted_ignored = 1\n", encoding="utf-8")
    (repo / "fresh_package" / "scratch.py").write_text("planted_scratch = 1\n", encoding="utf-8")

    assert cdc.main([]) == 1
    assert capsys.readouterr().out.splitlines() == [
        f"{relative}:1 unused variable {name} (not in baseline)"
        for relative, name in included.items()
    ]
    (repo / "fresh_module.py").unlink()
    assert cdc.main([]) == 1
    assert capsys.readouterr().out.splitlines() == [
        "fresh_package/nested/module.py:1 unused variable planted_nested (not in baseline)"
    ]
    (repo / "fresh_package" / "nested" / "module.py").unlink()
    assert cdc.main([]) == 0
    assert capsys.readouterr().out == ""
    assert not cdc.BASELINE.exists()


def test_vulture_exit_3_without_findings_is_a_tool_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_tools(monkeypatch, vulture_code=3)
    with pytest.raises(SystemExit, match="vulture output is inconsistent with exit 3"):
        cdc.vulture_findings()


def test_vulture_exit_1_and_2_are_failures_of_the_tool(monkeypatch: pytest.MonkeyPatch) -> None:
    for code in (1, 2):
        _fake_tools(monkeypatch, vulture_code=code)
        with pytest.raises(SystemExit) as raised:
            cdc.vulture_findings()
        assert str(raised.value) == f"check_dead_code: vulture exited {code}: v-err"


def test_an_unrecognised_vulture_line_exits_naming_it(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_tools(monkeypatch, vulture="something went wrong\n", vulture_code=3)
    with pytest.raises(SystemExit) as raised:
        cdc.vulture_findings()
    assert "unrecognised vulture line: 'something went wrong'" in str(raised.value)


def test_current_findings_joins_both_tools(repo: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_tools(
        monkeypatch,
        knip=_knip_json({"file": "a.ts", "exports": [{"name": "e", "line": 2}]}),
        vulture="a.py:5: unused class 'C' (60% confidence)\n",
        vulture_code=3,
    )
    assert cdc.current_findings() == {
        ("a.ts", "exports", "e"): 2,
        ("a.py", "unused class", "C"): 5,
    }


def test_a_finding_not_in_the_baseline_fails() -> None:
    found = {("web/App.tsx", "exports", "zzPlant"): 134}
    assert cdc.failures(found, {}) == ["web/App.tsx:134 exports zzPlant (not in baseline)"]


def test_a_baselined_finding_passes() -> None:
    found = {("a.py", "unused function", "f"): 3}
    assert cdc.failures(found, {("a.py", "unused function", "f"): "no caller"}) == []


def test_a_stale_entry_fails_with_line_zero() -> None:
    out = cdc.failures({}, {("a.py", "unused function", "gone"): ""})
    assert out == ["a.py:0 unused function gone (stale)"]


def test_failures_come_out_sorted_findings_before_stale() -> None:
    found = {("b.ts", "types", "Z"): 1, ("a.ts", "exports", "Y"): 2}
    out = cdc.failures(found, {("c.py", "unused class", "W"): ""})
    assert [line.split(" ")[0] for line in out] == ["a.ts:2", "b.ts:1", "c.py:0"]


def test_pruned_drops_stale_keeps_notes_and_never_adds() -> None:
    baseline = {("a.ts", "exports", "kept"): "why", ("a.ts", "exports", "gone"): "old"}
    found = {("a.ts", "exports", "kept"): 1, ("a.ts", "exports", "new"): 2}
    assert cdc.pruned(found, baseline) == {("a.ts", "exports", "kept"): "why"}


def test_load_baseline_is_empty_without_a_file_and_round_trips_write(repo: Path) -> None:
    assert cdc.load_baseline() == {}
    entries = {("b.ts", "types", "T"): "note", ("a.py", "unused function", "f"): ""}
    cdc.write_baseline(entries)
    assert cdc.load_baseline() == entries
    text = cdc.BASELINE.read_text(encoding="utf-8")
    document = json.loads(text)
    assert [e["file"] for e in document["findings"]] == ["a.py", "b.ts"]
    assert "note" not in document["findings"][0]
    assert text.endswith("}\n")


def test_main_exits_0_when_findings_match_the_baseline(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    cdc.write_baseline({("a.ts", "exports", "e"): ""})
    monkeypatch.setattr(cdc, "current_findings", lambda: {("a.ts", "exports", "e"): 2})
    assert cdc.main([]) == 0
    assert capsys.readouterr().out == ""


def test_main_exits_1_and_prints_each_failure(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    cdc.write_baseline({("a.ts", "exports", "gone"): ""})
    monkeypatch.setattr(
        cdc,
        "current_findings",
        lambda: {("gen_demo_records.py", "unused function", "zz_plant_dead"): 9},
    )
    assert cdc.main([]) == 1
    assert capsys.readouterr().out.splitlines() == [
        "gen_demo_records.py:9 unused function zz_plant_dead (not in baseline)",
        "a.ts:0 exports gone (stale)",
    ]


def test_main_without_prune_never_writes(repo: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cdc, "current_findings", lambda: {("a.ts", "exports", "e"): 2})
    assert cdc.main([]) == 1
    assert not cdc.BASELINE.exists()


def test_main_prune_writes_the_first_baseline_from_every_finding(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(
        cdc,
        "current_findings",
        lambda: {("a.ts", "exports", "e"): 2, ("a.py", "unused class", "C"): 5},
    )
    assert cdc.main(["--prune"]) == 0
    assert "check_dead_code: wrote scripts/dead_code_baseline.json" in capsys.readouterr().out
    assert cdc.load_baseline() == {("a.ts", "exports", "e"): "", ("a.py", "unused class", "C"): ""}


def test_main_prune_removes_a_stale_entry_and_then_passes(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    cdc.write_baseline({("a.ts", "exports", "e"): "kept", ("a.ts", "exports", "gone"): "x"})
    monkeypatch.setattr(cdc, "current_findings", lambda: {("a.ts", "exports", "e"): 2})
    assert cdc.main([]) == 1
    capsys.readouterr()
    assert cdc.main(["--prune"]) == 0
    assert cdc.load_baseline() == {("a.ts", "exports", "e"): "kept"}


def test_main_prune_does_not_add_a_new_finding(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    cdc.write_baseline({("a.ts", "exports", "e"): ""})
    monkeypatch.setattr(
        cdc,
        "current_findings",
        lambda: {("a.ts", "exports", "e"): 2, ("a.ts", "exports", "new"): 7},
    )
    assert cdc.main(["--prune"]) == 1
    assert "a.ts:7 exports new (not in baseline)" in capsys.readouterr().out
    assert cdc.load_baseline() == {("a.ts", "exports", "e"): ""}
