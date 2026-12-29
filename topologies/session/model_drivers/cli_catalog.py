# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The drivers Substrate can speak with, each with its argv, its profile and its models."""

from __future__ import annotations

from topologies.session.model_drivers.driver import Driver, McpStyle, ModelFamily, ModelPin

CLAUDE = Driver(
    name="claude",
    command=("claude", "-p"),
    isolation_flags=(
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--dangerously-skip-permissions",
    ),
    system_flag=("--system-prompt",),
    env={"CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS": "1"},
    stream_format="claude-stream-json",
    stream_flags=("--output-format", "stream-json", "--verbose"),
    mcp_style=McpStyle.CLAUDE_CONFIG,
    slash_commands=True,
    login_command=("claude", "auth", "login"),
    logout_command=("claude", "auth", "logout"),
    status_command=("claude", "auth", "status"),
    list_command=(
        "claude",
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--setting-sources",
        "",
        "--strict-mcp-config",
    ),
    list_input=b'{"type":"control_request","request_id":"r1","request":{"subtype":"initialize"}}\n',
    versions=(
        ModelFamily(
            id="opus",
            label="Opus",
            default_pin="opus-5-5",
            pins=(
                ModelPin("opus-5-5", "5.5", ("--model", "claude-opus-5-5")),
                ModelPin("opus-4-8", "4.8", ("--model", "claude-opus-4-8")),
                ModelPin("opus-4-7", "4.7", ("--model", "claude-opus-4-7")),
                ModelPin("opus-4-6", "4.6", ("--model", "claude-opus-4-6")),
                ModelPin("opus-4-5", "4.5", ("--model", "claude-opus-4-5")),
                ModelPin("opus-4-1", "4.1", ("--model", "claude-opus-4-1")),
                ModelPin("opus-4", "4", ("--model", "claude-opus-4")),
                ModelPin("opus-3", "3", ("--model", "claude-3-opus")),
            ),
        ),
        ModelFamily(
            id="sonnet",
            label="Sonnet",
            default_pin="sonnet-5-5",
            pins=(
                ModelPin("sonnet-5-5", "5.5", ("--model", "claude-sonnet-5-5")),
                ModelPin("sonnet-4-6", "4.6", ("--model", "claude-sonnet-4-6")),
                ModelPin("sonnet-4-5", "4.5", ("--model", "claude-sonnet-4-5")),
                ModelPin("sonnet-4", "4", ("--model", "claude-sonnet-4")),
                ModelPin("sonnet-3-7", "3.7", ("--model", "claude-3-7-sonnet")),
                ModelPin("sonnet-3-5", "3.5", ("--model", "claude-3-5-sonnet")),
                ModelPin("sonnet-3", "3", ("--model", "claude-3-sonnet")),
            ),
        ),
        ModelFamily(
            id="haiku",
            label="Haiku",
            default_pin="haiku-4-5",
            pins=(
                ModelPin("haiku-4-5", "4.5", ("--model", "claude-haiku-4-5")),
                ModelPin("haiku-3-5", "3.5", ("--model", "claude-3-5-haiku")),
                ModelPin("haiku-3", "3", ("--model", "claude-3-haiku")),
            ),
        ),
        ModelFamily(
            id="fable",
            label="Fable",
            default_pin="fable-5-1",
            pins=(
                ModelPin("fable-5-1", "5.1", ("--model", "claude-fable-5-1")),
                ModelPin("fable-5", "5", ("--model", "claude-fable-5")),
            ),
        ),
    ),
    default_family="opus",
    reasoning_levels=("low", "medium", "high", "xhigh", "max"),
)

CODEX = Driver(
    name="codex",
    command=(
        "codex",
        "exec",
        "--skip-git-repo-check",
        "--dangerously-bypass-approvals-and-sandbox",
    ),
    stream_format="codex-json",
    stream_flags=("--json",),
    mcp_style=McpStyle.CODEX_CONFIG,
    login_command=("codex", "login", "--device-auth"),
    logout_command=("codex", "logout"),
    status_command=("codex", "login", "status"),
    list_command=("codex", "debug", "models"),
    versions=(
        ModelFamily(
            id="gpt-6",
            label="GPT-6",
            default_pin="gpt-6-astra",
            pins=(
                ModelPin("gpt-6-astra", "Astra", ("-m", "gpt-6-astra")),
                ModelPin("gpt-6-sol", "Sol", ("-m", "gpt-6-sol")),
                ModelPin("gpt-6-luna", "Luna", ("-m", "gpt-6-luna")),
            ),
        ),
        ModelFamily(
            id="gpt-5-6",
            label="GPT-5.6",
            default_pin="gpt-5-6-sol",
            pins=(
                ModelPin("gpt-5-6-sol", "Sol", ("-m", "gpt-5.6-sol")),
                ModelPin("gpt-5-6-terra", "Terra", ("-m", "gpt-5.6-terra")),
                ModelPin("gpt-5-6-luna", "Luna", ("-m", "gpt-5.6-luna")),
            ),
        ),
        ModelFamily(
            id="gpt-5",
            label="GPT-5",
            default_pin="gpt-5-5",
            pins=(
                ModelPin("gpt-5-5", "5.5", ("-m", "gpt-5.5")),
                ModelPin("gpt-5-4", "5.4", ("-m", "gpt-5.4")),
            ),
        ),
    ),
    default_family="gpt-6",
    reasoning_levels=("minimal", "low", "medium", "high", "xhigh"),
)

CURSOR_AGENT = Driver(
    name="cursor-agent",
    command=("cursor-agent", "-p", "--trust", "--force", "--sandbox", "disabled"),
    stream_format="cursor-stream-json",
    stream_flags=("--output-format", "stream-json"),
    mcp_style=McpStyle.CURSOR_WORKSPACE_FILE,
    login_command=("cursor-agent", "login"),
    logout_command=("cursor-agent", "logout"),
    status_command=("cursor-agent", "status"),
    list_command=("cursor-agent", "--list-models"),
    versions=(
        ModelFamily(
            id="sonnet",
            label="Sonnet",
            default_pin="sonnet-4-thinking",
            pins=(
                ModelPin("sonnet-4-thinking", "4 thinking", ("--model", "sonnet-4-thinking")),
                ModelPin("sonnet-4", "4", ("--model", "sonnet-4")),
            ),
        ),
        ModelFamily(
            id="opus",
            label="Opus",
            default_pin="opus-4",
            pins=(ModelPin("opus-4", "4", ("--model", "opus-4")),),
        ),
        ModelFamily(
            id="gpt",
            label="GPT",
            default_pin="gpt-5-5",
            pins=(
                ModelPin("gpt-5-5", "5.5", ("--model", "gpt-5.5")),
                ModelPin("gpt-5", "5", ("--model", "gpt-5")),
            ),
        ),
    ),
    default_family="sonnet",
    reasoning_levels=("low", "medium", "high"),
)

KNOWN_CLI_ADAPTERS: dict[str, Driver] = {
    driver.name: driver for driver in (CLAUDE, CODEX, CURSOR_AGENT)
}
