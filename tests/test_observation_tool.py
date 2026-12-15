# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The observation tool in `harness/observation/`: its stable names, the report of two recordings
that differ, and one scene played against this checkout and against a scratch copy with a planted
change in an answer, in a trace payload and in a record's kinds."""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

import pytest

REPOSITORY = Path(__file__).resolve().parent.parent
OBSERVATION = REPOSITORY / "harness" / "observation"
sys.path.insert(0, str(OBSERVATION))

import observe  # noqa: E402
from scene_list import SCENES  # noqa: E402
from scene_report import differences, first_difference  # noqa: E402
from stable_names import StableNames  # noqa: E402

COPIED = ("daemon", "topologies", "launch", "command_line")
COPIED_FILES = ("server.py", "substrate_boundary.py", "session_errors.py", "signals_gen.py")
SCENE = "session_life"


def stable(folder: Path) -> StableNames:
    return StableNames([folder])


def test_ids_are_named_by_order_of_first_sight(tmp_path: Path) -> None:
    names = stable(tmp_path)
    first = "s_" + "a" * 24
    second = "s_" + "b" * 24
    shown = names.stable({"one": first, "two": [second, first], second: "key"})
    assert shown == {
        "one": "<session-1>",
        "two": ["<session-2>", "<session-1>"],
        "<session-2>": "key",
    }


def test_two_runs_with_other_ids_print_the_same(tmp_path: Path) -> None:
    def shown(session: str, port: int, folder: Path) -> object:
        return stable(folder).stable(
            {"session_id": session, "port": port, "record": f"{folder}/state/{session}/record"}
        )

    one = shown("s_" + "1" * 24, 4001, tmp_path / "a")
    other = shown("s_" + "2" * 24, 4002, tmp_path / "b")
    assert one == other


@pytest.mark.parametrize(
    ("key", "value", "expected"),
    [
        ("pid", 4242, "<pid>"),
        ("duration_ms", 17, "<duration>"),
        ("tokens_after", 5838, "<tokens>"),
        ("created_at", "2026-12-13T01:02:03.456Z", "<time>"),
        ("ratio", 0.25, "<float>"),
        ("seq", 17, 17),
        ("status", "parked", "parked"),
        ("call_site", "session_turn:53", "session_turn"),
    ],
)
def test_what_changes_between_runs_is_named(
    tmp_path: Path, key: str, value: object, expected: object
) -> None:
    assert stable(tmp_path).stable({key: value}) == {key: expected}


def test_a_text_loses_its_folder_port_time_and_commit(tmp_path: Path) -> None:
    text = f"{tmp_path}/x on 127.0.0.1:5123 at 2026-12-13T01:02:03Z by {'f' * 40}"
    assert stable(tmp_path).text(text) == "<folder>/x on 127.0.0.1:<port> at <time> by <commit>"


def test_the_first_difference_is_named_by_its_place() -> None:
    assert first_difference({"a": [1, {"b": 2}]}, {"a": [1, {"b": 3}]}) == ("/a[1]/b", 2, 3)
    assert first_difference({"a": 1}, {"a": 1}) is None
    assert first_difference([1], [1, 2]) == ("[1]", "<absent>", 2)


def played(steps: list[list[object]], failed: str = "") -> dict[str, object]:
    return {"steps": steps, "seconds": 1.0, "failed": failed}


def test_a_report_names_each_step_that_differs() -> None:
    one = {"scene": played([["read", {"status": 200}], ["kinds", ["A", "B"]]])}
    other = {"scene": played([["read", {"status": 404}], ["kinds", ["A", "B"]]])}
    report = differences(one, other)
    assert len(report) == 1
    assert report[0].startswith("scene | read | at /status")
    assert differences(one, one) == []


def test_a_scene_that_did_not_play_or_played_once_is_reported() -> None:
    one = {"scene": played([["read", 1]], failed="Boom: x"), "alone": played([])}
    other = {"scene": played([["read", 1]])}
    report = differences(one, other)
    assert "scene | did not play in A: Boom: x" in report
    assert "alone | played in one checkout only" in report


def test_every_scene_has_a_name_and_a_function() -> None:
    assert len(SCENES) >= 14
    assert all(callable(function) for function in SCENES.values())


def copy_of_checkout(destination: Path) -> Path:
    destination.mkdir()
    for folder in COPIED:
        shutil.copytree(
            REPOSITORY / folder, destination / folder, ignore=shutil.ignore_patterns("__pycache__")
        )
    for name in COPIED_FILES:
        shutil.copy(REPOSITORY / name, destination / name)
    return destination


