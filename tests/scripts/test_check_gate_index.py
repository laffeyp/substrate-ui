# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The check of the gate index: a gate without an entry, an entry without a file, and no gates."""

from __future__ import annotations

from pathlib import Path

import check_gate_index
import pytest
from support.gate_repositories import write_tracked

GATE = "async function main(): Promise<void> {}\n"
INDEX = '  {\n    path: "harness/shakeout/listed.ts",\n  },\n'


@pytest.fixture
def repository(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.chdir(tmp_path)
    return tmp_path


def test_an_index_that_names_every_gate_passes(
    repository: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_tracked(
        repository,
        {
            "package.json": '{"scripts": {}}',
            "harness/gate_index.ts": INDEX,
            "harness/shakeout/listed.ts": GATE,
        },
    )
    assert check_gate_index.main() == 0
    assert capsys.readouterr().out == (
        "1 entries, 0 files without an entry, 0 entries without a file\n"
    )


def test_a_gate_without_an_entry_and_an_entry_without_a_file_fail(
    repository: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_tracked(
        repository,
        {
            "package.json": '{"scripts": {}}',
            "harness/gate_index.ts": INDEX,
            "harness/shakeout/new_gate.ts": GATE,
        },
    )
    assert check_gate_index.main() == 1
    assert capsys.readouterr().out.splitlines()[:2] == [
        "no entry: harness/shakeout/new_gate.ts",
        "no file: harness/shakeout/listed.ts",
    ]


def test_an_entry_in_a_part_of_the_index_counts(
    repository: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_tracked(
        repository,
        {
            "package.json": '{"scripts": {}}',
            "harness/gate_index.ts": "export const gateIndex = [...sessionGates];\n",
            "harness/gate_index/session_gates.ts": INDEX,
            "harness/shakeout/listed.ts": GATE,
        },
    )
    assert check_gate_index.main() == 0
    assert capsys.readouterr().out == (
        "1 entries, 0 files without an entry, 0 entries without a file\n"
    )


def test_a_harness_with_no_typescript_fails_by_its_name(repository: Path) -> None:
    write_tracked(repository, {"package.json": '{"scripts": {}}', "harness/notes.md": "text\n"})
    with pytest.raises(SystemExit) as raised:
        check_gate_index.main()
    assert str(raised.value) == "check_gate_index: harness gives no TypeScript file to read"
