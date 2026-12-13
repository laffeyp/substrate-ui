# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The escape guard a real-model tool test opts into, and the 30-second limit every test here
has."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from support.escape_guard import real_user_home, watched_folders, watching

_HERE = Path(__file__).parent
_TIMEOUT_SECONDS = 30


@pytest.fixture
def no_escape_guard() -> Iterator[None]:
    with watching(watched_folders([real_user_home(), Path.home()])):
        yield


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    for item in items:
        if _HERE in item.path.parents and item.get_closest_marker("timeout") is None:
            item.add_marker(pytest.mark.timeout(_TIMEOUT_SECONDS))
