# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's event stream on a terminal: how a record line is drawn and how the stream is read."""

from __future__ import annotations

from typing import Any

import click

from command_line import daemon_client
from command_line.console import console
from substrate.agents.tool_loop.events import FINAL_ANSWER, TOOL_CALL, TOOL_RESULT
from substrate.kernel.kinds import RUN_FINALISED
from substrate.session.structs import MODEL_REPLY


def render_stream_line(env: dict[str, Any], *, verbose: bool = False) -> None:
    import json as _json

    kind = str(env.get("kind", ""))
    payload = env.get("payload") or {}
    if not isinstance(payload, dict):
        return
    if kind == MODEL_REPLY:
        text = str(payload.get("text", ""))
        if text:
            click.echo(text)
    elif kind == FINAL_ANSWER:
        return
    elif kind == TOOL_CALL:
        tool_name = str(payload.get("tool", "?"))
        args = payload.get("args", [])
        args_str = ", ".join(repr(a) for a in args) if isinstance(args, list) else str(args)
        console.print(f"→ {tool_name}({args_str})")
    elif kind == TOOL_RESULT:
        ok = bool(payload.get("ok", True))
        if ok:
            output = payload.get("output", "")
            try:
                size = len(_json.dumps(output))
            except (TypeError, ValueError):
                size = len(str(output))
            console.print(f"← ok ({size} bytes)")
        else:
            console.print(f"← FAIL: {payload.get('error', 'unknown')}")
    elif kind.startswith("substrate.") and verbose:
        console.print(f"[substrate] {kind}")


def sse_stream(session_id: str, stop_event: Any, *, verbose: bool = False) -> None:
    import json as _json

    try:
        conn = daemon_client.connect(timeout=None)
        conn.request("GET", f"/api/session/{session_id}/events?since_seq=-1")
        resp = conn.getresponse()
    except Exception:  # noqa: BLE001 — daemon dropped; end the stream quietly
        return
    buf = b""
    try:
        while not stop_event.is_set():
            try:
                chunk = resp.read1(65536)
            except Exception:  # noqa: BLE001 — connection dropped mid-read
                break
            if not chunk:
                break
            buf += chunk
            while b"\n\n" in buf:
                block, buf = buf.split(b"\n\n", 1)
                for line in block.splitlines():
                    if not line.startswith(b"data: "):
                        continue
                    raw = line[len(b"data: ") :]
                    try:
                        env = _json.loads(raw)
                    except ValueError:
                        continue
                    render_stream_line(env, verbose=verbose)
                    if str(env.get("kind", "")) == RUN_FINALISED:
                        stop_event.set()
                        return
    finally:
        try:
            resp.close()
            conn.close()
        except OSError:
            pass
