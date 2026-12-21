# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The CI session topology with the calculator's tools: the suite the committed `session` and
`daily` records were written with."""

from __future__ import annotations


from substrate_tools.calculator import CALCULATOR
from substrate import Topology
from fixtures.session_ci_topology import ci_session_topology


def calculator_ci_session(**options: object) -> Topology:
    return ci_session_topology(tools=CALCULATOR, **options)
