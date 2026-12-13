# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The escape guard fires on a planted change, in a folder standing in for the real one."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from support.escape_guard import real_user_home, watched_folders, watching


def _standin(tmp_path: Path) -> Path:
    folder = tmp_path / "real_home" / ".substrate"
    (folder / "sessions").mkdir(parents=True)
    return folder


def test_a_new_entry_in_a_watched_folder_fails(tmp_path: Path) -> None:
    folder = _standin(tmp_path)
    with pytest.raises(AssertionError, match="escape detected"):
        with watching([folder]):
            (folder / "planted.json").write_text("{}")


def test_a_changed_modified_time_in_a_watched_folder_fails(tmp_path: Path) -> None:
    folder = _standin(tmp_path)
    existing = folder / "existing.json"
    existing.write_text("{}")
    with pytest.raises(AssertionError, match="escape detected"):
        with watching([folder]):
            os.utime(existing, (1.0, 1.0))


def test_a_change_in_the_sessions_folder_fails(tmp_path: Path) -> None:
    folder = _standin(tmp_path)
    with pytest.raises(AssertionError, match="escape detected"):
        with watching(watched_folders([tmp_path / "real_home"])):
            (folder / "sessions" / "s_planted").mkdir()


def test_no_change_passes(tmp_path: Path) -> None:
    folder = _standin(tmp_path)
    (folder / "existing.json").write_text("{}")
    with watching(watched_folders([tmp_path / "real_home"])):
        pass


def test_the_real_home_is_not_the_temporary_one() -> None:
    assert real_user_home() != Path.home()
    assert watched_folders([real_user_home(), Path.home()])[0] == real_user_home() / ".substrate"
