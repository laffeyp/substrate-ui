# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The daemon's config and its quit: the sweep that ends every session, its clocks, and the refusal
of a turn once it starts."""

from __future__ import annotations

import time
import traceback
from pathlib import Path
from typing import TYPE_CHECKING, Any

from substrate_boundary import (
    FreshSessionRequiresUserMessage,
    SessionStatus,
    api,
)

if TYPE_CHECKING:
    from daemon.app_state import App


def load_daemon_config(config_path: Path | None = None) -> dict[str, Any]:
    """`{"turn_queue_cap": int}` read from `~/.substrate/config.toml`.

    A missing file or key takes the default; a malformed file logs a warning and takes it too.
    """
    import tomllib

    path = config_path if config_path is not None else api.substrate_home() / "config.toml"
    defaults: dict[str, Any] = {"turn_queue_cap": 4}
    if not path.exists():
        return defaults
    try:
        with path.open("rb") as fp:
            data = tomllib.load(fp)
    except (OSError, tomllib.TOMLDecodeError) as exc:
        print(f"daemon config at {path}: {api.describe_error(exc)}; using defaults", flush=True)
        return defaults
    section = data.get("session")
    session_section = section if isinstance(section, dict) else {}
    cap = session_section.get("turn_queue_cap", defaults["turn_queue_cap"])
    if isinstance(cap, int) and cap >= 1:
        defaults["turn_queue_cap"] = cap
    return defaults


def interrupt_then_end(
    app: App,
    session_id: str,
    source: str,
    timeout_seconds: float,
    lock_timeout_seconds: float | None = None,
) -> tuple[Any, Path]:
    """End a session, hard-interrupting its running turn first; raises what `turn_sync` raises.

    The end turn waits for the session's lock and turns have no time limit, so without the
    interrupt, ending mid-turn waits for the model to finish."""
    from substrate_boundary import SessionEndRequested

    if app.registry is None:
        raise RuntimeError("no session registry: the daemon has not started")
    manifest = app.registry.get(session_id)
    if manifest is not None and manifest.status == SessionStatus.RUNNING:
        try:
            app.registry.interrupt(session_id, tier="hard")
        except Exception as exc:  # noqa: BLE001 — best-effort; the end below still runs
            traceback.print_exception(exc)
    return app.registry.turn_sync(
        session_id,
        resume_event=SessionEndRequested(session_id=session_id, source=source),
        timeout_seconds=timeout_seconds,
        lock_timeout_seconds=lock_timeout_seconds,
    )


# The quit's clocks. The sweep stops starting sessions at SHUTDOWN_SWEEP_DEADLINE_S; the server
# ends itself at SHUTDOWN_HARD_DEADLINE_S. Electron kills the process group at KILL_GRACE_MS
# (electron/main.ts), which must be later: a server deadline after the kill never fires.
# tests/test_quit_clocks_519.py holds the order.
SHUTDOWN_SWEEP_DEADLINE_S = 30.0


SHUTDOWN_HARD_DEADLINE_S = 40.0


class DaemonStopping(Exception):
    """A turn that was waiting for its session's lock got it after the shutdown began."""


def refuse_turn_while_stopping(app: App) -> None:
    """Refuse a turn that takes its session's lock after shutdown began.

    Called from `resume_event_builder`, under the lock. After the sweep (`shutdown_all_sessions`)
    interrupts a turn, a queued POST /turn can take the lock first and start a turn the sweep never
    interrupts; its tool thread then holds the interpreter until the hard deadline (40.2 s
    measured). `shutdown_started` is set before the first interrupt (`_claim_shutdown`)."""
    if app.shutdown_started.is_set():
        raise DaemonStopping("the daemon is shutting down")


def shutdown_all_sessions(
    app: App,
    *,
    per_session_timeout: float = 10.0,
    deadline_s: float = SHUTDOWN_SWEEP_DEADLINE_S,
) -> dict[str, int]:
    """End every running or parked session on daemon shutdown, one at a time; return the counts.

    Each session not yet `ended` or `interrupted` gets `SessionEndRequested(source=
    "daemon_shutdown")` through `SessionRegistry.turn_sync`, waiting up to `per_session_timeout`
    seconds. A fresh session (manifest only, record never opened) is marked `ended` without
    opening a record. An exception on one session does not stop the loop.

    Counts: ended (clean SessionEnded), skipped_fresh, skipped_ended (already ended or
    interrupted), failed (unexpected exception), busy (another turn held the lock past the
    timeout), deferred (`deadline_s` passed first; its record says where it stands for the next
    boot), background_stopped (bash background tasks stopped).
    """
    from substrate_boundary import SessionBusy

    result = {
        "ended": 0,
        "skipped_fresh": 0,
        "skipped_ended": 0,
        "failed": 0,
        "busy": 0,
        "deferred": 0,
        "background_stopped": 0,
    }
    started = time.monotonic()
    # A language computation running as a child process does not outlive the daemon.
    app.language_children.stop_all()
    if app.registry is None:
        return result
    # Background commands do not outlive the daemon; the sweep below cannot undo this.
    try:
        result["background_stopped"] = app.tasks.stop_all("the app quit")
    except Exception as exc:  # noqa: BLE001 — shutdown must not raise
        traceback.print_exception(exc)
    for manifest in list(app.registry.list_all()):
        if manifest.status in (SessionStatus.ENDED, SessionStatus.INTERRUPTED):
            result["skipped_ended"] += 1
            continue
        remaining = deadline_s - (time.monotonic() - started)
        if remaining <= 0:
            result["deferred"] += 1
            print(f"[shutdown] deferred {manifest.session_id}: the sweep's deadline passed")
            continue
        wait = min(per_session_timeout, remaining)
        try:
            interrupt_then_end(
                app, manifest.session_id, "daemon_shutdown", wait, lock_timeout_seconds=wait
            )
            result["ended"] += 1
        except SessionBusy:
            result["busy"] += 1
            print(f"[shutdown] busy {manifest.session_id}: a turn held its lock past {wait:.0f}s")
        except Exception as exc:  # noqa: BLE001 — best-effort; log and move on
            if isinstance(exc, FreshSessionRequiresUserMessage):
                # A fresh session has no record to end; the manifest alone gets a terminal status.
                try:
                    app.registry.update_status(manifest.session_id, SessionStatus.ENDED)
                    result["skipped_fresh"] += 1
                except Exception:  # noqa: BLE001 — counted as `failed`; the sweep goes on
                    result["failed"] += 1
                continue
            traceback.print_exception(exc)
            result["failed"] += 1
    return result
