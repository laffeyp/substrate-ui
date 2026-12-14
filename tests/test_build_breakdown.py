# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""breakdown/build_breakdown.py: the card that closes a stage runs after every other card of the
stage."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

SOURCE = (
    Path(__file__).resolve().parent.parent
    / "process/planning/2026-12-10-master-refactor/breakdown/build_breakdown.py"
)
HEADER = "id\tplan\tstage\tkind\ttitle\tneeds\twrites\tchecks\n"
INTEGRATOR = "test harness 1 T27.2"


def card(card_id, stage, needs="", writes="-"):
    return f"{card_id}\tplan.md\t{stage}\tmove\ttitle\t{needs}\t{writes}\tchecks\n"


def build(tmp_path, rows, inventory=""):
    folder = tmp_path / "planning" / "breakdown"
    folder.mkdir(parents=True)
    (tmp_path / "planning" / "coverage").mkdir()
    (tmp_path / "planning" / "coverage" / "inventory-current.txt").write_text(inventory)
    (tmp_path / "planning" / "layers").mkdir()
    (tmp_path / "planning" / "PLAN-2026-12-10-master-refactor.md").write_text("")
    shutil.copy(SOURCE, folder / "build_breakdown.py")
    body = {"harness": rows, "program": "", "substrate": "", "surface": ""}
    for part, text in body.items():
        (folder / f"BREAKDOWN-2026-12-10-master-refactor-{part}.tsv").write_text(HEADER + text)
    done = subprocess.run(
        [sys.executable, str(folder / "build_breakdown.py")], capture_output=True, text=True
    )
    table = (tmp_path / "planning" / "BREAKDOWN-2026-12-10-master-refactor.md").read_text()
    waves = {}
    for line in table.splitlines():
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if len(cells) > 3 and cells[0].isdigit():
            waves[cells[2]] = int(cells[1])
    return done, waves


def test_a_closing_card_with_no_needs_runs_after_every_card_of_its_stage(tmp_path):
    rows = (
        card("test harness 1 T27.1", 1)
        + card("one", 2)
        + card("two", 2, "one")
        + card("three", 2)
        + card(INTEGRATOR, 2, "test harness 1 T27.1")
    )
    done, waves = build(tmp_path, rows)
    assert done.returncode == 0, done.stdout
    assert waves[INTEGRATOR] == max(waves["one"], waves["two"], waves["three"]) + 1


def test_a_card_that_needs_the_closing_card_runs_after_it_and_makes_no_cycle(tmp_path):
    rows = (
        card("test harness 1 T27.1", 1)
        + card("one", 2)
        + card(INTEGRATOR, 2, "test harness 1 T27.1")
        + card("after", 2, INTEGRATOR)
    )
    done, waves = build(tmp_path, rows)
    assert done.returncode == 0, done.stdout
    assert waves[INTEGRATOR] == waves["one"] + 1
    assert waves["after"] == waves[INTEGRATOR] + 1


def test_a_path_in_the_tree_passes_and_a_path_in_no_inventory_fails(tmp_path):
    inventory = "substrate-ui/web/window/dialog_state.ts\n"
    rows = card("D6", 6, writes="web/window/dialog_state.ts") + card(
        "bad", 6, writes="web/window/dialogs.ts"
    )
    done, _ = build(tmp_path, rows, inventory)
    assert done.returncode == 1
    assert "bad: writes web/window/dialogs.ts, which is not in the tree" in done.stdout
    assert "D6:" not in done.stdout


def test_a_new_mark_admits_a_path_and_every_later_card_that_writes_it(tmp_path):
    rows = card(
        "make", 6, writes="daemon/http/routes/follow.py (new), tests/daemon/{a,b}.py (new)"
    ) + card("use", 6, "make", writes="daemon/http/routes/follow.py, tests/daemon/a.py")
    done, _ = build(tmp_path, rows)
    assert done.returncode == 0, done.stdout


def test_a_new_mark_on_a_path_already_in_the_tree_fails(tmp_path):
    inventory = "substrate-ui/web/window/dialog_state.ts\n"
    done, _ = build(tmp_path, card("one", 6, writes="web/window/dialog_state.ts (new)"), inventory)
    assert done.returncode == 1
    assert "marked (new), which is already in the tree" in done.stdout


def test_a_bare_file_name_that_is_not_in_the_tree_fails_from_stage_6(tmp_path):
    done, _ = build(tmp_path, card("one", 6, writes="run_controller.ts"))
    assert done.returncode == 1
    assert "one: writes run_controller.ts, which is not in the tree" in done.stdout
