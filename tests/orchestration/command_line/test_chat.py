# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `chat` verb reads `[defaults]` from the configuration file and the `daemon` verb refuses a
missing `[daemon] server_path`. The daemon is not launched: `ensure_daemon_running` and
`create_session` are stubbed."""

from __future__ import annotations

from pathlib import Path

import pytest
from click.testing import CliRunner

from command_line import daemon_client
from command_line.__main__ import main
from command_line.console import EXIT_CONFIG


@pytest.fixture(autouse=True)
def _stub_daemon(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("command_line.chat.ensure_daemon_running", lambda: None)

    def _fake_create(driver: str, **kw: object) -> dict[str, object]:
        return {
            "session_id": "s_stubbed_test",
            "name": kw.get("name"),
            "record": "/tmp/stubbed-record",
            "workspace_shape": kw.get("workspace_shape") or "flat",
            "_driver": driver,
        }

    monkeypatch.setattr(daemon_client, "create_session", _fake_create)


@pytest.fixture
def config_path(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    p = tmp_path / "config.toml"
    monkeypatch.setattr("command_line.configuration.config_path_default", lambda: p)
    return p


def test_chat_reads_config_defaults(config_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    config_path.write_text(
        '[defaults]\ndriver = "kimi-k2.6:cloud"\nworkspace = "/tmp/wsp-cfg"\n',
        encoding="utf-8",
    )
    seen: dict[str, object] = {}

    def _capture(driver: str, **kw: object) -> dict[str, object]:
        seen["driver"] = driver
        seen["workspace"] = kw.get("workspace")
        return {
            "session_id": "s_cfg",
            "name": None,
            "record": "/tmp/x",
            "workspace_shape": "flat",
        }

    monkeypatch.setattr(daemon_client, "create_session", _capture)
    runner = CliRunner()
    result = runner.invoke(main, ["chat"])
    assert result.exit_code == 0, result.output
    assert seen["driver"] == "kimi-k2.6:cloud"
    assert seen["workspace"] == "/tmp/wsp-cfg"


def test_chat_arg_overrides_config(config_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    config_path.write_text('[defaults]\ndriver = "kimi-k2.6:cloud"\n', encoding="utf-8")
    seen: dict[str, object] = {}

    def _capture(driver: str, **kw: object) -> dict[str, object]:
        seen["driver"] = driver
        return {
            "session_id": "s_arg",
            "name": None,
            "record": "/tmp/x",
            "workspace_shape": "flat",
        }

    monkeypatch.setattr(daemon_client, "create_session", _capture)
    runner = CliRunner()
    result = runner.invoke(main, ["chat", "deterministic"])
    assert result.exit_code == 0, result.output
    assert seen["driver"] == "deterministic"


def test_daemon_verb_without_server_path_exits_64(config_path: Path) -> None:
    runner = CliRunner()
    result = runner.invoke(main, ["daemon"], catch_exceptions=False)
    assert result.exit_code == EXIT_CONFIG
    combined = result.output + (getattr(result, "stderr", "") or "")
    assert "server_path" in combined


def test_daemon_verb_with_missing_file_exits_64(config_path: Path, tmp_path: Path) -> None:
    config_path.write_text(
        f'[daemon]\nserver_path = "{tmp_path / "does-not-exist.py"}"\n',
        encoding="utf-8",
    )
    runner = CliRunner()
    result = runner.invoke(main, ["daemon"], catch_exceptions=False)
    assert result.exit_code == EXIT_CONFIG
    combined = result.output + (getattr(result, "stderr", "") or "")
    assert "does not exist" in combined
