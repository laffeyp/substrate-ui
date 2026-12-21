# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""For a test that asks for it, every language view is worked out in a child process."""

from __future__ import annotations

import pytest
from topologies.session.language_analysis import child_process


@pytest.fixture
def compute_in_a_child(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(child_process, "LANGUAGE_IN_PROCESS_MAX_BYTES", 0)
