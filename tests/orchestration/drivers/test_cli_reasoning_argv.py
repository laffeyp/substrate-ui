# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 20: the reasoning level set through the resolver reaches each harness CLI's real argv.

A fake executable records the argv it is spawned with and prints the minimal stream the driver's
format needs for `CommandLineResponder.respond` to complete. `CliVersions.command` is
monkeypatched to return that fake with the profile's base args, and each CLI is resolved with
`driver_params = {"reasoning_effort": ...}` so `cli_versions.effort_argv` rewrites the command.
The level is then read from the process's recorded argv, not from `CommandLineResponder.command`.
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

import pytest
from substrate_language_models.model_call import ModelRequest

from topologies.session.model_drivers import cli_catalog
from topologies.session.model_drivers.cli_versions import CliVersions
from topologies.session.model_drivers.responders import Responders

_FAKE_SOURCE = (
    "import json\n"
    "import os\n"
    "import sys\n"
    "with open(os.environ['FAKE_ARGV_OUT'], 'a', encoding='utf-8') as fh:\n"
    "    fh.write(json.dumps(sys.argv) + '\\n')\n"
    "events = {\n"
    "    'claude-stream-json': {'type': 'result', 'result': 'ok', 'usage': {}},\n"
    "    'codex-json': {'type': 'item.completed', 'item': {'type': 'agent_message', 'text': 'ok'}},\n"
    "    'cursor-stream-json': {'type': 'result', 'result': 'ok', 'usage': {}},\n"
    "}\n"
    "print(json.dumps(events[os.environ['FAKE_FMT']]))\n"
)

_BASE_ARGS = {"claude": [], "codex": [], "cursor-agent": ["--model", "sonnet-4"]}


def _install_fake(versions: CliVersions, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = tmp_path / "fake_cli.py"
    fake.write_text(_FAKE_SOURCE, encoding="utf-8")
    monkeypatch.setattr(
        versions,
        "command",
        lambda name, version=None: [sys.executable, str(fake), *_BASE_ARGS[name]],
    )


def _spawned_argv(
    responders: Responders,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    name: str,
    effort: str,
) -> list[str]:
    out = tmp_path / f"argv-{name}-{effort}.txt"
    monkeypatch.setenv("FAKE_ARGV_OUT", str(out))
    monkeypatch.setenv("FAKE_FMT", str(cli_catalog.KNOWN_CLI_ADAPTERS[name].stream_format))
    responder = responders.responder(name, {"reasoning_effort": effort})
    reply = asyncio.run(responder.respond(ModelRequest(prompt="hi")))
    lines = out.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 1
    assert reply.text == "ok"
    return json.loads(lines[0])


def _has_pair(argv: list[str], flag: str, value: str) -> bool:
    return any(argv[i] == flag and argv[i + 1] == value for i in range(len(argv) - 1))


def _no_effort(argv: list[str]) -> None:
    assert "--effort" not in argv
    assert not any(a.startswith("model_reasoning_effort=") for a in argv)
    assert not any("[effort=" in a for a in argv)


def test_claude_effort_in_argv(
    versions: CliVersions, responders: Responders, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake(versions, tmp_path, monkeypatch)
    argv = _spawned_argv(responders, tmp_path, monkeypatch, "claude", "high")
    assert _has_pair(argv, "--effort", "high")
    _no_effort(_spawned_argv(responders, tmp_path, monkeypatch, "claude", "off"))


def test_codex_effort_in_argv(
    versions: CliVersions, responders: Responders, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake(versions, tmp_path, monkeypatch)
    argv = _spawned_argv(responders, tmp_path, monkeypatch, "codex", "high")
    assert _has_pair(argv, "-c", "model_reasoning_effort=high")
    _no_effort(_spawned_argv(responders, tmp_path, monkeypatch, "codex", "off"))


def test_cursor_effort_in_argv(
    versions: CliVersions, responders: Responders, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake(versions, tmp_path, monkeypatch)
    argv = _spawned_argv(responders, tmp_path, monkeypatch, "cursor-agent", "high")
    at = argv.index("--model")
    assert argv[at + 1].endswith("[effort=high]")
    _no_effort(_spawned_argv(responders, tmp_path, monkeypatch, "cursor-agent", "off"))
