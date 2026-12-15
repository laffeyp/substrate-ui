# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""O-26: an MCP call to a session whose step's loop has closed gets the no-running-step error."""

from __future__ import annotations

import asyncio
import gc
import warnings
from contextlib import AbstractContextManager
from typing import Any

from topologies.session.model_drivers.mcp_channel import McpChannel
from topologies.session.model_drivers.mcp_channel import McpChannels

SESSION = "s_defect_closed_loop"


def _call() -> dict[str, Any]:
    return {
        "jsonrpc": "2.0",
        "id": 7,
        "method": "tools/call",
        "params": {"name": "calculator", "arguments": {"expression": "1+1"}},
    }


def _channels_whose_loop_closed() -> tuple[McpChannels, AbstractContextManager[McpChannel]]:
    channels = McpChannels()
    loop = asyncio.new_event_loop()
    context = channels.open(SESSION, {})

    async def enter() -> None:
        context.__enter__()

    loop.run_until_complete(enter())
    loop.close()
    return channels, context


def test_a_call_against_a_closed_loop_is_answered_with_the_no_running_step_error() -> None:
    channels, context = _channels_whose_loop_closed()
    answer = channels.handle_jsonrpc(SESSION, _call())
    assert answer is not None
    assert answer["id"] == 7
    assert answer["error"]["code"] == -32000
    assert SESSION in answer["error"]["message"]
    assert context is not None


def test_a_call_against_a_closed_loop_leaves_no_coroutine_unawaited() -> None:
    channels, context = _channels_whose_loop_closed()
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        channels.handle_jsonrpc(SESSION, _call())
        gc.collect()
    assert [
        str(warning.message) for warning in caught if "never awaited" in str(warning.message)
    ] == []
