# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `chat` verb: the REPL and the slash router."""

from __future__ import annotations

import os
from collections.abc import Callable
from enum import StrEnum
from pathlib import Path
from typing import Any

import click

from command_line import configuration, daemon_client
from command_line.chat_stream import sse_stream
from command_line.console import EXIT_CONFIG, EXIT_OK, console
from command_line.daemon import ensure_daemon_running
from command_line.exceptions import DaemonError, DaemonNotRunningError
from substrate import narrate, read_record
from substrate.record.replay import assert_replayable
from launch.catalog import load_manifests
from topologies.session.session_management.session_catalog.manifest import SessionStatus


STREAM_DRAIN_SECONDS = 5.0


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


def _print_help(_arguments: list[str]) -> None:
    console.print(_SLASH_HELP)


def _inspect_record(arguments: list[str]) -> None:
    if not arguments:
        console.print("[repl] /inspect <record-path>")
        return
    try:
        for line in narrate(read_record(Path(arguments[0]))):
            console.print(str(line))
    except Exception as exc:  # noqa: BLE001 — surface as a repl message
        console.print(f"[repl] /inspect failed: {type(exc).__name__}: {exc}")


def _replay_record(arguments: list[str]) -> None:
    if not arguments:
        console.print("[repl] /replay <record-path>")
        return
    try:
        assert_replayable(Path(arguments[0]), "3a")
        console.print(f"[repl] {arguments[0]}: byte-identical replay at Level-3(a)")
    except Exception as exc:  # noqa: BLE001 — any fault of the record or the replay is a repl message
        console.print(f"[repl] /replay failed: {type(exc).__name__}: {exc}")


def _refuse_run(_arguments: list[str]) -> None:
    console.print(
        "[repl] /run — POST /api/topology/<name>/run is a piece-E endpoint; not yet shipped."
    )


def _list_sessions() -> None:
    try:
        buckets = daemon_client.list_sessions()
    except DaemonError as exc:
        console.print(f"[repl] /list failed: HTTP {exc.status}")
        return
    for bucket, entries in buckets.items():
        for entry in entries:
            name = entry.get("name") or entry["session_id"]
            console.print(f"[{bucket}] {name} ({entry['driver']})")


def _list_topologies() -> None:
    for name in sorted(load_manifests()):
        console.print(name)


def _list_records() -> None:
    console.print("[repl] /list records — reads the record dir; not implemented yet")


def _list_applications() -> None:
    console.print(
        "[repl] /list applications — GET /api/applications is a piece-E endpoint; not yet shipped"
    )


_LISTINGS: dict[str, Callable[[], None]] = {
    ListTarget.SESSIONS: _list_sessions,
    ListTarget.TOPOLOGIES: _list_topologies,
    ListTarget.RECORDS: _list_records,
    ListTarget.APPLICATIONS: _list_applications,
}


def _list_resources(arguments: list[str]) -> None:
    target = arguments[0] if arguments else ListTarget.SESSIONS.value
    if target not in _LISTINGS:
        console.print(
            f"[repl] /list {target}: unknown target; "
            f"valid targets: {[valid.value for valid in ListTarget]}"
        )
        return
    _LISTINGS[target]()


def _parse_range(text: str) -> tuple[int, int]:
    first, dash, last = text.partition("-")
    if not dash:
        raise ValueError("range must be <lo>-<hi>")
    return int(first), int(last)


def _kinds_after_flag(arguments: list[str]) -> list[str]:
    if "--kind" not in arguments:
        return []
    position = arguments.index("--kind")
    return arguments[position + 1 : position + 2]


