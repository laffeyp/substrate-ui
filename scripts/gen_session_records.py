# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Write the committed CI-mode records of the `session` and `daily` topologies."""

from __future__ import annotations

import asyncio
import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
FIXTURES = REPO / "tests" / "orchestration" / "fixtures"
sys.path.insert(0, str(REPO))
sys.path.insert(0, str(FIXTURES.parent))

from fixtures.session_ci_topology import ci_session_topology  # noqa: E402
from substrate import Runtime  # noqa: E402
from substrate.agents.testing.calculator import CALCULATOR  # noqa: E402

CI_SESSION_RECORDS = ("session", "daily")


def record_root(name: str) -> Path:
    return FIXTURES / "records" / name / "ci_mode.record"


def _fresh(name: str) -> Path:
    root = record_root(name)
    if root.exists():
        shutil.rmtree(root)
    root.parent.mkdir(parents=True, exist_ok=True)
    return root


async def generate() -> None:
    for name in CI_SESSION_RECORDS:
        await Runtime(_fresh(name)).run(ci_session_topology(tools=CALCULATOR))
    for lock in (FIXTURES / "records").rglob(".lock"):
        lock.unlink()
    print(f"wrote CI-mode records for {len(CI_SESSION_RECORDS)} topologies under {FIXTURES}")


if __name__ == "__main__":
    asyncio.run(generate())
