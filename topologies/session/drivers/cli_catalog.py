# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The CLI-adapter catalog: each CLI Substrate can speak with, its argv and profile."""

from __future__ import annotations

from typing import Any


KNOWN_CLI_ADAPTERS: dict[str, Any] = {
    "claude": {
        "command": ["claude", "-p"],
        "isolation_flags": [
            "--strict-mcp-config",
            "--setting-sources",
            "",
            "--dangerously-skip-permissions",
        ],
        "system_flag": ["--system-prompt"],
        "env": {"CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS": "1"},
        "stream_format": "claude-stream-json",
        "stream_flags": ["--output-format", "stream-json", "--verbose"],
        "mcp_style": "claude-mcp-config",
        "slash_commands": True,
        "login_command": ["claude", "auth", "login"],
        "logout_command": ["claude", "auth", "logout"],
        "status_command": ["claude", "auth", "status"],
        "versions": [
            {
                "id": "opus",
                "label": "Opus",
                "default_pin": "opus-5-5",
                "pins": [
                    {"id": "opus-5-5", "label": "5.5", "flag": ["--model", "claude-opus-5-5"]},
                    {"id": "opus-4-8", "label": "4.8", "flag": ["--model", "claude-opus-4-8"]},
                    {"id": "opus-4-7", "label": "4.7", "flag": ["--model", "claude-opus-4-7"]},
                    {"id": "opus-4-6", "label": "4.6", "flag": ["--model", "claude-opus-4-6"]},
                    {"id": "opus-4-5", "label": "4.5", "flag": ["--model", "claude-opus-4-5"]},
                    {"id": "opus-4-1", "label": "4.1", "flag": ["--model", "claude-opus-4-1"]},
                    {"id": "opus-4", "label": "4", "flag": ["--model", "claude-opus-4"]},
                    {"id": "opus-3", "label": "3", "flag": ["--model", "claude-3-opus"]},
                ],
            },
            {
                "id": "sonnet",
                "label": "Sonnet",
                "default_pin": "sonnet-5-5",
                "pins": [
                    {"id": "sonnet-5-5", "label": "5.5", "flag": ["--model", "claude-sonnet-5-5"]},
                    {"id": "sonnet-4-6", "label": "4.6", "flag": ["--model", "claude-sonnet-4-6"]},
                    {"id": "sonnet-4-5", "label": "4.5", "flag": ["--model", "claude-sonnet-4-5"]},
                    {"id": "sonnet-4", "label": "4", "flag": ["--model", "claude-sonnet-4"]},
                    {"id": "sonnet-3-7", "label": "3.7", "flag": ["--model", "claude-3-7-sonnet"]},
                    {"id": "sonnet-3-5", "label": "3.5", "flag": ["--model", "claude-3-5-sonnet"]},
                    {"id": "sonnet-3", "label": "3", "flag": ["--model", "claude-3-sonnet"]},
                ],
            },
            {
                "id": "haiku",
                "label": "Haiku",
                "default_pin": "haiku-4-5",
                "pins": [
                    {"id": "haiku-4-5", "label": "4.5", "flag": ["--model", "claude-haiku-4-5"]},
                    {"id": "haiku-3-5", "label": "3.5", "flag": ["--model", "claude-3-5-haiku"]},
                    {"id": "haiku-3", "label": "3", "flag": ["--model", "claude-3-haiku"]},
                ],
            },
            {
                "id": "fable",
                "label": "Fable",
                "default_pin": "fable-5-1",
                "pins": [
                    {"id": "fable-5-1", "label": "5.1", "flag": ["--model", "claude-fable-5-1"]},
                    {"id": "fable-5", "label": "5", "flag": ["--model", "claude-fable-5"]},
                ],
            },
        ],
        "default_family": "opus",
        "reasoning_levels": ["low", "medium", "high", "xhigh", "max"],
    },
    "codex": {
        "command": [
            "codex",
            "exec",
            "--skip-git-repo-check",
            "--dangerously-bypass-approvals-and-sandbox",
        ],
        "stream_format": "codex-json",
        "stream_flags": ["--json"],
        "mcp_style": "codex-config",
        "login_command": ["codex", "login", "--device-auth"],
        "logout_command": ["codex", "logout"],
        "status_command": ["codex", "login", "status"],
        "versions": [
            {
                "id": "gpt-6",
                "label": "GPT-6",
                "default_pin": "gpt-6-astra",
                "pins": [
                    {"id": "gpt-6-astra", "label": "Astra", "flag": ["-m", "gpt-6-astra"]},
                    {"id": "gpt-6-sol", "label": "Sol", "flag": ["-m", "gpt-6-sol"]},
                    {"id": "gpt-6-luna", "label": "Luna", "flag": ["-m", "gpt-6-luna"]},
                ],
            },
            {
                "id": "gpt-5-6",
                "label": "GPT-5.6",
                "default_pin": "gpt-5-6-sol",
                "pins": [
                    {"id": "gpt-5-6-sol", "label": "Sol", "flag": ["-m", "gpt-5.6-sol"]},
                    {"id": "gpt-5-6-terra", "label": "Terra", "flag": ["-m", "gpt-5.6-terra"]},
                    {"id": "gpt-5-6-luna", "label": "Luna", "flag": ["-m", "gpt-5.6-luna"]},
                ],
            },
            {
                "id": "gpt-5",
                "label": "GPT-5",
                "default_pin": "gpt-5-5",
                "pins": [
                    {"id": "gpt-5-5", "label": "5.5", "flag": ["-m", "gpt-5.5"]},
                    {"id": "gpt-5-4", "label": "5.4", "flag": ["-m", "gpt-5.4"]},
                ],
            },
        ],
        "default_family": "gpt-6",
        "reasoning_levels": ["minimal", "low", "medium", "high", "xhigh"],
    },
    "cursor-agent": {
        "command": ["cursor-agent", "-p", "--trust", "--force", "--sandbox", "disabled"],
        "stream_format": "cursor-stream-json",
        "stream_flags": ["--output-format", "stream-json"],
        "mcp_style": "cursor-workspace-file",
        "login_command": ["cursor-agent", "login"],
        "logout_command": ["cursor-agent", "logout"],
        "status_command": ["cursor-agent", "status"],
        "list_command": ["cursor-agent", "--list-models"],
        "versions": [
            {
                "id": "sonnet",
                "label": "Sonnet",
                "default_pin": "sonnet-4-thinking",
                "pins": [
                    {
                        "id": "sonnet-4-thinking",
                        "label": "4 thinking",
                        "flag": ["--model", "sonnet-4-thinking"],
                    },
                    {"id": "sonnet-4", "label": "4", "flag": ["--model", "sonnet-4"]},
                ],
            },
            {
                "id": "opus",
                "label": "Opus",
                "default_pin": "opus-4",
                "pins": [
                    {"id": "opus-4", "label": "4", "flag": ["--model", "opus-4"]},
                ],
            },
            {
                "id": "gpt",
                "label": "GPT",
                "default_pin": "gpt-5-5",
                "pins": [
                    {"id": "gpt-5-5", "label": "5.5", "flag": ["--model", "gpt-5.5"]},
                    {"id": "gpt-5", "label": "5", "flag": ["--model", "gpt-5"]},
                ],
            },
        ],
        "default_family": "sonnet",
        "reasoning_levels": ["low", "medium", "high"],
    },
}
