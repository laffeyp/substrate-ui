# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A stand-in for a CLI's login command, run inside the server's pty by the pty-route characterization
(sprint 653).

`tests/test_pty_routes_characterization.py` writes a one-line wrapper on PATH, named for the CLI under
test, that runs this file with one argument, the mode. Each mode is one login shape the card must show:

- `echo`: print a prompt, read one line from stdin, print it back, exit 0.
- `exit3`: print one line, exit 3 (a login that fails).
- `wait`: print one line, then wait to be killed (a login the user cancels).
- `flood`: print more bytes than the server's pty buffer holds, ending in `END`.
- `env`: print the value `NO_OPEN_BROWSER` has in this process's environment.

Every write is flushed at once: the server reads the pty as the child writes, and the test pins the order
of what arrives.
"""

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
