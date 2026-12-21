# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Topology runs: the answers a run's launch and its status request get."""

from __future__ import annotations

from typing import Any

from backend.applications.one_shot_runs import StartedRun
from backend.exchange import Exchange
from topologies.session.exceptions import (
    BuilderFailedError,
    MissingInputError,
    NoBuilderError,
    SessionApplicationError,
    StoppingError,
    UnknownApplicationError,
    UnknownRunError,
)

_START_REFUSALS: dict[type[Exception], int] = {
    MissingInputError: 400,
    NoBuilderError: 501,
    BuilderFailedError: 400,
    StoppingError: 503,
}


def _started_answer(started: StartedRun) -> dict[str, Any]:
    answer: dict[str, Any] = {
        "run_id": started.run_id,
        "record_root": str(started.record_root),
        "status": started.status,
    }
    if started.final_seq is not None:
        answer["final_seq"] = started.final_seq
    answer["application"] = started.application
    return answer


def _asked_inputs(body: dict[str, Any]) -> dict[str, Any]:
    inputs = body.get("inputs", {})
    if not isinstance(inputs, dict):
        raise ValueError("`inputs` must be an object")
    return inputs


def topology_run(exchange: Exchange, application_name: str) -> None:
    runs = exchange.app.one_shot_runs
    answer: dict[str, Any]
    try:
        composite = runs.is_composite(application_name)
    except UnknownApplicationError as exc:
        exchange.error(404, str(exc))
        return
    except SessionApplicationError as exc:
        exchange.error(400, str(exc))
        return
    try:
        body = exchange.read_json_body()
        inputs = _asked_inputs(body)
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    await_completion = body.get("await_completion", True)
    try:
        if composite:
            answer = runs.start_composite(application_name, inputs).answer()
        else:
            started = runs.start(application_name, inputs, await_completion=await_completion)
            answer = _started_answer(started)
    except tuple(_START_REFUSALS) as exc:
        exchange.error(_START_REFUSALS[type(exc)], str(exc))
        return
    exchange.json(answer)


def topology_status(exchange: Exchange, application_name: str, run_id: str) -> None:
    try:
        report = exchange.app.one_shot_runs.status(run_id)
    except UnknownRunError as exc:
        exchange.error(404, str(exc))
        return
    exchange.json(report.answer(application_name))
