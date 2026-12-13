# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `chat` verb: the REPL and the slash router."""

from __future__ import annotations

import os
from enum import StrEnum
from pathlib import Path
from typing import Any

import click

from command_line import configuration, daemon_client
from command_line.chat_stream import sse_stream
from command_line.console import EXIT_CONFIG, EXIT_OK, console
from command_line.daemon import ensure_daemon_running
from substrate import topologies as bundled
from substrate.kernel.log.record_reader import read_record
from substrate.record_views.narration import narrate
from substrate.replay import assert_replayable
from substrate.session.registry import SessionStatus


class ListTarget(StrEnum):
    SESSIONS = "sessions"
    TOPOLOGIES = "topologies"
    RECORDS = "records"
    APPLICATIONS = "applications"


class SlashCommand(StrEnum):
    EXIT = "/exit"
    HELP = "/help"
    MODEL = "/model"
    TOOLS = "/tools"
    CONTEXT = "/context"
    INSPECT = "/inspect"
    LIST = "/list"
    REPLAY = "/replay"
    RUN = "/run"


def _readline_with_interrupt(prompt: str = "> ") -> str:
    return input(prompt)


_SLASH_HELP = """slashes (piece D ):
  /exit                       end the session (fires SessionEnded{user_exit})
  /model <name>               PATCH the session's driver; persists across parks
  /tools <a,b,c>              PATCH the session's tool allow-list; persists
  /context <lo-hi> [--kind K] attach a parent-record slice to the next turn
  /inspect <record> [--filter K]  narrate a record locally (narrate)
  /list [records|topologies|sessions|applications]  list resources
  /replay <record>            replay a record locally (assert_replayable)
  /run <app> [args]           run an application topology as a sibling
  /help                       print this list
"""


def slash_route(
    line: str,
    session: dict[str, Any],
    pending_context: dict[str, Any],
) -> bool:

    stripped = line.strip()
    if not stripped.startswith("/"):
        return False

    parts = stripped.split()
    slash = parts[0]
    args = parts[1:]
    sid = str(session["session_id"])

    if slash == SlashCommand.EXIT:
        return False

    if slash == SlashCommand.HELP:
        console.print(_SLASH_HELP)
        return True

    if slash == SlashCommand.MODEL:
        if len(args) != 1:
            console.print("[repl] /model requires exactly one driver name")
            return True
        try:
            daemon_client.patch_session(sid, driver=args[0])
            console.print(f"[repl] driver → {args[0]} (next turn)")
        except daemon_client.DaemonError as exc:
            console.print(f"[repl] /model failed: HTTP {exc.status}: {exc.body}")
        return True

    if slash == SlashCommand.TOOLS:
        if len(args) != 1:
            console.print(
                "[repl] /tools requires a comma-separated list, e.g. `/tools read_file,grep`"
            )
            return True
        tool_list = [t.strip() for t in args[0].split(",") if t.strip()]
        try:
            daemon_client.patch_session(sid, tools=tool_list)
            console.print(f"[repl] tools → {tool_list} (next turn)")
        except daemon_client.DaemonError as exc:
            console.print(f"[repl] /tools failed: HTTP {exc.status}: {exc.body}")
        return True

    if slash == SlashCommand.CONTEXT:
        if not args:
            console.print("[repl] /context <lo-hi> [--kind K]")
            return True
        try:
            lo_hi = args[0]
            if "-" not in lo_hi:
                raise ValueError("range must be <lo>-<hi>")
            lo_s, hi_s = lo_hi.split("-", 1)
            lo, hi = int(lo_s), int(hi_s)
        except ValueError as exc:
            console.print(f"[repl] /context range parse failed: {exc}")
            return True
        kinds: list[str] = []
        if "--kind" in args:
            i = args.index("--kind")
            if i + 1 < len(args):
                kinds = [args[i + 1]]
        pending_context.clear()
        pending_context["parent_seq_range"] = [lo, hi]
        pending_context["kinds"] = kinds
        console.print(
            f"[repl] context pending: seq {lo}..{hi}" + (f" kinds={kinds}" if kinds else "")
        )
        return True

    if slash == SlashCommand.INSPECT:
        if not args:
            console.print("[repl] /inspect <record-path>")
            return True
        try:
            record_path = Path(args[0])
            for line_out in narrate(read_record(record_path)):
                console.print(str(line_out))
        except Exception as exc:  # noqa: BLE001 — surface as a repl message
            console.print(f"[repl] /inspect failed: {type(exc).__name__}: {exc}")
        return True

    if slash == SlashCommand.LIST:
        raw_target = args[0] if args else ListTarget.SESSIONS.value
        try:
            target = ListTarget(raw_target)
        except ValueError:
            console.print(
                f"[repl] /list {raw_target}: unknown target; "
                f"valid targets: {[t.value for t in ListTarget]}"
            )
            return True
        if target is ListTarget.SESSIONS:
            try:
                data = daemon_client.list_sessions()
                for bucket, entries in data.items():
                    for entry in entries:
                        console.print(
                            f"[{bucket}] {entry.get('name') or entry['session_id']} "
                            f"({entry['driver']})"
                        )
            except daemon_client.DaemonError as exc:
                console.print(f"[repl] /list failed: HTTP {exc.status}")
        elif target is ListTarget.TOPOLOGIES:
            try:
                bundled_mod = bundled
                names = getattr(bundled_mod, "names", None)
                if callable(names):
                    for n in names():
                        console.print(n)
                else:
                    console.print("[repl] /list topologies: bundled registry has no names()")
            except Exception as exc:  # noqa: BLE001 — importlib on a caller-supplied bundle path can raise anything the bundle's __init__ does; the router's job is to surface, not classify.
                console.print(f"[repl] /list topologies failed: {type(exc).__name__}: {exc}")
        elif target is ListTarget.RECORDS:
            console.print("[repl] /list records — reads the record dir; not implemented yet")
        elif target is ListTarget.APPLICATIONS:
            console.print(
                "[repl] /list applications — GET /api/applications is a piece-E endpoint; "
                "not yet shipped"
            )
        return True

    if slash == SlashCommand.REPLAY:
        if not args:
            console.print("[repl] /replay <record-path>")
            return True
        try:
            assert_replayable(Path(args[0]), "3a")
            console.print(f"[repl] {args[0]}: byte-identical replay at Level-3(a)")
        except Exception as exc:  # noqa: BLE001 — assert_replayable raises AssertionError, RecordGapError, CRCMismatchError, or any I/O error; the router surfaces the class name to the REPL.
            console.print(f"[repl] /replay failed: {type(exc).__name__}: {exc}")
        return True

    if slash == SlashCommand.RUN:
        console.print(
            "[repl] /run — POST /api/topology/<name>/run is a piece-E endpoint; not yet shipped."
        )
        return True

    console.print(f"[repl] unknown slash: {slash}. Try /help.")
    return True


