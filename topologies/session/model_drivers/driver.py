# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A driver: a command-line program that answers as a model, how it is run, its models, and a
model's reasoning levels."""

from __future__ import annotations

from enum import StrEnum

from msgspec import Struct


class McpStyle(StrEnum):
    CLAUDE_CONFIG = "claude-mcp-config"
    CODEX_CONFIG = "codex-config"
    CURSOR_WORKSPACE_FILE = "cursor-workspace-file"


class ReasoningLevels(Struct, frozen=True):
    levels: tuple[str, ...] = ()
    default: str | None = None
    can_disable: bool = False


class ModelPin(Struct, frozen=True):
    id: str
    label: str
    flag: tuple[str, ...]


class ModelFamily(Struct, frozen=True):
    id: str
    label: str
    default_pin: str
    pins: tuple[ModelPin, ...]

    def pin(self, pin_id: str) -> ModelPin | None:
        return next((pin for pin in self.pins if pin.id == pin_id), None)


class Driver(Struct, frozen=True, kw_only=True):
    name: str
    command: tuple[str, ...] = ()
    isolation_flags: tuple[str, ...] = ()
    system_flag: tuple[str, ...] = ()
    env: dict[str, str] = {}
    stream_format: str | None = None
    stream_flags: tuple[str, ...] = ()
    mcp_style: McpStyle | None = None
    slash_commands: bool = False
    login_command: tuple[str, ...] = ()
    logout_command: tuple[str, ...] = ()
    status_command: tuple[str, ...] = ()
    list_command: tuple[str, ...] = ()
    list_input: bytes = b""
    window_input: bytes = b""
