# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The escape guard a tool test with a live model opts into."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from support.escape_guard import real_user_home, watched_folders, watching


@pytest.fixture
def no_escape_guard() -> Iterator[None]:
    with watching(watched_folders([real_user_home(), Path.home()])):
        yield
