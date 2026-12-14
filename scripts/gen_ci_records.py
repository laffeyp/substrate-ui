# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Write the committed CI-mode records of the session, daily and three application topologies."""

from __future__ import annotations

import asyncio
import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
FIXTURES = REPO / "tests" / "orchestration" / "fixtures"
APPLICATIONS = REPO / "tests" / "orchestration" / "applications"
sys.path.insert(0, str(REPO))
sys.path.insert(0, str(FIXTURES.parent))
sys.path.insert(0, str(APPLICATIONS))

from application_ci_topologies import APPLICATION_CI_TOPOLOGIES, record_path  # noqa: E402
from fixtures.session_ci_topology import ci_session_topology  # noqa: E402
from substrate import Runtime  # noqa: E402
from substrate.testing_support.calculator import CALCULATOR  # noqa: E402

CI_SESSION_RECORDS = ("session", "daily")


def session_record_root(name: str) -> Path:
    return FIXTURES / "records" / name / "ci_mode.record"


def _fresh(root: Path) -> Path:
    if root.exists():
        shutil.rmtree(root)
    root.parent.mkdir(parents=True, exist_ok=True)
    return root


async def generate() -> None:
    for name in CI_SESSION_RECORDS:
        await Runtime(_fresh(session_record_root(name))).run(ci_session_topology(tools=CALCULATOR))
    for name, factory in APPLICATION_CI_TOPOLOGIES.items():
        await Runtime(_fresh(record_path(name))).run(factory())
    for folder in (FIXTURES, APPLICATIONS):
        for lock in (folder / "records").rglob(".lock"):
            lock.unlink()
    count = len(CI_SESSION_RECORDS) + len(APPLICATION_CI_TOPOLOGIES)
    print(f"wrote CI-mode records for {count} topologies under {FIXTURES} and {APPLICATIONS}")


if __name__ == "__main__":
    asyncio.run(generate())
