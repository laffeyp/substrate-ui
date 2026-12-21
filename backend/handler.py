# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The handler: each HTTP method's dispatch to the route that answers the request."""

from __future__ import annotations

import re
import traceback
from collections.abc import Callable
from urllib.parse import parse_qs, unquote, urlparse

from backend.drivers.routes import (
    cli_logout_endpoint,
    cli_pty_close_endpoint,
    cli_pty_start_endpoint,
    cli_pty_stdin_endpoint,
    cli_pty_stream_endpoint,
    cli_status_endpoint,
    models_endpoint,
)
from backend.exchange import Exchange
from backend.runs.routes_records import (
    assay_get,
    assays_list,
    bundles_list,
    child_name_get,
    record_get,
    records_diff,
    records_list,
    runs_clear,
    worktree_diff_get,
)
from backend.runs.routes_topology import topology_run, topology_status
from backend.sessions.language import session_language
from backend.sessions.routes_agent import agent_turn
from backend.sessions.routes_catalog import (
    session_by_name,
    session_get,
    session_list,
    sessions_by_workspace,
    workspace_add,
    workspaces_list,
)
from backend.sessions.routes_edit import session_delete, session_patch_and_report
from backend.sessions.routes_end import session_end, session_interrupt
from backend.sessions.routes_events import record_events_by_path, session_events
from backend.sessions.routes_open import session_create
from backend.sessions.routes_turn import session_mcp, session_turn
from backend.sessions.routes_work import (
    session_children,
    session_run_stop,
    session_runs,
    session_task_stop,
    session_tasks,
)
from backend.workspace.routes_read import (
    session_bytes,
    session_diff,
    session_files,
    session_files_watch,
    session_lines,
)
from backend.workspace.routes_search import (
    session_files_list,
    session_find_names,
    session_search,
    session_search_posted,
    session_search_replace,
)
from backend.workspace.routes_write import session_file_write, session_file_written
from backend.applications.catalog import spec_to_wire

Match = Callable[[str], tuple[str, ...] | None]
Route = tuple[Match, Callable[..., None]]


def _exact(route: str) -> Match:
    return lambda path: () if path == route else None


def _regex(pattern: str) -> Match:
    compiled = re.compile(pattern)
    return lambda path: found.groups() if (found := compiled.fullmatch(path)) else None


def _between(prefix: str, suffix: str) -> Match:
    def match(path: str) -> tuple[str, ...] | None:
        if path.startswith(prefix) and path.endswith(suffix):
            return (path[len(prefix) : -len(suffix)],)
        return None

    return match


def _after(prefix: str) -> Match:
    return lambda path: (path[len(prefix) :],) if path.startswith(prefix) else None


def _flat_after(prefix: str) -> Match:
    def match(path: str) -> tuple[str, ...] | None:
        if path.startswith(prefix) and "/" not in path[len(prefix) :]:
            return (path[len(prefix) :],)
        return None

    return match


def _cli_pty(kind: str) -> Match:
    marker = f"/pty/{kind}/"

    def match(path: str) -> tuple[str, ...] | None:
        if path.startswith("/api/cli/") and marker in path:
            head, _, login_id = path.rpartition(marker)
            return head[len("/api/cli/") :], login_id
        return None

    return match


def _query(exchange: Exchange) -> dict[str, list[str]]:
    return parse_qs(urlparse(exchange.path).query)


def _since_seq(query: dict[str, list[str]]) -> int:
    raw = query.get("since_seq", ["-1"])[0]
    try:
        return int(raw)
    except ValueError as error:
        raise ValueError(f"since_seq must be an integer, got {raw!r}") from error


def _applications_list(exchange: Exchange) -> None:
    exchange.json([spec_to_wire(spec) for spec in exchange.app.applications.specs().values()])


def _topology_status_query(exchange: Exchange, name: str) -> None:
    run_id = _query(exchange).get("run_id", [""])[0]
    if not run_id:
        exchange.error(400, "missing required query param `run_id`")
        return
    topology_status(exchange, name, run_id)


def _session_events_query(exchange: Exchange, session_id: str) -> None:
    try:
        since_seq = _since_seq(_query(exchange))
    except ValueError as error:
        exchange.error(400, str(error))
        return
    session_events(exchange, session_id, since_seq)


def _record_events_by_path_query(exchange: Exchange) -> None:
    query = _query(exchange)
    record_path = query.get("path", [""])[0]
    if not record_path:
        exchange.error(400, "path query param required")
        return
    try:
        since_seq = _since_seq(query)
    except ValueError as error:
        exchange.error(400, str(error))
        return
    record_events_by_path(exchange, record_path, since_seq)


