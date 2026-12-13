# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The refusals a one-shot application run and a turn raise, for a caller to map to its own
answer."""

from __future__ import annotations


class UnknownApplication(Exception):
    def __init__(self, name: str) -> None:
        super().__init__(f"unknown application {name!r}")


class SessionApplication(Exception):
    def __init__(self, name: str) -> None:
        super().__init__(
            f"application {name!r} has runs='session'; open it via "
            "POST /api/session (session-shape apps do not dispatch through /run)"
        )


class MissingInput(Exception):
    pass


class NoBuilder(Exception):
    def __init__(self, name: str, composite: bool = False) -> None:
        if composite:
            super().__init__(
                f"composite application {name!r} has no builder in COMPOSITE_APP_BUILDERS"
            )
        else:
            super().__init__(
                f"application {name!r} has no dispatch builder in "
                "APP_BUILDERS; the manifest parses but no runner is wired"
            )


class BuilderFailed(Exception):
    pass


class UnknownRun(Exception):
    def __init__(self, run_id: str) -> None:
        super().__init__(f"unknown run_id {run_id!r} (started via await_completion=false?)")


class Stopping(Exception):
    def __init__(self) -> None:
        super().__init__("the daemon is shutting down")
