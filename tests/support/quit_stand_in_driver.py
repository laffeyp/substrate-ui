# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A stand-in for the `claude` command in the quit tests: it answers `/context` with a recorded
answer, and on any other prompt records its process id and role and makes the tool calls the prompt
names through the daemon's tool server; a prompt that names a held run and holds no tool call keeps
it asleep, and `SLOW n` in a prompt sleeps n seconds first."""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.request
from pathlib import Path

TOOL_CALL = re.compile(r"CALL (c\d+) (\w+) (\{[^\n]*\})")
RUN_MARK = "HELDRUN"
SLOW_MARK = re.compile(r"SLOW (\d+)")
CONTEXT_ANSWER = (
    Path(__file__).resolve().parents[1]
    / "fixtures"
    / "model_lists"
    / "claude-context-opus-5-6-2026-12-29.txt"
)


def tool_server_url(arguments: list[str]) -> str | None:
    for index, argument in enumerate(arguments):
        if argument == "--mcp-config":
            return str(json.loads(arguments[index + 1])["mcpServers"]["substrate"]["url"])
    return None


def role_of(prompt: str) -> str:
    if RUN_MARK in prompt and not re.search(r"CALL c\d+ ", prompt):
        return "run_driver"
    return "step"


def record_start(state_directory: Path, role: str) -> None:
    with open(state_directory / "pids.log", "a") as pids_log:
        pids_log.write(json.dumps({"pid": os.getpid(), "role": role}) + "\n")


def make_tool_calls(prompt: str, url: str | None, state_directory: Path) -> int:
    done_path = state_directory / "done_calls"
    done = set(done_path.read_text().split()) if done_path.exists() else set()
    made = 0
    for match in TOOL_CALL.finditer(prompt):
        call_id, tool, arguments = match.group(1), match.group(2), json.loads(match.group(3))
        if call_id in done or url is None:
            continue
        with open(done_path, "a") as done_file:
            done_file.write(call_id + "\n")
        body = json.dumps(
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/call",
                "params": {"name": tool, "arguments": arguments},
            }
        ).encode()
        request = urllib.request.Request(
            url, data=body, headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(request, timeout=3600) as answer:
            answer.read()
        made += 1
    return made


def main() -> None:
    arguments = sys.argv[1:]
    standard_input = "" if sys.stdin.isatty() else sys.stdin.read()
    if standard_input == "/context":
        print(CONTEXT_ANSWER.read_text(encoding="utf-8"))
        return
    prompt = standard_input + "\n" + "\n".join(arguments)
    state_directory = Path(os.environ["STANDIN_STATE"])
    state_directory.mkdir(parents=True, exist_ok=True)
    role = role_of(prompt)
    record_start(state_directory, role)
    made = make_tool_calls(prompt, tool_server_url(arguments), state_directory)
    slow = SLOW_MARK.search(prompt)
    if slow:
        time.sleep(float(slow.group(1)))
    if role == "run_driver":
        time.sleep(float(os.environ["STANDIN_RUN_SLEEP"]))
    print(json.dumps({"type": "result", "result": f"stand-in made {made} calls", "usage": {}}))


if __name__ == "__main__":
    main()
