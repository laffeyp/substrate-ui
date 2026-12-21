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
    return lambda path: m.groups() if (m := compiled.fullmatch(path)) else None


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
            head, _, sid = path.rpartition(marker)
            return head[len("/api/cli/") :], sid
        return None

    return match


def _query(h: Handler) -> dict[str, list[str]]:
    return parse_qs(urlparse(h.path).query)


def _applications_list(h: Handler) -> None:
    h.json([spec_to_wire(spec) for spec in h.app.applications.specs().values()])


def _topology_status_query(h: Handler, name: str) -> None:
    run_id = _query(h).get("run_id", [""])[0]
    if not run_id:
        h.error(400, "missing required query param `run_id`")
        return
    topology_status(h, name, run_id)


def _session_events_query(h: Handler, sid: str) -> None:
    raw_since = _query(h).get("since_seq", ["-1"])[0]
    try:
        since_seq = int(raw_since)
    except ValueError:
        h.error(400, f"since_seq must be an integer, got {raw_since!r}")
        return
    session_events(h, sid, since_seq)


def _record_events_by_path_query(h: Handler) -> None:
    q = _query(h)
    raw_path = q.get("path", [""])[0]
    if not raw_path:
        h.error(400, "path query param required")
        return
    raw_since = q.get("since_seq", ["-1"])[0]
    try:
        since_seq = int(raw_since)
    except ValueError:
        h.error(400, f"since_seq must be an integer, got {raw_since!r}")
        return
    record_events_by_path(h, raw_path, since_seq)


_POST_ROUTES: tuple[Route, ...] = (
    (_exact("/api/session"), lambda h: session_create(h)),
    (
        _regex(r"/api/session/([^/]+)/runs/([^/]+)/stop"),
        lambda h, sid, run_id: session_run_stop(h, sid, run_id),
    ),
    (
        _regex(r"/api/session/([^/]+)/tasks/([^/]+)/stop"),
        lambda h, sid, task_id: session_task_stop(h, sid, task_id),
    ),
    (_between("/api/session/", "/turn"), lambda h, sid: session_turn(h, sid)),
    (_between("/api/session/", "/end"), lambda h, sid: session_end(h, sid)),
    (_between("/api/session/", "/interrupt"), lambda h, sid: session_interrupt(h, sid)),
    (_regex(r"/api/session/([^/]+)/file/written"), lambda h, sid: session_file_written(h, sid)),
    (_regex(r"/api/session/([^/]+)/search"), lambda h, sid: session_search_posted(h, sid)),
    (_regex(r"/api/session/([^/]+)/search/replace"), lambda h, sid: session_search_replace(h, sid)),
    (_regex(r"/api/session/([^/]+)/mcp"), lambda h, sid: session_mcp(h, sid)),
    (_between("/api/topology/", "/run"), lambda h, name: topology_run(h, name)),
    (_exact("/api/agent"), lambda h: agent_turn(h, _query(h))),
    (_exact("/api/runs/clear"), lambda h: runs_clear(h)),
    (_exact("/api/workspaces"), lambda h: workspace_add(h)),
    (_between("/api/cli/", "/pty/start"), lambda h, cli: cli_pty_start_endpoint(h, cli)),
    (_cli_pty("stdin"), lambda h, cli, sid: cli_pty_stdin_endpoint(h, cli, sid)),
    (_cli_pty("close"), lambda h, cli, sid: cli_pty_close_endpoint(h, cli, sid)),
    (_between("/api/cli/", "/logout"), lambda h, cli: cli_logout_endpoint(h, cli)),
)

