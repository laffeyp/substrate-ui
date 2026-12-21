# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `session` verb and its subverbs."""

from __future__ import annotations

from typing import Any

import click

from command_line import daemon_client
from command_line.console import EXIT_CONFIG, EXIT_FAILED, console
from command_line.exceptions import DaemonError, DaemonNotRunningError

_RECENT_ACTIVE_SECONDS = 24 * 60 * 60


def _resolve_session(name_or_id: str) -> dict[str, Any]:
    try:
        if name_or_id.startswith("s_"):
            return {"session_id": name_or_id}
        record = daemon_client.by_name(name_or_id)
        if record is None:
            console.print(f"[config] no session named {name_or_id!r}")
            raise SystemExit(EXIT_CONFIG)
        return record
    except DaemonNotRunningError as exc:
        console.print(f"[config] daemon unreachable: {exc}")
        raise SystemExit(EXIT_CONFIG) from exc


@click.group("session", help="Session-scoped subverbs: `ls`, `end`, `rm`, `set-name`.")
def session_group() -> None:
    pass


@session_group.command("ls", help="List every session bucketed by status. One row per session.")
def session_ls() -> None:
    try:
        buckets = daemon_client.list_sessions()
    except DaemonNotRunningError as exc:
        console.print(f"[config] daemon unreachable: {exc}")
        raise SystemExit(EXIT_CONFIG) from exc
    header = f"{'name':<24} {'session_id':<28} {'driver':<20} {'status':<12} {'shape':<10}"
    click.echo(header)
    click.echo("-" * len(header))
    import time as _time

    now = _time.time()
    for bucket_name in ("live", "parked", "interrupted", "ended"):
        for entry in buckets.get(bucket_name, []):
            elapsed = int(now - float(entry.get("created_at", now)))
            row = (
                f"{(entry.get('name') or '-')!s:<24} "
                f"{entry['session_id']:<28} "
                f"{entry.get('driver', '-'):<20} "
                f"{bucket_name:<12} "
                f"{entry.get('workspace_shape', '-'):<10} "
                f"{elapsed}s ago"
            )
            click.echo(row)


@session_group.command(
    "end", help="End a session — inject SessionEndRequested{user_end} via POST /end."
)
@click.argument("name_or_id")
def session_end(name_or_id: str) -> None:
    resolved = _resolve_session(name_or_id)
    sid = resolved["session_id"]
    try:
        daemon_client.end_session(sid, source="user_end")
        console.print(f"[session] {name_or_id} ended")
    except DaemonError as exc:
        console.print(f"[session] end failed: HTTP {exc.status}: {exc.body}")
        raise SystemExit(EXIT_FAILED) from exc


@session_group.command(
    "rm",
    help="Delete a session (`DELETE /api/session/<id>`).\n\n"
    "Refuses if the session's `created_at` is within the last 24 hours "
    "without `--force`. Rule 12 preserves the record dir on disk; only "
    "the manifest + by-name entry are dropped.",
)
@click.argument("name_or_id")
@click.option("--force", is_flag=True, help="Delete even if session was active in the last 24h.")
def session_rm(name_or_id: str, force: bool) -> None:
    import time as _time

    resolved = _resolve_session(name_or_id)
    sid = resolved["session_id"]
    if not force:
        try:
            buckets = daemon_client.list_sessions()
        except DaemonNotRunningError as exc:
            console.print(f"[config] daemon unreachable: {exc}")
            raise SystemExit(EXIT_CONFIG) from exc
        created_at: float | None = None
        for entries in buckets.values():
            for entry in entries:
                if entry["session_id"] == sid:
                    created_at = float(entry.get("created_at", 0.0))
                    break
            if created_at is not None:
                break
        if created_at is not None and _time.time() - created_at < _RECENT_ACTIVE_SECONDS:
            hours = int((_time.time() - created_at) / 3600)
            console.print(
                f"[session] {name_or_id} was active {hours}h ago (< 24h). "
                f"Pass --force to delete anyway."
            )
            raise SystemExit(EXIT_CONFIG)
    try:
        daemon_client.delete_session(sid)
        console.print(f"[session] {name_or_id} removed (record dir preserved on disk)")
    except DaemonError as exc:
        console.print(f"[session] rm failed: HTTP {exc.status}: {exc.body}")
        raise SystemExit(EXIT_FAILED) from exc


@session_group.command(
    "set-name",
    help="Rename a session in the by-name.json index (PATCH /api/session/<id>).",
)
@click.argument("session_id")
@click.argument("new_name")
def session_set_name(session_id: str, new_name: str) -> None:
    try:
        daemon_client.patch_session(session_id, name=new_name)
        console.print(f"[session] {session_id} renamed to {new_name}")
    except DaemonError as exc:
        console.print(f"[session] rename failed: HTTP {exc.status}: {exc.body}")
        raise SystemExit(EXIT_FAILED) from exc
