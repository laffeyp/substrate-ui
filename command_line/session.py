# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `session` verb and its subverbs."""

from __future__ import annotations

import time
from typing import Any

import click

from command_line import daemon_client
from command_line.console import EXIT_CONFIG, EXIT_FAILED, console
from command_line.exceptions import DaemonError, DaemonNotRunningError

_RECENT_ACTIVE_SECONDS = 24 * 60 * 60
_BUCKETS = ("live", "parked", "interrupted", "ended")


def _id_of(name_or_id: str) -> str:
    if name_or_id.startswith("s_"):
        return name_or_id
    try:
        session = daemon_client.by_name(name_or_id)
    except DaemonNotRunningError as exc:
        console.print(f"[config] daemon unreachable: {exc}")
        raise SystemExit(EXIT_CONFIG) from exc
    if session is None:
        console.print(f"[config] no session named {name_or_id!r}")
        raise SystemExit(EXIT_CONFIG)
    return str(session["session_id"])


def _sessions_by_bucket() -> dict[str, list[dict[str, Any]]]:
    try:
        return daemon_client.list_sessions()
    except DaemonNotRunningError as exc:
        console.print(f"[config] daemon unreachable: {exc}")
        raise SystemExit(EXIT_CONFIG) from exc


def _row(session: dict[str, Any], bucket: str, now: float) -> str:
    elapsed = int(now - float(session.get("created_at", now)))
    return (
        f"{(session.get('name') or '-')!s:<24} "
        f"{session['session_id']:<28} "
        f"{session.get('driver', '-'):<20} "
        f"{bucket:<12} "
        f"{session.get('workspace_shape', '-'):<10} "
        f"{elapsed}s ago"
    )


def _created_at(session_id: str) -> float | None:
    for sessions in _sessions_by_bucket().values():
        for session in sessions:
            if session["session_id"] == session_id:
                return float(session.get("created_at", 0.0))
    return None


def _refuse_recent(name_or_id: str, session_id: str) -> None:
    created_at = _created_at(session_id)
    if created_at is None:
        return
    elapsed = time.time() - created_at
    if elapsed < _RECENT_ACTIVE_SECONDS:
        console.print(
            f"[session] {name_or_id} was active {int(elapsed / 3600)}h ago (< 24h). "
            f"Pass --force to delete anyway."
        )
        raise SystemExit(EXIT_CONFIG)


@click.group("session", help="Session-scoped subverbs: `ls`, `end`, `rm`, `set-name`.")
def session_group() -> None:
    pass


@session_group.command("ls", help="List every session bucketed by status. One row per session.")
def session_ls() -> None:
    buckets = _sessions_by_bucket()
    header = f"{'name':<24} {'session_id':<28} {'driver':<20} {'status':<12} {'shape':<10}"
    click.echo(header)
    click.echo("-" * len(header))
    now = time.time()
    for bucket in _BUCKETS:
        for session in buckets.get(bucket, []):
            click.echo(_row(session, bucket, now))


@session_group.command(
    "end", help="End a session — inject SessionEndRequested{user_end} via POST /end."
)
@click.argument("name_or_id")
def session_end(name_or_id: str) -> None:
    session_id = _id_of(name_or_id)
    try:
        daemon_client.end_session(session_id, source="user_end")
    except DaemonError as exc:
        console.print(f"[session] end failed: HTTP {exc.status}: {exc.body}")
        raise SystemExit(EXIT_FAILED) from exc
    console.print(f"[session] {name_or_id} ended")


@session_group.command(
    "rm",
    help="Delete a session (`DELETE /api/session/<id>`).\n\n"
    "Refuses if the session's `created_at` is within the last 24 hours "
    "without `--force`. Rule 12 preserves the record dir on disk; only "
    "the manifest + by-name entry are dropped.",
)
@click.argument("name_or_id")
@click.option("--force", is_flag=True, help="Delete even if session was active in the last 24h.")
def session_rm(name_or_id: str, *, force: bool) -> None:
    session_id = _id_of(name_or_id)
    if not force:
        _refuse_recent(name_or_id, session_id)
    try:
        daemon_client.delete_session(session_id)
    except DaemonError as exc:
        console.print(f"[session] rm failed: HTTP {exc.status}: {exc.body}")
        raise SystemExit(EXIT_FAILED) from exc
    console.print(f"[session] {name_or_id} removed (record dir preserved on disk)")


@session_group.command(
    "set-name",
    help="Rename a session in the by-name.json index (PATCH /api/session/<id>).",
)
@click.argument("session_id")
@click.argument("new_name")
def session_set_name(session_id: str, new_name: str) -> None:
    try:
        daemon_client.patch_session(session_id, name=new_name)
    except DaemonError as exc:
        console.print(f"[session] rename failed: HTTP {exc.status}: {exc.body}")
        raise SystemExit(EXIT_FAILED) from exc
    console.print(f"[session] {session_id} renamed to {new_name}")
