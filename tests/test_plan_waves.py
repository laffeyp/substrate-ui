# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""breakdown/plan_waves.py: waves by need and shared path, the integrator last, writes as paths."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest

SCRIPT = (
    Path(__file__).resolve().parent.parent
    / "process/planning/2026-12-10-master-refactor/breakdown/plan_waves.py"
)
HEADER = "id\tplan\tstage\tkind\ttitle\tneeds\twrites\tchecks\n"
FIRST_PART = "harness"


@pytest.fixture
def plan_waves():
    spec = importlib.util.spec_from_file_location("plan_waves", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def card(card_id, stage, needs, writes, kind="rewrite"):
    return f"{card_id}\tplan.md\t{stage}\t{kind}\ttitle\t{needs}\t{writes}\tchecks\n"


def write_lists(folder, plan_waves, rows):
    for part in plan_waves.PARTS:
        body = rows if part == FIRST_PART else ""
        (folder / f"BREAKDOWN-2026-12-10-master-refactor-{part}.tsv").write_text(HEADER + body)
        (folder / f"CHANGES-2026-12-10-master-refactor-{part}.tsv").write_text(HEADER)


def run(plan_waves, folder, capsys):
    plan_waves.FOLDER = folder
    code = plan_waves.main(["plan_waves.py"])
    return code, capsys.readouterr().out


def test_braces_expand_to_every_alternative(plan_waves):
    assert plan_waves.expand_braces("harness/library/{a,b}.ts") == [
        "harness/library/a.ts",
        "harness/library/b.ts",
    ]


def test_a_glob_meets_a_path_under_it_and_not_a_path_beside_it(plan_waves):
    meets = plan_waves.overlap
    assert meets("harness/shakeout/**/*.ts".split("/"), "harness/shakeout/lib/server.ts".split("/"))
    assert meets("scripts/**".split("/"), "scripts/baselines/names.json".split("/"))
    assert not meets("harness/library/*.ts".split("/"), "harness/library/pixel/a.ts".split("/"))
    assert not meets("harness/a.ts".split("/"), "scripts/a.ts".split("/"))


@pytest.mark.parametrize(
    "entry",
    ["vitest spec", "unit test", "every importer of web/vm/ in web/", "*.ts", "**/a.ts", "record"],
)
def test_prose_and_unrooted_globs_are_not_paths(plan_waves, entry):
    assert plan_waves.path_patterns(entry) is None


@pytest.mark.parametrize(
    "entry", ["package.json", "web/vm/**", "harness/* (seven files)", "web/controller/"]
)
def test_paths_and_rooted_globs_are_paths(plan_waves, entry):
    assert plan_waves.path_patterns(entry)


def test_cards_sharing_a_path_run_in_turn_and_the_integrator_runs_last_alone(
    plan_waves, tmp_path, capsys
):
    rows = (
        card("one", 1, "", "scripts/a.py")
        + card("two", 1, "", "scripts/b.py")
        + card("three", 1, "", "scripts/a.py")
        + card("T27.1", 1, "", "scripts/baselines/names.json")
    )
    write_lists(tmp_path, plan_waves, rows)
    code, output = run(plan_waves, tmp_path, capsys)
    assert code == 0
    assert "stage 1 wave 1: one; two" in output
    assert "stage 1 wave 2: three" in output
    assert "stage 1 wave 3: T27.1" in output
    assert "- one, then three (stage 1): both write `scripts/a.py`" in output


def test_a_need_puts_a_card_after_the_card_it_names(plan_waves, tmp_path, capsys):
    rows = card("one", 1, "", "scripts/a.py") + card("two", 1, "one", "scripts/b.py")
    write_lists(tmp_path, plan_waves, rows)
    _, output = run(plan_waves, tmp_path, capsys)
    assert "stage 1 wave 1: one" in output
    assert "stage 1 wave 2: two" in output


def test_a_writes_entry_that_is_not_a_path_fails_and_a_question_mark_is_counted(
    plan_waves, tmp_path, capsys
):
    rows = card("one", 1, "", "vitest spec") + card("two", 1, "", "?")
    write_lists(tmp_path, plan_waves, rows)
    code, output = run(plan_waves, tmp_path, capsys)
    assert code == 1
    assert "one: writes 'vitest spec' is not a path" in output
    assert "writes 1" in output
