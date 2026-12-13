# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Topology runs: the answers a run's launch and its status request get."""

from __future__ import annotations

from daemon.exchange import Exchange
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
    except UnknownApplication:
        h.error(404, f"unknown application {application_name!r}")
        return
    except SessionApplication:
        h.error(
            400,
            f"application {application_name!r} has runs='session'; open it via "
            "POST /api/session (session-shape apps do not dispatch through /run)",
        )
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
            h.json(_composite_answer(runs.start_composite(application_name, inputs)))
        else:
            await_completion = body.get("await_completion", True)
            h.json(_started_answer(runs.start(application_name, inputs, await_completion)))
    except MissingInput as exc:
        h.error(400, str(exc))
    except NoBuilder:
        h.error(501, _no_builder_text(application_name, composite))
    except BuilderFailed as exc:
        h.error(400, str(exc))


def topology_status(h: Exchange, application_name: str, run_id: str) -> None:
    try:
        report = h.app.one_shot_runs.status(run_id)
    except UnknownRun:
        h.error(
            404,
            f"unknown run_id {run_id!r} (started via await_completion=false?)",
        )
        return
    h.json(
        {
            "run_id": run_id,
            "status": report.status,
            "record_root": str(report.record_root),
            "elapsed_seconds": report.elapsed_seconds,
            "application": application_name,
            **({"output": report.output} if report.output is not None else {}),
        }
    )


def _no_builder_text(application_name: str, composite: bool) -> str:
    if composite:
        return (
            f"composite application {application_name!r} has no builder in COMPOSITE_APP_BUILDERS"
        )
    return (
        f"application {application_name!r} has no dispatch builder in "
        "APP_BUILDERS; the manifest parses but no runner is wired"
    )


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


def _composite_answer(started: StartedComposite) -> dict[str, object]:
    return {
        "application": started.application,
        "builder_session_id": started.builder_session_id,
        "reviewer_session_id": started.reviewer_session_id,
        "builder_record": started.builder_record,
        "reviewer_record": started.reviewer_record,
    }
