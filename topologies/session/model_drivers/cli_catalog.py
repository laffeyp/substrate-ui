# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The drivers Substrate can speak with, each with its argv, its profile, the command that lists its
models and, where the list gives no context window, what asks the program for it."""

from __future__ import annotations

from topologies.session.model_drivers.driver import Driver, McpStyle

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
    window_input=b"/context",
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
)

GROK = Driver(
    name="grok",
    command=("grok", "-p", "--always-approve"),
    stream_format="cursor-stream-json",
    stream_flags=("--output-format", "stream-json"),
    mcp_style=McpStyle.CURSOR_WORKSPACE_FILE,
    login_command=("grok", "login", "--device-auth"),
    logout_command=("grok", "logout"),
    status_command=("grok", "whoami"),
    list_command=("grok", "agent", "stdio"),
    list_input=(
        b'{"jsonrpc":"2.0","id":1,"method":"initialize",'
        b'"params":{"protocolVersion":1,"clientCapabilities":{}}}\n'
        b'{"jsonrpc":"2.0","id":2,"method":"session/new",'
        b'"params":{"cwd":"/tmp","mcpServers":[]}}\n'
    ),
)

KNOWN_CLI_ADAPTERS: dict[str, Driver] = {driver.name: driver for driver in (CLAUDE, CODEX, GROK)}
