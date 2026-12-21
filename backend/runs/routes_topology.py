# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Topology runs: the answers a run's launch and its status request get."""

from __future__ import annotations

from backend.exchange import Exchange
from backend.applications.one_shot_runs import StartedRun
from topologies.session.exceptions import BuilderFailedError
from topologies.session.exceptions import MissingInputError
from topologies.session.exceptions import NoBuilderError
from topologies.session.exceptions import SessionApplicationError
from topologies.session.exceptions import StoppingError
from topologies.session.exceptions import UnknownApplicationError
from topologies.session.exceptions import UnknownRunError


def topology_run(h: Exchange, application_name: str) -> None:
    runs = h.app.one_shot_runs
    try:
        composite = runs.is_composite(application_name)
    except UnknownApplicationError as exc:
        h.error(404, str(exc))
        return
    except SessionApplicationError as exc:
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
            h.json(runs.start_composite(application_name, inputs).answer())
        else:
            await_completion = body.get("await_completion", True)
            started = runs.start(application_name, inputs, await_completion=await_completion)
            h.json(_started_answer(started))
    except MissingInputError as exc:
        h.error(400, str(exc))
    except NoBuilderError as exc:
        h.error(501, str(exc))
    except BuilderFailedError as exc:
        h.error(400, str(exc))
    except StoppingError as exc:
        h.error(503, str(exc))


def topology_status(h: Exchange, application_name: str, run_id: str) -> None:
    try:
        report = h.app.one_shot_runs.status(run_id)
    except UnknownRunError as exc:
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