class SlashRouter:
    def __init__(self, session_id: str) -> None:
        self._session_id = session_id
        self._context: dict[str, Any] | None = None
        self._commands: dict[str, Callable[[list[str]], None]] = {
            SlashCommand.HELP: _print_help,
            SlashCommand.MODEL: self._set_model,
            SlashCommand.TOOLS: self._set_tools,
            SlashCommand.CONTEXT: self._set_context,
            SlashCommand.INSPECT: _inspect_record,
            SlashCommand.LIST: _list_resources,
            SlashCommand.REPLAY: _replay_record,
            SlashCommand.RUN: _refuse_run,
        }

    def route(self, line: str) -> bool:
        words = line.split()
        if not words or not words[0].startswith("/") or words[0] == SlashCommand.EXIT:
            return False
        command, *arguments = words
        if command in self._commands:
            self._commands[command](arguments)
        else:
            console.print(f"[repl] unknown slash: {command}. Try /help.")
        return True

    def take_context(self) -> dict[str, Any] | None:
        context, self._context = self._context, None
        return context

    def _set_model(self, arguments: list[str]) -> None:
        if len(arguments) != 1:
            console.print("[repl] /model requires exactly one driver name")
            return
        try:
            daemon_client.patch_session(self._session_id, driver=arguments[0])
            console.print(f"[repl] driver → {arguments[0]} (next turn)")
        except DaemonError as exc:
            console.print(f"[repl] /model failed: HTTP {exc.status}: {exc.body}")

    def _set_tools(self, arguments: list[str]) -> None:
        if len(arguments) != 1:
            console.print(
                "[repl] /tools requires a comma-separated list, e.g. `/tools read_file,grep`"
            )
            return
        tools = [name.strip() for name in arguments[0].split(",") if name.strip()]
        try:
            daemon_client.patch_session(self._session_id, tools=tools)
            console.print(f"[repl] tools → {tools} (next turn)")
        except DaemonError as exc:
            console.print(f"[repl] /tools failed: HTTP {exc.status}: {exc.body}")

    def _set_context(self, arguments: list[str]) -> None:
        if not arguments:
            console.print("[repl] /context <lo-hi> [--kind K]")
            return
        try:
            first, last = _parse_range(arguments[0])
        except ValueError as exc:
            console.print(f"[repl] /context range parse failed: {exc}")
            return
        kinds = _kinds_after_flag(arguments)
        self._context = {"parent_seq_range": [first, last], "kinds": kinds}
        console.print(
            f"[repl] context pending: seq {first}..{last}" + (f" kinds={kinds}" if kinds else "")
        )


def _end_session_at_end_of_input(session_id: str) -> bool:
    try:
        daemon_client.end_session(session_id, source="user_end")
    except DaemonError as exc:
        console.print(f"[repl] end failed: HTTP {exc.status}: {exc.body}")
        return False
    except DaemonNotRunningError as exc:
        console.print(f"[repl] daemon unreachable at end: {exc}")
        return False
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
            except DaemonError as exc:
                console.print(f"[repl] interrupt failed: HTTP {exc.status}: {exc.body}")
            except DaemonNotRunningError as exc:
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

    router = SlashRouter(sid)
    session_ended = False

    try:
        while True:
            try:
                line = _readline_with_interrupt("> ")
            except EOFError:
                session_ended = _end_session_at_end_of_input(sid)
                break
            except KeyboardInterrupt:
                continue
            if not line.strip():
                continue
            if router.route(line):
                continue
            turn_in_flight.set()
            try:
                result = daemon_client.turn(sid, line, context=router.take_context())
            except DaemonError as exc:
                console.print(f"[repl] turn failed: HTTP {exc.status}: {exc.said}")
                turn_in_flight.clear()
                continue
            except DaemonNotRunningError as exc:
                console.print(f"[repl] daemon unreachable: {exc}")
                break
            finally:
                turn_in_flight.clear()
            status = result.get("status")
            if status == SessionStatus.ENDED:
                session_ended = True
                break
    finally:
        if session_ended:
            stream_thread.join(timeout=STREAM_DRAIN_SECONDS)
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
    driver = driver or defaults.driver
    workspace_val = workspace or defaults.workspace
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
    except DaemonError as exc:
        console.print(f"[config] create session failed: HTTP {exc.status}: {exc.body}")
        raise SystemExit(EXIT_CONFIG) from exc
    except DaemonNotRunningError as exc:
        console.print(f"[config] daemon unreachable after auto-launch: {exc}")
        raise SystemExit(EXIT_CONFIG) from exc
    click.echo(session["session_id"])
    label = session.get("name") or session["session_id"]
    console.print(f"[session] {label} record={session['record']}")
    _repl(session, verbose=verbose)
