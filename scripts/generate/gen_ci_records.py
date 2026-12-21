# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Write the committed CI-mode records of the session and daily topologies."""

from __future__ import annotations

import asyncio
import shutil
import sys
from pathlib import Path

from substrate_tools.calculator import CALCULATOR

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tests" / "orchestration"))

from fixtures.session_ci_topology import ci_session_topology

RECORDS = Path(__file__).resolve().parents[2] / "tests" / "orchestration" / "fixtures" / "records"
CI_SESSION_RECORDS = ("session", "daily")


def session_record_root(name: str) -> Path:
    return RECORDS / name / "ci_mode.record"


async def write_record(root: Path) -> None:
    if root.exists():
        shutil.rmtree(root)
    root.parent.mkdir(parents=True, exist_ok=True)
    await ci_session_topology(tools=CALCULATOR).run(root)


async def generate() -> None:
    for name in CI_SESSION_RECORDS:
        await write_record(session_record_root(name))
    for lock in RECORDS.rglob(".lock"):
        lock.unlink()
    print(f"wrote CI-mode records for {len(CI_SESSION_RECORDS)} topologies under {RECORDS.parent}")


if __name__ == "__main__":
    asyncio.run(generate())