_POST_ROUTES: tuple[Route, ...] = (
    (_exact("/api/session"), lambda exchange: session_create(exchange)),
    (
        _regex(r"/api/session/([^/]+)/runs/([^/]+)/stop"),
        lambda exchange, session_id, run_id: session_run_stop(exchange, session_id, run_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/tasks/([^/]+)/stop"),
        lambda exchange, session_id, task_id: session_task_stop(exchange, session_id, task_id),
    ),
    (
        _between("/api/session/", "/turn"),
        lambda exchange, session_id: session_turn(exchange, session_id),
    ),
    (
        _between("/api/session/", "/end"),
        lambda exchange, session_id: session_end(exchange, session_id),
    ),
    (
        _between("/api/session/", "/interrupt"),
        lambda exchange, session_id: session_interrupt(exchange, session_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/file/written"),
        lambda exchange, session_id: session_file_written(exchange, session_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/search"),
        lambda exchange, session_id: session_search_posted(exchange, session_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/search/replace"),
        lambda exchange, session_id: session_search_replace(exchange, session_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/mcp"),
        lambda exchange, session_id: session_mcp(exchange, session_id),
    ),
    (_between("/api/topology/", "/run"), lambda exchange, name: topology_run(exchange, name)),
    (_exact("/api/agent"), lambda exchange: agent_turn(exchange, _query(exchange))),
    (_exact("/api/runs/clear"), lambda exchange: runs_clear(exchange)),
    (_exact("/api/workspaces"), lambda exchange: workspace_add(exchange)),
    (
        _between("/api/cli/", "/pty/start"),
        lambda exchange, cli: cli_pty_start_endpoint(exchange, cli),
    ),
    (
        _cli_pty("stdin"),
        lambda exchange, cli, login_id: cli_pty_stdin_endpoint(exchange, cli, login_id),
    ),
    (
        _cli_pty("close"),
        lambda exchange, cli, login_id: cli_pty_close_endpoint(exchange, cli, login_id),
    ),
    (_between("/api/cli/", "/logout"), lambda exchange, cli: cli_logout_endpoint(exchange, cli)),
)

_GET_ROUTES: tuple[Route, ...] = (
    (_exact("/api/session"), lambda exchange: session_list(exchange)),
    (_exact("/api/applications"), _applications_list),
    (_between("/api/topology/", "/status"), _topology_status_query),
    (
        _after("/api/session/by-name/"),
        lambda exchange, name: session_by_name(exchange, unquote(name)),
    ),
    (
        _flat_after("/api/session/"),
        lambda exchange, session_id: session_get(exchange, session_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/language"),
        lambda exchange, session_id: session_language(exchange, session_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/children"),
        lambda exchange, session_id: session_children(exchange, session_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/runs"),
        lambda exchange, session_id: session_runs(exchange, session_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/files/watch"),
        lambda exchange, session_id: session_files_watch(exchange, session_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/diff"),
        lambda exchange, session_id: session_diff(exchange, session_id, _query(exchange)),
    ),
    (
        _regex(r"/api/session/([^/]+)/files/list"),
        lambda exchange, session_id: session_files_list(exchange, session_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/files/find"),
        lambda exchange, session_id: session_find_names(exchange, session_id, _query(exchange)),
    ),
    (
        _regex(r"/api/session/([^/]+)/search"),
        lambda exchange, session_id: session_search(exchange, session_id, _query(exchange)),
    ),
    (
        _regex(r"/api/session/([^/]+)/bytes"),
        lambda exchange, session_id: session_bytes(exchange, session_id, _query(exchange)),
    ),
    (
        _regex(r"/api/session/([^/]+)/lines"),
        lambda exchange, session_id: session_lines(exchange, session_id, _query(exchange)),
    ),
    (
        _regex(r"/api/session/([^/]+)/(files|file)"),
        lambda exchange, session_id, kind: session_files(
            exchange, session_id, kind, _query(exchange)
        ),
    ),
    (
        _regex(r"/api/session/([^/]+)/tasks"),
        lambda exchange, session_id: session_tasks(exchange, session_id),
    ),
    (_between("/api/session/", "/events"), _session_events_query),
    (_exact("/api/records"), lambda exchange: records_list(exchange)),
    (_exact("/api/records/by-path/events"), _record_events_by_path_query),
    (_exact("/api/bundles"), lambda exchange: bundles_list(exchange)),
    (_exact("/api/models"), lambda exchange: models_endpoint(exchange)),
    (_between("/api/cli/", "/status"), lambda exchange, cli: cli_status_endpoint(exchange, cli)),
    (
        _cli_pty("stream"),
        lambda exchange, cli, login_id: cli_pty_stream_endpoint(exchange, cli, login_id),
    ),
    (_exact("/api/workspaces"), lambda exchange: workspaces_list(exchange)),
    (_exact("/api/sessions/by-workspace"), lambda exchange: sessions_by_workspace(exchange)),
    (_exact("/api/worktree_diff"), lambda exchange: worktree_diff_get(exchange)),
    (_exact("/api/assays"), lambda exchange: assays_list(exchange)),
    (_after("/api/assay/"), lambda exchange, name: assay_get(exchange, unquote(name))),
    (_exact("/api/diff"), lambda exchange: records_diff(exchange, _query(exchange))),
    (_exact("/api/resolve_child"), lambda exchange: child_name_get(exchange)),
    (_after("/api/records/"), lambda exchange, rest: record_get(exchange, rest)),
)

_PUT_ROUTES: tuple[Route, ...] = (
    (
        _regex(r"/api/session/([^/]+)/file"),
        lambda exchange, session_id: session_file_write(exchange, session_id, _query(exchange)),
    ),
)

_PATCH_ROUTES: tuple[Route, ...] = (
    (
        _regex(r"/api/session/([^/]+)"),
        lambda exchange, session_id: session_patch_and_report(exchange, session_id),
    ),
)

_DELETE_ROUTES: tuple[Route, ...] = (
    (
        _regex(r"/api/session/([^/]+)"),
        lambda exchange, session_id: session_delete(exchange, session_id),
    ),
)


def _answer_for(routes: tuple[Route, ...], path: str) -> Callable[[Exchange], None] | None:
    for match, answer in routes:
        arguments = match(path)
        if arguments is not None:
            return lambda exchange: answer(exchange, *arguments)
    return None


class Handler(Exchange):
    @property
    def _route(self) -> str:
        return unquote(urlparse(self.path).path)

    def do_POST(self) -> None:  # noqa: N802 — http.server dispatches to do_<METHOD>
        if self._refuse_foreign_host():
            return
        try:
            answer = _answer_for(_POST_ROUTES, self._route)
            if answer is None:
                self.error(404, f"no control endpoint {self._route!r}")
            else:
                answer(self)
        except Exception as error:  # noqa: BLE001 — a fault in any endpoint becomes a JSON 500
            self.fault(error)

    def do_PATCH(self) -> None:  # noqa: N802 — http.server dispatches to do_<METHOD>
        if self._refuse_foreign_host():
            return
        try:
            answer = _answer_for(_PATCH_ROUTES, self._route)
            if answer is None:
                self.error(404, f"no patch endpoint {self._route!r}")
            else:
                answer(self)
        except Exception as error:  # noqa: BLE001 — a fault in any endpoint becomes a JSON 500
            self.fault(error)

    def do_PUT(self) -> None:  # noqa: N802 — http.server dispatches to do_<METHOD>
        if self._refuse_foreign_host():
            return
        try:
            answer = _answer_for(_PUT_ROUTES, self._route)
            if answer is None:
                self.error(404, f"no put endpoint {self._route!r}")
            else:
                answer(self)
        except Exception as error:  # noqa: BLE001 — a fault in any endpoint becomes a JSON 500
            self.fault(error)

    def do_DELETE(self) -> None:  # noqa: N802 — http.server dispatches to do_<METHOD>
        if self._refuse_foreign_host():
            return
        try:
            answer = _answer_for(_DELETE_ROUTES, self._route)
            if answer is None:
                self.error(404, f"no delete endpoint {self._route!r}")
            else:
                answer(self)
        except Exception as error:  # noqa: BLE001 — a fault in any endpoint becomes a JSON 500
            self.fault(error)

    def do_GET(self) -> None:  # noqa: N802 — http.server dispatches to do_<METHOD>
        if self._refuse_foreign_host():
            return
        try:
            answer = _answer_for(_GET_ROUTES, self._route)
            if answer is None:
                self._static(self._route)
            else:
                answer(self)
        except Exception as error:  # noqa: BLE001 — a fault in any endpoint becomes a JSON 500
            traceback.print_exc()
            self.fault(error)
