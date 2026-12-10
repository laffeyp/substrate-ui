# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The handler: each HTTP method's dispatch to the route that answers the request."""

from __future__ import annotations

import functools
import re
import traceback
from urllib.parse import parse_qs, unquote, urlparse

from daemon.drivers.routes import (
    cli_logout_endpoint,
    cli_pty_close_endpoint,
    cli_pty_start_endpoint,
    cli_pty_stdin_endpoint,
    cli_pty_stream_endpoint,
    cli_status_endpoint,
    models_endpoint,
)
from daemon.exchange import Exchange
from daemon.runs.applications import application_spec_to_wire
from daemon.runs.routes_records import (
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
from daemon.runs.routes_topology import topology_run, topology_status
from daemon.sessions.language import session_language
from daemon.sessions.routes_agent import agent_turn
from daemon.sessions.routes_catalog import (
    session_by_name,
    session_get,
    session_list,
    sessions_by_workspace,
    workspace_add,
    workspaces_list,
)
from daemon.sessions.routes_edit import session_delete, session_patch
from daemon.sessions.routes_end import session_end, session_interrupt
from daemon.sessions.routes_events import record_events_by_path, session_events
from daemon.sessions.routes_open import session_create
from daemon.sessions.routes_turn import session_mcp, session_turn
from daemon.sessions.routes_work import (
    session_children,
    session_run_stop,
    session_runs,
    session_task_stop,
    session_tasks,
)
from daemon.workspace.routes_read import (
    session_bytes,
    session_diff,
    session_files,
    session_files_watch,
    session_lines,
)
from daemon.workspace.routes_search import (
    session_files_list,
    session_find_names,
    session_search,
    session_search_posted,
    session_search_replace,
)
from daemon.workspace.routes_write import session_file_write, session_file_written


class Handler(Exchange):
    def do_POST(self) -> None:  # noqa: N802 — http.server dispatches to do_<METHOD>
        if self._refuse_foreign_host():
            return
        path = unquote(urlparse(self.path).path)
        try:
            if path == "/api/session":
                session_create(self)
                return
            m_run_stop = re.fullmatch(r"/api/session/([^/]+)/runs/([^/]+)/stop", path)
            if m_run_stop:
                session_run_stop(self, m_run_stop.group(1), m_run_stop.group(2))
                return
            m_stop = re.fullmatch(r"/api/session/([^/]+)/tasks/([^/]+)/stop", path)
            if m_stop:
                session_task_stop(self, m_stop.group(1), m_stop.group(2))
                return
            # /api/session/<id>/turn, /end and /interrupt: the id lies between prefix and suffix.
            for suffix, act in (
                ("/turn", functools.partial(session_turn, self)),
                ("/end", functools.partial(session_end, self)),
                ("/interrupt", functools.partial(session_interrupt, self)),
            ):
                if path.startswith("/api/session/") and path.endswith(suffix):
                    act(path[len("/api/session/") : -len(suffix)])
                    return
            m_written = re.fullmatch(r"/api/session/([^/]+)/file/written", path)
            if m_written:  # the service host's save puts its edit on the record
                session_file_written(self, m_written.group(1))
                return
            m_search = re.fullmatch(r"/api/session/([^/]+)/search", path)
            if m_search:
                session_search_posted(self, m_search.group(1))
                return
            m_replace = re.fullmatch(r"/api/session/([^/]+)/search/replace", path)
            if m_replace:  # a replace's new texts, which the page writes through PUT …/file
                session_search_replace(self, m_replace.group(1))
                return
            m_mcp = re.fullmatch(r"/api/session/([^/]+)/mcp", path)
            if m_mcp:
                session_mcp(self, m_mcp.group(1))
                return
            if path.startswith("/api/topology/") and path.endswith("/run"):
                # One-shot only; session-shape apps go through POST /api/session or
                # POST /api/session/composite.
                topology_name = path[len("/api/topology/") : -len("/run")]
                topology_run(self, topology_name)
                return
            if path == "/api/agent":
                agent_turn(self, parse_qs(urlparse(self.path).query))
                return
            if path == "/api/runs/clear":
                runs_clear(self)
                return
            if path == "/api/workspaces":
                workspace_add(self)
                return
            # CLI auth-in-transcript control endpoints.
            if path.startswith("/api/cli/") and path.endswith("/pty/start"):
                cli_name = path[len("/api/cli/") : -len("/pty/start")]
                cli_pty_start_endpoint(self, cli_name)
                return
            if path.startswith("/api/cli/") and "/pty/stdin/" in path:
                head, _, sid = path.rpartition("/pty/stdin/")
                cli_name = head[len("/api/cli/") :]
                cli_pty_stdin_endpoint(self, cli_name, sid)
                return
            if path.startswith("/api/cli/") and "/pty/close/" in path:
                head, _, sid = path.rpartition("/pty/close/")
                cli_name = head[len("/api/cli/") :]
                cli_pty_close_endpoint(self, cli_name, sid)
                return
            if path.startswith("/api/cli/") and path.endswith("/logout"):
                cli_name = path[len("/api/cli/") : -len("/logout")]
                cli_logout_endpoint(self, cli_name)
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
                session_patch(self, session_id)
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
                # The `<id>` slot is flat: a sub-resource path like `/api/session/<id>/turn` is a
                # 404, not a delete of an id named "<id>/turn".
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
            # The session list and by-name lookup route before the generic /api/records paths, so
            # `/api/session/by-name/<name>` does not fall through to `_static`.
            if path == "/api/session":
                session_list(self)
                return
            if path == "/api/applications":
                # The flat catalog of parsed manifests `{name, description, inputs_schema,
                # output_kind, runs}`, read from `app.applications`, which main() fills at boot.
                self.json(
                    [application_spec_to_wire(spec) for spec in self.app.applications.values()]
                )
                return
            if path.startswith("/api/topology/") and path.endswith("/status"):
                # GET /api/topology/<name>/status?run_id=<id>: reads `app.topology_runs` (filled by
                # an await_completion=false run) and derives status from the record's tail.
                topology_name = path[len("/api/topology/") : -len("/status")]
                run_id = parse_qs(urlparse(self.path).query).get("run_id", [""])[0]
                if not run_id:
                    self.error(400, "missing required query param `run_id`")
                    return
                topology_status(self, topology_name, run_id)
                return
            if path.startswith("/api/session/by-name/"):
                session_by_name(self, unquote(path[len("/api/session/by-name/") :]))
                return
            if path.startswith("/api/session/") and "/" not in path[len("/api/session/") :]:
                session_get(self, path[len("/api/session/") :])
                return
            m_language = re.fullmatch(r"/api/session/([^/]+)/language", path)
            if m_language:
                session_language(self, m_language.group(1))
                return
            m_children = re.fullmatch(r"/api/session/([^/]+)/children", path)
            if m_children:
                session_children(self, m_children.group(1))
                return
            m_runs = re.fullmatch(r"/api/session/([^/]+)/runs", path)
            if m_runs:
                session_runs(self, m_runs.group(1))
                return
            m_watch = re.fullmatch(r"/api/session/([^/]+)/files/watch", path)
            if m_watch:
                session_files_watch(self, m_watch.group(1))
                return
            m_diff = re.fullmatch(r"/api/session/([^/]+)/diff", path)
            if m_diff:  # the workspace's changes against main
                session_diff(self, m_diff.group(1), parse_qs(urlparse(self.path).query))
                return
            m_all = re.fullmatch(r"/api/session/([^/]+)/files/list", path)
            if m_all:  # quick open's file list
                session_files_list(self, m_all.group(1))
                return
            m_find = re.fullmatch(r"/api/session/([^/]+)/files/find", path)
            if m_find:  # the tree's find by name
                session_find_names(self, m_find.group(1), parse_qs(urlparse(self.path).query))
                return
            m_search = re.fullmatch(r"/api/session/([^/]+)/search", path)
            if m_search:  # the workspace search
                session_search(self, m_search.group(1), parse_qs(urlparse(self.path).query))
                return
            m_bytes = re.fullmatch(r"/api/session/([^/]+)/bytes", path)
            if m_bytes:  # a file's bytes, in pieces, for the bytes view
                session_bytes(self, m_bytes.group(1), parse_qs(urlparse(self.path).query))
                return
            m_lines = re.fullmatch(r"/api/session/([^/]+)/lines", path)
            if m_lines:  # a text file's lines, by range, at any size
                session_lines(self, m_lines.group(1), parse_qs(urlparse(self.path).query))
                return
            m_files = re.fullmatch(r"/api/session/([^/]+)/(files|file)", path)
            if m_files:
                session_files(
                    self, m_files.group(1), m_files.group(2), parse_qs(urlparse(self.path).query)
                )
                return
            m_tasks = re.fullmatch(r"/api/session/([^/]+)/tasks", path)
            if m_tasks:
                session_tasks(self, m_tasks.group(1))
                return
            if path.startswith("/api/session/") and path.endswith("/events"):
                session_id = path[len("/api/session/") : -len("/events")]
                # A malformed query parameter is a 400, not a 500.
                raw_since = parse_qs(urlparse(self.path).query).get("since_seq", ["-1"])[0]
                try:
                    since_seq = int(raw_since)
                except ValueError:
                    self.error(400, f"since_seq must be an integer, got {raw_since!r}")
                    return
                session_events(self, session_id, since_seq)
                return
            if path == "/api/records":
                records_list(self)
                return
            if path == "/api/records/by-path/events":
                # SSE stream of an arbitrary record path, so the shell can descend into a delegate
                # child record (its root is a ToolResult(tool='delegate').payload.child_root).
                # `record_events_by_path` resolves the path and refuses any outside `runs_dir()`
                # and `<substrate home>/sessions`.
                q = parse_qs(urlparse(self.path).query)
                raw_path = q.get("path", [""])[0]
                if not raw_path:
                    self.error(400, "path query param required")
                    return
                raw_since = q.get("since_seq", ["-1"])[0]
                try:
                    since_seq = int(raw_since)
                except ValueError:
                    self.error(400, f"since_seq must be an integer, got {raw_since!r}")
                    return
                record_events_by_path(self, raw_path, since_seq)
                return
            if path == "/api/bundles":
                bundles_list(self)
                return
            if path == "/api/models":
                models_endpoint(self)
                return
            # CLI auth read endpoints.
            if path.startswith("/api/cli/") and path.endswith("/status"):
                cli_name = path[len("/api/cli/") : -len("/status")]
                cli_status_endpoint(self, cli_name)
                return
            if path.startswith("/api/cli/") and "/pty/stream/" in path:
                head, _, sid = path.rpartition("/pty/stream/")
                cli_name = head[len("/api/cli/") :]
                cli_pty_stream_endpoint(self, cli_name, sid)
                return
            if path == "/api/workspaces":
                workspaces_list(self)
                return
            if path == "/api/sessions/by-workspace":
                sessions_by_workspace(self)
                return
            if path == "/api/worktree_diff":
                worktree_diff_get(self)
                return
            if path == "/api/assays":
                assays_list(self)
                return
            if path.startswith("/api/assay/"):
                assay_get(self, unquote(path[len("/api/assay/") :]))
                return
            if path == "/api/diff":
                records_diff(self, parse_qs(urlparse(self.path).query))
                return
            if path == "/api/resolve_child":
                child_name_get(self)
                return
            if path.startswith("/api/records/"):
                record_get(self, path[len("/api/records/") :])
                return
            self._static(path)
        except Exception as exc:  # noqa: BLE001 - surface any read error as JSON, never a crash
            # Answer the typed name and message, not the traceback (absolute paths, internals);
            # print the traceback server-side.
            traceback.print_exc()
            self.fault(exc)
