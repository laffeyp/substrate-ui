# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `handoff` verb."""

from __future__ import annotations

from pathlib import Path

import click

from command_line.console import console
from substrate.kernel.log.record_reader import read_record
from substrate.session.handoff import handoff_calls


@click.command(
    "handoff",
    help="Topology calls per turn of a session record (delegate, review, build), with each "
    "turn's handoff position and model (session vocabulary § Y.3). Read-only.",
)
@click.argument("root", type=click.Path(exists=True, file_okay=False))
def handoff(root: str) -> None:
    import json as _json

    rows = handoff_calls(read_record(Path(root), resolve_blobs=True))
    for row in rows:
        click.echo(_json.dumps(row, separators=(",", ":")))
    if rows:
        total = sum(r["calls"] for r in rows)
        console.print(
            f"{total} topology calls in {len(rows)} turns ({total / len(rows):.2f} a turn)"
        )
