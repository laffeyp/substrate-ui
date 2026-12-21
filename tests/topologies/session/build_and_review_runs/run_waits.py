# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The wait of a test for a run that a caller holds."""

from __future__ import annotations

import time

from topologies.session.build_and_review_runs.run_table import RunTable
from topologies.session.session_records.run_lineage.run_record import ParentLink


def wait_until_ended(table: RunTable, parent: ParentLink, run_id: str, timeout: float = 60) -> None:
    deadline = time.monotonic() + timeout
    while table.running(parent, run_id):
        assert time.monotonic() < deadline, "the run did not end"
        time.sleep(0.05)
