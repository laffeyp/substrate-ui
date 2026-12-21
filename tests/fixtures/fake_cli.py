# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A stand-in for the sign-in command of a command-line driver, run in the server's terminal. Its
one argument chooses what it does: `echo` reads a line and prints it back, `exit3` fails, `wait`
waits to be killed, `flood` prints more than the server's buffer holds, and `env` prints the
value of `NO_OPEN_BROWSER`. Every write is flushed at once."""

from __future__ import annotations

import os
import sys
import time

FLOOD_BYTES = 600 * 1024


def _say(text: str) -> None:
    sys.stdout.write(text)
    sys.stdout.flush()


def main(argv: list[str]) -> int:
    mode = argv[1] if len(argv) > 1 else "echo"
    if mode == "echo":
        _say("Enter code: ")
        line = sys.stdin.readline()
        _say(f"got: {line.strip()}\n")
        return 0
    if mode == "exit3":
        _say("login failed\n")
        return 3
    if mode == "wait":
        _say("waiting\n")
        time.sleep(60)
        return 0
    if mode == "flood":
        _say("x" * FLOOD_BYTES + "END")
        return 0
    if mode == "env":
        _say(f"NO_OPEN_BROWSER={os.environ.get('NO_OPEN_BROWSER', 'unset')}\n")
        return 0
    raise SystemExit(f"unknown mode {mode!r}")


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
