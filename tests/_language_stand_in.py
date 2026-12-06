# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A stand-in for the language child's command, for tests (sprint 722).

`language_child.child_command` names the process the daemon starts for each language view. A test
that needs to count the launches, slow one, fail one or load the CPU swaps it with the command this
module builds: a script that records its pid, does what the test asks, then runs the real child
(`language_child.main`), so the answer is the real one.
"""

from __future__ import annotations

import os
import sys
from collections.abc import Callable
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

_SCRIPT = """\
import os, sys, time
sys.path.insert(0, {repo!r})
sys.path.insert(0, {tests!r})
import language_child
from _language_stand_in import busy_work

with open({log!r}, "a") as launches:
    launches.write(str(os.getpid()) + "\\n")
time.sleep({delay})
busy_work({sorts})
if {exit_code!r} is not None:
    os._exit({exit_code!r})
if {raises!r}:
    def failing(root):
        raise {raises}
    language_child.language_view = failing
sys.exit(language_child.main(sys.argv))
"""


def busy_work(sorts: int) -> None:
    """CPU work that holds the interpreter lock for most of its time: each `sorted` of three million
    unsorted integers is one call into C that runs about 0.7 s without letting another thread in. In
    a child process it costs the daemon nothing; run in the daemon's own process it stalls every
    other thread for as long as each call takes."""
    data = [(i * 2654435761) % 4294967296 for i in range(3_000_000)]
    for _ in range(sorts):
        sorted(data)


class StandIn:
    """The command and the record of its launches."""

    def __init__(
        self, folder: Path, *, delay: float, sorts: int, raises: str, exit_code: int | None
    ) -> None:
        self.log = folder / "language_child_launches.txt"
        self.log.write_text("")
        self.script = folder / "language_child_stand_in.py"
        self.script.write_text(
            _SCRIPT.format(
                repo=str(REPO),
                tests=str(REPO / "tests"),
                log=str(self.log),
                delay=delay,
                sorts=sorts,
                raises=raises,
                exit_code=exit_code,
            )
        )

    def command(self, record_root: Path) -> list[str]:
        return [sys.executable, str(self.script), str(record_root), str(os.getpid())]

    def pids(self) -> list[int]:
        """The pid of each child launched so far, in launch order."""
        return [int(line) for line in self.log.read_text().split()]


def stand_in(
    folder: Path,
    *,
    delay: float = 0.0,
    sorts: int = 0,
    raises: str = "",
    exit_code: int | None = None,
) -> StandIn:
    """A `StandIn` that waits `delay` seconds, runs `busy_work(sorts)`, then either ends with
    `exit_code` and no answer, raises `raises` (the text after `raise`, such as `ValueError("x")`) in
    place of the view, or answers as the real child does."""
    return StandIn(folder, delay=delay, sorts=sorts, raises=raises, exit_code=exit_code)


def alive(pid: int) -> bool:
    """Whether a process with this pid exists (a zombie counts; the daemon reaps its own)."""
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def wait_until(condition: Callable[[], bool], seconds: float) -> bool:
    """Poll `condition` every 20 ms until it holds or `seconds` pass."""
    import time

    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return True
        time.sleep(0.02)
    return condition()
