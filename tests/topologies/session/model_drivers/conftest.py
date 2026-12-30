# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The owners a driver test builds its responders from."""

from __future__ import annotations

import asyncio
import json
import os
import shlex
import sys
from collections.abc import Callable
from pathlib import Path

import pytest

from substrate_language_models.model_call import ModelRequest
from topologies.session.model_drivers.cli_versions import CliVersions, ListSource, VersionTree
from topologies.session.model_drivers.context_window import DriverContextCache
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders

ECHO_PROGRAM = """
import json, sys
text = json.dumps([sys.argv[1:], sys.stdin.read()])
print(json.dumps({"type": "result", "result": text, "usage": {}}))
print(json.dumps({"type": "item.completed", "item": {"type": "agent_message", "text": text}}))
"""


@pytest.fixture
def versions() -> CliVersions:
    return CliVersions()


@pytest.fixture
def probe() -> OllamaProbe:
    return OllamaProbe()


@pytest.fixture
def responders(versions: CliVersions, probe: OllamaProbe, tmp_path: Path) -> Responders:
    return Responders(versions, probe, lambda: tmp_path / "sessions")


@pytest.fixture
def cache() -> DriverContextCache:
    return DriverContextCache()


@pytest.fixture
def no_model_list() -> Callable[[str], VersionTree]:
    def list_models(name: str) -> VersionTree:
        return VersionTree(families=(), default_family=None, source=ListSource.UNREAD)

    return list_models


@pytest.fixture
def sent_to_program(
    responders: Responders, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Callable[[str, str], tuple[list[str], str]]:
    folder = tmp_path / "programs"
    folder.mkdir()
    monkeypatch.setenv("PATH", str(folder), prepend=os.pathsep)

    def send(driver: str, prompt: str) -> tuple[list[str], str]:
        command = shlex.join([sys.executable, "-c", ECHO_PROGRAM])
        program = folder / driver
        program.write_text(f'#!/bin/sh\nexec {command} "$@"\n', encoding="utf-8")
        program.chmod(0o755)
        responder = responders.responder(driver, workspace=str(tmp_path))
        reply = asyncio.run(responder.respond(ModelRequest(prompt=prompt)))
        arguments, stdin_text = json.loads(reply.text)
        return arguments, stdin_text

    return send