def _repl(session: dict[str, Any], *, verbose: bool = False) -> None:
    import signal as _signal
    import threading as _threading

    sid = str(session["session_id"])
    label = str(session.get("name") or sid)
    stop_event = _threading.Event()
    stream_thread = _threading.Thread(
        target=sse_stream, args=(sid, stop_event), kwargs={"verbose": verbose}, daemon=True
    )
    stream_thread.start()

    turn_in_flight = _threading.Event()

    def _sigint_handler(_signum: int, _frame: Any) -> None:
        if turn_in_flight.is_set():
            try:
                daemon_client.interrupt(sid, max_wait_ms=3000)
            except daemon_client.DaemonError as exc:
                console.print(f"[repl] interrupt failed: HTTP {exc.status}: {exc.body}")
            except daemon_client.DaemonNotRunning as exc:
                console.print(f"[repl] daemon unreachable: {exc}")
        else:
            console.print("(no turn in flight; type /exit or press Ctrl+D to end)")

    def _sighup_handler(_signum: int, _frame: Any) -> None:
        stop_event.set()
        console.print(f"[repl] SIGHUP; {label} stays parked")
        raise SystemExit(EXIT_OK)

    _signal.signal(_signal.SIGINT, _sigint_handler)
    if hasattr(_signal, "SIGHUP"):
        _signal.signal(_signal.SIGHUP, _sighup_handler)

    os.environ["SUBSTRATE_SESSION"] = label

    pending_context: dict[str, Any] = {}

    try:
        while True:
            try:
                line = _readline_with_interrupt("> ")
            except EOFError:
                try:
                    daemon_client.end_session(sid, source="user_end")
                except daemon_client.DaemonError as exc:
                    console.print(f"[repl] end failed: HTTP {exc.status}: {exc.body}")
                except daemon_client.DaemonNotRunning as exc:
                    console.print(f"[repl] daemon unreachable at end: {exc}")
                break
            except KeyboardInterrupt:
                continue
            if not line.strip():
                continue
            if slash_route(line, session, pending_context):
                continue
            turn_context = pending_context.copy() if pending_context else None
            pending_context.clear()
            turn_in_flight.set()
            try:
                result = daemon_client.turn(sid, line, context=turn_context)
            except daemon_client.DaemonError as exc:
                console.print(f"[repl] turn failed: HTTP {exc.status}: {exc.body}")
                turn_in_flight.clear()
                continue
            except daemon_client.DaemonNotRunning as exc:
                console.print(f"[repl] daemon unreachable: {exc}")
                break
            finally:
                turn_in_flight.clear()
            status = result.get("status")
            if status == SessionStatus.ENDED:
                break
    finally:
        stop_event.set()


@click.command(
    "chat",
    help="Open a session against the daemon and drive it from a REPL. Reads "
    "defaults from `~/.substrate/config.toml [defaults]` for any option not "
    "passed. Piece D shipped the create step wires "
    "the REPL + SSE streaming.",
)
@click.argument("driver", required=False)
@click.option("--name", default=None, help="name for the standing session (optional)")
@click.option("--workspace", default=None, help="workspace path (overrides config default)")
@click.option("--seed", default=None, help="seed_text for the first turn (optional)")
@click.option(
    "--verbose",
    is_flag=True,
    help="stream substrate.* lifecycle events too (default: application events only)",
)
def chat(
    driver: str | None,
    name: str | None,
    workspace: str | None,
    seed: str | None,
    verbose: bool = False,
) -> None:
    defaults = configuration.defaults()
    driver = driver or defaults["driver"]
    workspace_val = workspace or defaults["workspace"]
    if not workspace_val.startswith("~"):
        workspace_val = os.path.abspath(workspace_val)
    ensure_daemon_running()
    try:
        session = daemon_client.create_session(
            driver=driver,
            name=name,
            workspace=workspace_val,
            seed_text=seed,
        )
    except daemon_client.DaemonError as exc:
        console.print(f"[config] create session failed: HTTP {exc.status}: {exc.body}")
        raise SystemExit(EXIT_CONFIG) from exc
    except daemon_client.DaemonNotRunning as exc:
        console.print(f"[config] daemon unreachable after auto-launch: {exc}")
        raise SystemExit(EXIT_CONFIG) from exc
    click.echo(session["session_id"])
    label = session.get("name") or session["session_id"]
    console.print(f"[session] {label} record={session['record']}")
    _repl(session, verbose=verbose)
