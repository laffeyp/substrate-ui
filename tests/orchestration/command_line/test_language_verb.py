# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `language` verb writes the same lines the language view of a session record produces."""

from __future__ import annotations

from pathlib import Path

from click.testing import CliRunner

from _serving import call
from command_line.__main__ import main
from served_daemon import served_daemon
from substrate.session.language_lines import language_lines, line_json


def test_the_cli_writes_the_same_lines(tmp_path: Path) -> None:
    with served_daemon(tmp_path / "sessions") as (app, base):
        status, made = call(
            "POST", f"{base}/api/session", {"driver": "deterministic", "workspace": str(tmp_path)}
        )
        assert status == 200, made
        session_id = made["session_id"]
        status, body = call(
            "POST", f"{base}/api/session/{session_id}/turn", {"text": "FIRST"}, timeout=120
        )
        assert status == 200, body
        root = Path(app.registry.get(session_id).record_root)
    out = tmp_path / "lines.jsonl"
    result = CliRunner().invoke(main, ["language", str(root), "--out", str(out)])
    assert result.exit_code == 0, result.output
    expected = [line_json(x) for x in language_lines(root)]
    assert expected
    assert out.read_text(encoding="utf-8").splitlines() == expected