def replaced_in(file: Path, old: str, new: str) -> None:
    text = file.read_text()
    assert old in text, f"nothing to plant: {old}"
    file.write_text(text.replace(old, new))


def play_scene(checkout: Path) -> dict[str, object]:
    python = observe.default_python(REPOSITORY)
    return observe.play_all(checkout, [SCENE], python, 1)


@pytest.fixture(scope="module")
def own_recording() -> dict[str, object]:
    return play_scene(REPOSITORY)


def test_a_checkout_against_itself_prints_no_difference(own_recording: dict[str, object]) -> None:
    assert own_recording[SCENE]["failed"] == ""
    assert differences(own_recording, play_scene(REPOSITORY)) == []


PLANTED = {
    "an answer": (
        "daemon/sessions/routes_edit.py",
        "unknown PATCH fields",
        "no such PATCH fields",
        f"{SCENE} | setting refused",
    ),
    "a trace payload": (
        "daemon/sessions/routes_turn.py",
        '"by_reference": by_reference',
        '"by_reference": by_reference + 1',
        f"{SCENE} | trace",
    ),
    "a record's kinds": (
        "topologies/session/prompt_assembly/fragments.py",
        "    if not text:\n        return []\n    return [\n        PromptFragment(\n            source=PromptSource.ROLE",
        "    if text:\n        return []\n    return [\n        PromptFragment(\n            source=PromptSource.ROLE",
        f"{SCENE} | record kinds before the end",
    ),
}


@pytest.mark.parametrize("what", sorted(PLANTED))
def test_a_planted_change_is_found_and_named(
    tmp_path: Path, own_recording: dict[str, object], what: str
) -> None:
    path, old, new, named = PLANTED[what]
    checkout = copy_of_checkout(tmp_path / "checkout")
    replaced_in(checkout / path, old, new)
    report = differences(own_recording, play_scene(checkout))
    assert any(line.startswith(named) for line in report), report


def test_compare_exits_0_for_the_same_checkout_and_1_for_a_changed_one(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    changed = copy_of_checkout(tmp_path / "checkout")
    path, old, new, named = PLANTED["an answer"]
    replaced_in(changed / path, old, new)
    arguments = ["observe.py", "--scene", SCENE, "--compare"]
    monkeypatch.setattr(sys, "argv", [*arguments, str(REPOSITORY), str(REPOSITORY)])
    assert observe.main() == 0
    assert "no step differs" in capsys.readouterr().out
    python = observe.default_python(REPOSITORY)
    monkeypatch.setattr(
        sys, "argv", [*arguments, str(REPOSITORY), str(changed), "--python", python]
    )
    assert observe.main() == 1
    assert named in capsys.readouterr().out


def test_a_row_that_came_or_went_is_named_and_the_rows_after_it_are_not() -> None:
    rows = [{"tag": name} for name in ("A", "B", "C", "D")]
    longer = [*rows[:2], {"tag": "NEW"}, *rows[2:]]
    one = {"scene": played([["trace", rows]])}
    other = {"scene": played([["trace", longer]])}
    report = differences(one, other)
    assert len(report) == 1
    assert report[0].startswith("scene | trace | row 2 only in B")
    assert len(differences(other, one)) == 1


def test_the_two_recordings_of_a_comparison_go_to_a_and_b(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    arguments = ["observe.py", "--scene", "session_deleted", "--out", str(tmp_path), "--compare"]
    monkeypatch.setattr(sys, "argv", [*arguments, str(REPOSITORY), str(REPOSITORY)])
    assert observe.main() == 0
    assert (tmp_path / "A" / "session_deleted.json").exists()
    assert (tmp_path / "B" / "session_deleted.json").exists()


def test_a_scene_starts_after_the_daemon_has_scanned_its_store(tmp_path: Path) -> None:
    checkout = copy_of_checkout(tmp_path / "checkout")
    scan = "        skipped = sessions.catalog.boot_scan()\n"
    replaced_in(checkout / "server.py", scan, "        time.sleep(1.5)\n" + scan)
    steps = dict(play_scene(checkout)[SCENE]["steps"])
    tags = [row["tag"] for row in steps["trace"]]
    assert tags.index("STORE_SCANNED") < tags.index("SESSION_CREATED")
