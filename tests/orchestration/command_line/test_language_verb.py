# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `language` verb writes the same lines the language view of a session record produces. The
record is three turns answered from a script: two chat turns with a length change between them,
then a delegate-written message."""

from __future__ import annotations

from pathlib import Path

from click.testing import CliRunner

from command_line.__main__ import main
from session_records import run_turn
from substrate.testing_support.responders import plain_respond_to
from topologies.session.language_analysis.lines import language_lines
from topologies.session.language_analysis.lines import line_json

REPLIES = [
    "The service listens on port 8080. The config file sets it.",
    "The host is localhost. You can change it in the same file, next to the port.",
    "Done.",
]


class Scripted:
    name = "scripted"
    respond = plain_respond_to

    def __init__(self) -> None:
        self.n = 0

    def _reply(self, prompt: str) -> str:
        reply = REPLIES[self.n]
        self.n += 1
        return reply


def _record(tmp_path: Path) -> Path:
    root, driver = tmp_path / "record", Scripted()
    turns = [
        ("What port does the service use?", "chat", "terse"),
        ("And the host?", "chat", "full"),
        ("Summarise the config for the parent.", "delegate", "full"),
    ]
    for index, (text, slash, length) in enumerate(turns):
        run_turn(
            root,
            driver,
            text,
            index,
            session_id="s_308",
            slash_source=slash,
            length=length,
            tone="neutral",
        )
    return root


def test_the_cli_writes_the_same_lines(tmp_path: Path) -> None:
    root = _record(tmp_path)
    out = tmp_path / "lines.jsonl"
    result = CliRunner().invoke(main, ["language", str(root), "--out", str(out)])
    assert result.exit_code == 0, result.output
    assert out.read_text(encoding="utf-8").splitlines() == [
        line_json(x) for x in language_lines(root)
    ]
