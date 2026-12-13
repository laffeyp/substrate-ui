# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Topology runs: the answers a run's launch and its status request get."""

from __future__ import annotations

from signals_gen import SessionCreatedContinuedFrom
from daemon.exchange import Exchange
from daemon.trace import report_session_created
from orchestration.applications.one_shot_runs import StartedComposite, StartedRun
from orchestration.vocabulary.refusals import (
    BuilderFailed,
    MissingInput,
    NoBuilder,
    SessionApplication,
    UnknownApplication,
    UnknownRun,
)


def topology_run(h: Exchange, application_name: str) -> None:
    runs = h.app.one_shot_runs
    try:
        composite = runs.is_composite(application_name)
    except UnknownApplication as exc:
        h.error(404, str(exc))
        return
    except SessionApplication as exc:
        h.error(400, str(exc))
        return
    try:
        body = h.read_json_body()
    except ValueError as exc:
        h.error(400, str(exc))
        return
    inputs = body.get("inputs", {})
    if not isinstance(inputs, dict):
        h.error(400, "`inputs` must be an object")
        return
    try:
        if composite:
            started = runs.start_composite(application_name, inputs)
            _report_composite_sessions(h, started)
            h.json(started.answer())
        else:
            await_completion = body.get("await_completion", True)
            h.json(_started_answer(runs.start(application_name, inputs, await_completion)))
    except MissingInput as exc:
        h.error(400, str(exc))
    except NoBuilder as exc:
        h.error(501, str(exc))
    except BuilderFailed as exc:
        h.error(400, str(exc))


def _report_composite_sessions(exchange: Exchange, started: StartedComposite) -> None:
    if exchange.app.sessions is None:
        return
    for session_id in (started.builder_session_id, started.reviewer_session_id):
        manifest = exchange.app.sessions.catalog.get(session_id)
        if manifest is not None:
            report_session_created(
                session_id,
                str(manifest.driver),
                str(manifest.workspace_shape),
                SessionCreatedContinuedFrom.NONE,
            )


def topology_status(h: Exchange, application_name: str, run_id: str) -> None:
    try:
        report = h.app.one_shot_runs.status(run_id)
    except UnknownRun as exc:
        h.error(404, str(exc))
        return
    h.json(report.answer(application_name))


def _started_answer(started: StartedRun) -> dict[str, object]:
    answer: dict[str, object] = {
        "run_id": started.run_id,
        "record_root": str(started.record_root),
        "status": started.status,
    }
    if started.final_seq is not None:
        answer["final_seq"] = started.final_seq
    answer["application"] = started.application
    return answer
