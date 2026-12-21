# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The MCP channel, over which a driver's program calls the tools of its session.

While a driver's model step runs, the step holds a channel open for its session, and the server's
MCP route hands each JSON-RPC message to `handle_jsonrpc`. A `tools/call` is put on the channel and
waits. The model step takes it off and records it as a `ToolCall` of origin `mcp`; the `tool`
Producer runs it like any other call and writes the `ToolResult`, and `deliver` hands that result to
the request that waits. The result starts no model step: the program that asked is still running,
and reads it over MCP.
"""

from __future__ import annotations

import asyncio
import concurrent.futures
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any, Final

from substrate_tools.tool import Tool
from substrate_tools.tool_arguments import ollama_tools
from topologies.session.session_vocabulary.kinds import SUBSTRATE_MCP_SERVER

MCP_PROTOCOL_VERSION: Final[str] = "2025-06-18"

_METHOD_NOT_FOUND: Final[int] = -32601
_INVALID_PARAMS: Final[int] = -32602
_NO_RUNNING_STEP: Final[int] = -32000

_CALL_WAIT_SECONDS: Final[float] = 3600.0


def calls_substrate_mcp(tool: str) -> bool:
    return tool.startswith(
        (
            f"mcp__{SUBSTRATE_MCP_SERVER}__",
            f"{SUBSTRATE_MCP_SERVER}.",
            f"{SUBSTRATE_MCP_SERVER}-",
        )
    )


@dataclass
class McpCall:
    tool: str
    arguments: dict[str, Any]
    reply: concurrent.futures.Future[tuple[bool, str]] = field(
        default_factory=concurrent.futures.Future
    )


@dataclass
class McpChannel:
    tools: dict[str, Tool]
    loop: asyncio.AbstractEventLoop
    calls: asyncio.Queue[McpCall]
    pending: dict[str, concurrent.futures.Future[tuple[bool, str]]] = field(default_factory=dict)


def _answered(message_id: object, result: dict[str, Any]) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": message_id, "result": result}


def _refused(message_id: object, code: int, reason: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": message_id, "error": {"code": code, "message": reason}}


def _no_running_step(message_id: object, session_id: str) -> dict[str, Any]:
    return _refused(message_id, _NO_RUNNING_STEP, f"session {session_id} has no running model step")


class McpChannels:
    def __init__(self) -> None:
        self._channels: dict[str, McpChannel] = {}
        self._lock = threading.Lock()

    @contextmanager
    def open(self, session_id: str, tools: dict[str, Tool]) -> Iterator[McpChannel]:
        channel = McpChannel(
            tools=dict(tools), loop=asyncio.get_running_loop(), calls=asyncio.Queue()
        )
        with self._lock:
            self._channels[session_id] = channel
        try:
            yield channel
        finally:
            with self._lock:
                if self._channels.get(session_id) is channel:
                    del self._channels[session_id]
            ended = (False, "the session's model step ended before the call returned")
            while not channel.calls.empty():
                channel.calls.get_nowait().reply.set_result(ended)
            for future in channel.pending.values():
                if not future.done():
                    future.set_result(ended)
            channel.pending.clear()

    def tool_list(self, tools: dict[str, Tool]) -> list[dict[str, Any]]:
        functions = [described["function"] for described in ollama_tools(tools)]
        return [
            {
                "name": function["name"],
                "description": function["description"],
                "inputSchema": function["parameters"],
            }
            for function in functions
        ]

    def _open_channel(self, session_id: str) -> McpChannel | None:
        with self._lock:
            return self._channels.get(session_id)

    def deliver(self, session_id: str, call_id: str, output: str, *, ok: bool) -> None:
        channel = self._open_channel(session_id)
        if channel is None:
            return
        reply = channel.pending.pop(call_id, None)
        if reply is not None and not reply.done():
            reply.set_result((ok, output))

    def handle_jsonrpc(self, session_id: str, message: dict[str, Any]) -> dict[str, Any] | None:
        method = message.get("method")
        message_id = message.get("id")
        if isinstance(method, str) and method.startswith("notifications/"):
            return None
        if method == "tools/call":
            return self._answer_call(session_id, message_id, message.get("params") or {})
        result = self._result_of(method, session_id)
        if result is None:
            return _refused(message_id, _METHOD_NOT_FOUND, f"method not found: {method}")
        return _answered(message_id, result)

    def _result_of(self, method: object, session_id: str) -> dict[str, Any] | None:
        if method == "initialize":
            return {
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": SUBSTRATE_MCP_SERVER, "version": "1"},
            }
        if method == "ping":
            return {}
        if method == "tools/list":
            channel = self._open_channel(session_id)
            return {"tools": self.tool_list(channel.tools) if channel else []}
        return None

    def _answer_call(
        self, session_id: str, message_id: object, asked: dict[str, Any]
    ) -> dict[str, Any]:
        channel = self._open_channel(session_id)
        if channel is None:
            return _no_running_step(message_id, session_id)
        name = asked.get("name")
        arguments = asked.get("arguments") or {}
        if not isinstance(name, str) or not isinstance(arguments, dict):
            return _refused(
                message_id, _INVALID_PARAMS, "tools/call takes a name and an arguments object"
            )
        call = McpCall(tool=name, arguments=arguments)
        putting = channel.calls.put(call)
        try:
            asyncio.run_coroutine_threadsafe(putting, channel.loop)
        except RuntimeError:
            putting.close()
            return _no_running_step(message_id, session_id)
        try:
            ok, output = call.reply.result(timeout=_CALL_WAIT_SECONDS)
        except concurrent.futures.TimeoutError:
            return _refused(
                message_id, _NO_RUNNING_STEP, f"{name}: the model step did not run the call"
            )
        return _answered(
            message_id, {"content": [{"type": "text", "text": output}], "isError": not ok}
        )


__all__ = [
    "MCP_PROTOCOL_VERSION",
    "McpCall",
    "McpChannel",
    "McpChannels",
    "calls_substrate_mcp",
]
