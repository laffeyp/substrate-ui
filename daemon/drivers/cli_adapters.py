# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The CLI-adapter catalog: each CLI Substrate can speak with, its argv and profile."""

from __future__ import annotations

from typing import Any


# The CLI-adapter catalog. Each entry names a CLI Substrate can speak with: an argv that reads a
# prompt as the final positional arg and prints the reply on stdout. Roster-time detection is
# `shutil.which(command[0])`; only present binaries surface. Adding an adapter is one entry here,
# plus a flag in `daemon_driver_resolver` if its argv needs one. No other file names CLI presets.
KNOWN_CLI_ADAPTERS: dict[str, Any] = {
    # `command` is what CommandLineResponder runs for a turn (prompt appended as the final
    # positional arg).
    # `login_command` spawns the CLI's own interactive login flow; Substrate hosts it in a pty and
    # streams its stdout into a transcript card. Only URL-based OAuth flows fit the card;
    # login_command None means the CLI is selectable as a driver but no auth card fires.
    # `logout_command` clears stored creds. `status_command` reports authed state.
    #
    # `versions` names the curated model picks the dropdown exposes per CLI. Each family:
    #   id     - stable identifier the client sends back as driver_version; also feeds cache keys.
    #   label  - short display string for the dropdown row.
    #   pins   - the family's models; a pin's `flag` is the argv fragment appended after `command`.
    # `default_family` is the family whose `default_pin` is used when the client sends no
    # driver_version. No other file names CLI versions.
    #
    # `versions` is the fallback for a CLI with no listing command (`claude` and `codex` have
    # none): /api/models marks it `"source": "curated"`. A CLI with a `list_command`
    # (`cursor-agent --list-models`) is probed live and marked `"source": "live"`.
    # `probe_cli_versions(name)` runs the live command, parses its tree, and falls back to
    # `versions` if there is none or it fails. The curated fallback is edited by hand.
    "claude": {
        "command": ["claude", "-p"],
        # The driver profile. `isolation_flags` switch off what Claude Code would load from this
        # machine: its MCP servers and every settings source (CLAUDE.md, hooks, output style,
        # memory). Its own tools stay on, and `--dangerously-skip-permissions` lets them write and
        # run without a prompt; headless `-p` otherwise starts read-only. `system_flag` carries
        # Substrate's system text.
        # `env` removes Claude Code's git and commit instructions, where its attribution trailer
        # lives. `slash_commands`: `claude -p "/<command>"` runs the command locally.
        "isolation_flags": [
            "--strict-mcp-config",
            "--setting-sources",
            "",
            "--dangerously-skip-permissions",
        ],
        "system_flag": ["--system-prompt"],
        "env": {"CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS": "1"},
        # Its event stream carries every tool call it makes, and it takes Substrate's tools as an
        # MCP server named in `--mcp-config`.
        "stream_format": "claude-stream-json",
        "stream_flags": ["--output-format", "stream-json", "--verbose"],
        "mcp_style": "claude-mcp-config",
        "slash_commands": True,
        "login_command": ["claude", "auth", "login"],
        "logout_command": ["claude", "auth", "logout"],
        "status_command": ["claude", "auth", "status"],
        # No `list_command`: `claude --help` shows no models subcommand, and a bogus `--model`
        # returns `[claude-code:unrecognized_model]` without listing valid choices.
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
        # `exec` refuses to run outside a git repo it trusts, and by default runs read-only. A
        # per-session sandbox is a plain directory, and a session driver has to write: no git
        # check, no sandbox, no approvals.
        "command": [
            "codex",
            "exec",
            "--skip-git-repo-check",
            "--dangerously-bypass-approvals-and-sandbox",
        ],
        # `exec --json` streams every item; an MCP server is a config override.
        "stream_format": "codex-json",
        "stream_flags": ["--json"],
        "mcp_style": "codex-config",
        # `--device-auth` prints the URL and a one-time code to stdout without spawning a local
        # callback server, so the pty renders cleanly even when Substrate is sandboxed.
        "login_command": ["codex", "login", "--device-auth"],
        "logout_command": ["codex", "logout"],
        "status_command": ["codex", "login", "status"],
        # No `list_command`: codex has no `list-models` subcommand.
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
        # Headless, cursor-agent stops at "Workspace Trust Required" without `--trust`, and only
        # proposes file changes without `--force`. A session driver has to work and write.
        "command": ["cursor-agent", "-p", "--trust", "--force", "--sandbox", "disabled"],
        # Its stream carries every tool call.
        "stream_format": "cursor-stream-json",
        "stream_flags": ["--output-format", "stream-json"],
        # Its MCP servers come from `.cursor/mcp.json` in the workspace (see `mcp_flags`).
        "mcp_style": "cursor-workspace-file",
        # `cli_pty_start` sets NO_OPEN_BROWSER=1, which keeps the auth URL in stdout instead of
        # also opening an OS browser.
        "login_command": ["cursor-agent", "login"],
        "logout_command": ["cursor-agent", "logout"],
        # `cursor-agent status` (alias `whoami`) prints "Not logged in" when unauthed. With no
        # status command, authed would be None and an unauthed cursor-agent would be offered, every
        # turn returning empty.
        "status_command": ["cursor-agent", "status"],
        # `cursor-agent --list-models` prints the account's supported models when authed. The probe
        # runs it with a short timeout; on any failure (unauthed, network) the fallback below
        # applies with source="curated".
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
    # Not in the catalog: opencode (unsupported); aider (no login command, it takes an API key per
    # invocation); gemini (the CLI is deprecated upstream).
}
