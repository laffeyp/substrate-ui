# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The escape guard a tool test with a live model opts into."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from substrate import substrate_home
from substrate_tools.background_tasks import TaskTable
from support.escape_guard import real_user_home, watched_folders, watching


@pytest.fixture
def no_escape_guard() -> Iterator[None]:
    with watching(watched_folders([real_user_home(), Path.home()])):
        yield


@pytest.fixture
def new_task_table() -> Iterator[Callable[[], TaskTable]]:
    tables: list[TaskTable] = []

    def new() -> TaskTable:
        tables.append(TaskTable(substrate_home() / "bash"))
        return tables[-1]

    yield new
    for table in tables:
        table.stop_all("test teardown")
