# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""EndCallbacks runs what was registered, in registration order, with the session and the reason."""

from __future__ import annotations

from topologies.session.session_management.session_catalog.end_callbacks import EndCallbacks


def test_callbacks_run_in_registration_order_with_the_session_and_the_reason() -> None:
    calls: list[tuple[str, str, str]] = []
    callbacks = EndCallbacks()
    callbacks.register(lambda session_id, because: calls.append(("first", session_id, because)))
    callbacks.register(lambda session_id, because: calls.append(("second", session_id, because)))

    callbacks.run("s_one", "its session ended")

    assert calls == [
        ("first", "s_one", "its session ended"),
        ("second", "s_one", "its session ended"),
    ]


def test_nothing_registered_runs_nothing() -> None:
    EndCallbacks().run("s_one", "its session ended")


def test_a_callback_registered_later_runs_on_the_next_call_only() -> None:
    calls: list[str] = []
    callbacks = EndCallbacks()
    callbacks.run("s_one", "its session ended")
    callbacks.register(lambda session_id, because: calls.append(session_id))
    callbacks.run("s_two", "its session was deleted")
    assert calls == ["s_two"]
