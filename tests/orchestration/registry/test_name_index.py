# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""NameIndex alone writes by-name.json; a second process holding its lock file blocks a rename."""

from __future__ import annotations

import json
import subprocess
import sys
import threading
from pathlib import Path

import pytest

from topologies.session.session_management.session_catalog.name_index import BY_NAME_LOCK_FILENAME
from topologies.session.session_management.session_catalog.exceptions import NameCollisionError
from topologies.session.session_management.session_catalog.name_index import NameIndex

HOLD_THE_LOCK = (
    "import fcntl, sys\n"
    "handle = open(sys.argv[1], 'a')\n"
    "fcntl.flock(handle.fileno(), fcntl.LOCK_EX)\n"
    "print('locked', flush=True)\n"
    "sys.stdin.read()\n"
)


def written(base: Path) -> dict[str, str]:
    return json.loads((base / "by-name.json").read_text(encoding="utf-8"))


def test_a_claim_writes_the_file_and_answers_the_lookup(tmp_path: Path) -> None:
    index = NameIndex(tmp_path)
    with index.claim("reviewer", "s_one"):
        pass
    assert index.by_name("reviewer") == "s_one"
    assert index.by_name("nobody") is None
    assert written(tmp_path) == {"reviewer": "s_one"}


def test_a_taken_name_raises_with_the_first_session(tmp_path: Path) -> None:
    index = NameIndex(tmp_path)
    with index.claim("reviewer", "s_one"):
        pass
    with pytest.raises(NameCollisionError) as raised:
        with index.claim("reviewer", "s_two"):
            pass
    assert raised.value.existing_session_id == "s_one"
    assert written(tmp_path) == {"reviewer": "s_one"}


def test_a_claim_whose_block_fails_leaves_the_file_unwritten(tmp_path: Path) -> None:
    index = NameIndex(tmp_path)
    with pytest.raises(RuntimeError):
        with index.claim("reviewer", "s_one"):
            raise RuntimeError("the manifest write failed")
    assert not (tmp_path / "by-name.json").exists()


def test_a_rename_moves_the_entry_and_a_release_drops_it(tmp_path: Path) -> None:
    index = NameIndex(tmp_path)
    with index.claim("old", "s_one"):
        pass
    index.rename("s_one", "old", "new")
    assert written(tmp_path) == {"new": "s_one"}
    assert index.by_name("old") is None
    index.release("new", "s_one")
    assert written(tmp_path) == {}
    assert index.by_name("new") is None


def test_a_release_by_another_session_keeps_the_entry(tmp_path: Path) -> None:
    index = NameIndex(tmp_path)
    with index.claim("name", "s_one"):
        pass
    index.release("name", "s_two")
    assert written(tmp_path) == {"name": "s_one"}


def test_prune_drops_the_names_of_unknown_sessions(tmp_path: Path) -> None:
    index = NameIndex(tmp_path)
    for name, session_id in (("a", "s_a"), ("b", "s_b")):
        with index.claim(name, session_id):
            pass
    index.prune(lambda session_id: session_id == "s_a")
    assert written(tmp_path) == {"a": "s_a"}
    assert index.by_name("b") is None


def test_the_file_merges_under_the_names_held_in_memory(tmp_path: Path) -> None:
    first = NameIndex(tmp_path)
    with first.claim("kept", "s_disk"):
        pass
    second = NameIndex(tmp_path)
    with second.claim("fresh", "s_memory"):
        pass
    third = NameIndex(tmp_path)
    third.merge_from_disk()
    assert third.by_name("kept") == "s_disk"
    assert third.by_name("fresh") == "s_memory"


def test_a_second_process_holding_the_lock_file_blocks_a_rename(tmp_path: Path) -> None:
    index = NameIndex(tmp_path)
    with index.claim("old", "s_one"):
        pass
    holder = subprocess.Popen(
        [sys.executable, "-c", HOLD_THE_LOCK, str(tmp_path / BY_NAME_LOCK_FILENAME)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    )
    try:
        assert holder.stdout is not None and holder.stdout.readline().strip() == "locked"
        done = threading.Event()

        def rename() -> None:
            index.rename("s_one", "old", "new")
            done.set()

        thread = threading.Thread(target=rename)
        thread.start()
        assert not done.wait(0.5)
        assert written(tmp_path) == {"old": "s_one"}
    finally:
        assert holder.stdin is not None
        holder.stdin.close()
        holder.wait(10)
    thread.join(10)
    assert done.is_set()
    assert written(tmp_path) == {"new": "s_one"}


def test_a_claim_whose_block_fails_leaves_the_lookup_without_the_name(tmp_path: Path) -> None:
    index = NameIndex(tmp_path)
    with pytest.raises(RuntimeError):
        with index.claim("reviewer", "s_one"):
            raise RuntimeError("the manifest write failed")
    assert index.by_name("reviewer") is None


@pytest.mark.parametrize("damaged", ["{not json", "[]", ""])
def test_a_damaged_file_reads_as_no_name_and_is_written_whole_again(
    tmp_path: Path, damaged: str
) -> None:
    (tmp_path / "by-name.json").write_text(damaged, encoding="utf-8")
    index = NameIndex(tmp_path)

    index.merge_from_disk()
    with index.claim("reviewer", "s_one"):
        pass

    assert index.by_name("reviewer") == "s_one"
    assert written(tmp_path) == {"reviewer": "s_one"}