_GET_ROUTES: tuple[Route, ...] = (
    (_exact("/api/session"), lambda h: session_list(h)),
    (_exact("/api/applications"), _applications_list),
    (_between("/api/topology/", "/status"), _topology_status_query),
    (_after("/api/session/by-name/"), lambda h, name: session_by_name(h, unquote(name))),
    (_flat_after("/api/session/"), lambda h, sid: session_get(h, sid)),
    (_regex(r"/api/session/([^/]+)/language"), lambda h, sid: session_language(h, sid)),
    (_regex(r"/api/session/([^/]+)/children"), lambda h, sid: session_children(h, sid)),
    (_regex(r"/api/session/([^/]+)/runs"), lambda h, sid: session_runs(h, sid)),
    (_regex(r"/api/session/([^/]+)/files/watch"), lambda h, sid: session_files_watch(h, sid)),
    (_regex(r"/api/session/([^/]+)/diff"), lambda h, sid: session_diff(h, sid, _query(h))),
    (_regex(r"/api/session/([^/]+)/files/list"), lambda h, sid: session_files_list(h, sid)),
    (
        _regex(r"/api/session/([^/]+)/files/find"),
        lambda h, sid: session_find_names(h, sid, _query(h)),
    ),
    (_regex(r"/api/session/([^/]+)/search"), lambda h, sid: session_search(h, sid, _query(h))),
    (_regex(r"/api/session/([^/]+)/bytes"), lambda h, sid: session_bytes(h, sid, _query(h))),
    (_regex(r"/api/session/([^/]+)/lines"), lambda h, sid: session_lines(h, sid, _query(h))),
    (
        _regex(r"/api/session/([^/]+)/(files|file)"),
        lambda h, sid, kind: session_files(h, sid, kind, _query(h)),
    ),
    (_regex(r"/api/session/([^/]+)/tasks"), lambda h, sid: session_tasks(h, sid)),
    (_between("/api/session/", "/events"), _session_events_query),
    (_exact("/api/records"), lambda h: records_list(h)),
    (_exact("/api/records/by-path/events"), _record_events_by_path_query),
    (_exact("/api/bundles"), lambda h: bundles_list(h)),
    (_exact("/api/models"), lambda h: models_endpoint(h)),
    (_between("/api/cli/", "/status"), lambda h, cli: cli_status_endpoint(h, cli)),
    (_cli_pty("stream"), lambda h, cli, sid: cli_pty_stream_endpoint(h, cli, sid)),
    (_exact("/api/workspaces"), lambda h: workspaces_list(h)),
    (_exact("/api/sessions/by-workspace"), lambda h: sessions_by_workspace(h)),
    (_exact("/api/worktree_diff"), lambda h: worktree_diff_get(h)),
    (_exact("/api/assays"), lambda h: assays_list(h)),
    (_after("/api/assay/"), lambda h, name: assay_get(h, unquote(name))),
    (_exact("/api/diff"), lambda h: records_diff(h, _query(h))),
    (_exact("/api/resolve_child"), lambda h: child_name_get(h)),
    (_after("/api/records/"), lambda h, rest: record_get(h, rest)),
)


class Handler(Exchange):
    def do_POST(self) -> None:  # noqa: N802 — http.server dispatches to do_<METHOD>
        if self._refuse_foreign_host():
            return
        path = unquote(urlparse(self.path).path)
        try:
            for match, answer in _POST_ROUTES:
                args = match(path)
                if args is not None:
                    answer(self, *args)
                    return
            self.error(404, f"no control endpoint {path!r}")
        except Exception as exc:  # noqa: BLE001 — a fault in any endpoint becomes a JSON 500
            self.fault(exc)

    def do_PATCH(self) -> None:  # noqa: N802 — PATCH /api/session/<id>
        if self._refuse_foreign_host():
            return
        path = unquote(urlparse(self.path).path)
        try:
            if path.startswith("/api/session/"):
                session_id = path[len("/api/session/") :]
                if not session_id or "/" in session_id:
                    self.error(404, f"no patch endpoint {path!r}")
                    return
                session_patch_and_report(self, session_id)
                return
            self.error(404, f"no patch endpoint {path!r}")
        except Exception as exc:  # noqa: BLE001 — top-level boundary: keep the daemon thread alive
            self.fault(exc)

    def do_PUT(self) -> None:  # noqa: N802 — PUT /api/session/<id>/file
        if self._refuse_foreign_host():
            return
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        try:
            m = re.fullmatch(r"/api/session/([^/]+)/file", path)
            if m:
                session_file_write(self, m.group(1), parse_qs(parsed.query))
                return
            self.error(404, f"no put endpoint {path!r}")
        except Exception as exc:  # noqa: BLE001 — top-level boundary, as in do_PATCH
            self.fault(exc)

    def do_DELETE(self) -> None:  # noqa: N802 — DELETE /api/session/<id>
        if self._refuse_foreign_host():
            return
        path = unquote(urlparse(self.path).path)
        try:
            if path.startswith("/api/session/"):
                session_id = path[len("/api/session/") :]
                if not session_id or "/" in session_id:
                    self.error(404, f"no delete endpoint {path!r}")
                    return
                session_delete(self, session_id)
                return
            self.error(404, f"no delete endpoint {path!r}")
        except Exception as exc:  # noqa: BLE001 — top-level boundary, as in do_PATCH
            self.fault(exc)

    def do_GET(self) -> None:  # noqa: N802
        if self._refuse_foreign_host():
            return
        path = unquote(urlparse(self.path).path)
        try:
            for match, answer in _GET_ROUTES:
                args = match(path)
                if args is not None:
                    answer(self, *args)
                    return
            self._static(path)
        except Exception as exc:  # noqa: BLE001 - surface any read error as JSON, never a crash
            traceback.print_exc()
            self.fault(exc)
