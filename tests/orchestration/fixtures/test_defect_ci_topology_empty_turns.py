# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Defect: `ci_session_topology(turns=())` raises IndexError while formatting its own refusal."""

from __future__ import annotations

import pytest

from substrate import RegistrationError
from fixtures.session_ci_topology import ci_session_topology


def test_empty_turns_are_refused_by_name() -> None:
    with pytest.raises(RegistrationError, match="turns is empty"):
        ci_session_topology(tools={}, turns=())


def test_turns_that_do_not_end_in_exit_are_refused_by_the_last_turn() -> None:
    with pytest.raises(RegistrationError, match="turns\\[-1\\] must be '/exit'"):
        ci_session_topology(tools={}, turns=("hello",))
