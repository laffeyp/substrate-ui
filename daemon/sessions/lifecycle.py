# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The daemon's config and its quit: the sweep that ends every session, its clocks, and the refusal
of a turn once it starts."""

from __future__ import annotations

import time
import traceback
from pathlib import Path
from typing import TYPE_CHECKING, Any

from substrate_boundary import api
from orchestration.registry.manifest import SessionStatus
from orchestration.turns.dispatcher import FreshSessionRequiresUserMessage

if TYPE_CHECKING:
    from daemon.app_state import App


def load_daemon_config(config_path: Path | None = None) -> dict[str, Any]:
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
    from substrate_boundary import SessionEndRequested

    if app.sessions is None:
        raise RuntimeError("no session registry: the daemon has not started")
    manifest = app.sessions.catalog.get(session_id)
    if manifest is not None and manifest.status == SessionStatus.RUNNING:
        try:
            app.sessions.interrupter.interrupt(session_id, tier="hard")
        except Exception as exc:  # noqa: BLE001 — best-effort; the end below still runs
            traceback.print_exception(exc)
    return app.sessions.dispatcher.turn_sync(
        session_id,
        resume_event=SessionEndRequested(session_id=session_id, source=source),
        timeout_seconds=timeout_seconds,
        lock_timeout_seconds=lock_timeout_seconds,
    )


SHUTDOWN_SWEEP_DEADLINE_S = 30.0


SHUTDOWN_HARD_DEADLINE_S = 40.0


class DaemonStopping(Exception):
    pass


def refuse_turn_while_stopping(app: App) -> None:
    if app.shutdown_started.is_set():
        raise DaemonStopping("the daemon is shutting down")


def shutdown_all_sessions(
    app: App,
    *,
    per_session_timeout: float = 10.0,
    deadline_s: float = SHUTDOWN_SWEEP_DEADLINE_S,
) -> dict[str, int]:
    from orchestration.turns.dispatcher import SessionBusy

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
    app.language_views.stop()
    if app.sessions is None:
        return result
    try:
        result["background_stopped"] = app.background_work.stop_all_tasks("the app quit")
    except Exception as exc:  # noqa: BLE001 — shutdown must not raise
        traceback.print_exception(exc)
    for manifest in list(app.sessions.catalog.list_all()):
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
                try:
                    app.sessions.catalog.update(manifest.session_id, status=SessionStatus.ENDED)
                    result["skipped_fresh"] += 1
                except Exception:  # noqa: BLE001 — counted as `failed`; the sweep goes on
                    result["failed"] += 1
                continue
            traceback.print_exception(exc)
            result["failed"] += 1
    return result
