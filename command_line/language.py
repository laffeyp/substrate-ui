# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `language` verb."""

from __future__ import annotations

from pathlib import Path

import click

from command_line.console import console
from topologies.session.language_analysis.lines import language_lines
from topologies.session.language_analysis.lines import line_json


@click.command(
    "language",
    help="Measure the language of a session record: one JSON line per user message, model "
    "reply, turn relation and composed prompt (docs/language/). Read-only: the record is not "
    "changed.",
)
@click.argument("root", type=click.Path(exists=True, file_okay=False))
@click.option(
    "--out",
    type=click.Path(dir_okay=False, writable=True),
    default=None,
    help="write the lines to this file instead of standard output",
)
def language(root: str, out: str | None) -> None:
    lines = (line_json(line) for line in language_lines(Path(root)))
    if out is None:
        for text in lines:
            click.echo(text)
        return
    count = 0
    with Path(out).open("w", encoding="utf-8") as f:
        for text in lines:
            f.write(text + "\n")
            count += 1
    console.print(f"{count} lines -> {out}")
