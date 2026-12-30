# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The errors a one-shot application run and a turn are refused with, which the server's routes and
the session's tools each map to an answer of their own, and the errors of a driver's program that
fails, a list of models that cannot be read and a context window that cannot be read."""

from __future__ import annotations


class UnknownApplicationError(Exception):
    def __init__(self, name: str) -> None:
        super().__init__(f"unknown application {name!r}")


class SessionApplicationError(Exception):
    def __init__(self, name: str) -> None:
        super().__init__(
            f"application {name!r} has runs='session'; open it via "
            "POST /api/session (session-shape apps do not dispatch through /run)"
        )


class MissingInputError(Exception):
    pass


class NoBuilderError(Exception):
    def __init__(self, name: str, *, composite: bool = False) -> None:
        if composite:
            super().__init__(
                f"composite application {name!r} has no builder in COMPOSITE_APP_BUILDERS"
            )
        else:
            super().__init__(
                f"application {name!r} has no dispatch builder in "
                "APP_BUILDERS; the manifest parses but no runner is wired"
            )


class BuilderFailedError(Exception):
    pass


class UnknownRunError(Exception):
    def __init__(self, run_id: str) -> None:
        super().__init__(f"unknown run_id {run_id!r} (started via await_completion=false?)")


class StoppingError(Exception):
    def __init__(self) -> None:
        super().__init__("the daemon is shutting down")


class ModelListError(Exception):
    pass


class ProgramError(Exception):
    pass


class ContextWindowError(Exception):
    pass
