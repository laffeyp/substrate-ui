# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's bash tasks and held runs by session id: their listing, their stop, and their stop
when the session ends."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

from topologies.session.session_management.session_catalog.end_callbacks import EndCallbacks
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_records.run_lineage import parent_links
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.build_and_review_runs.run_table import RunTable
from substrate import substrate_home
from substrate_tools.background_tasks import TaskTable

STOPPED_FROM_THE_APP = "stopped from the app"


class BackgroundWork:
    def __init__(self, refuse_while_stopping: Callable[[], None] | None = None) -> None:
        self.tasks = TaskTable(substrate_home() / "bash")
        self.runs = RunTable(refuse_while_stopping)

    def register_end_cleanups(self, end_callbacks: EndCallbacks) -> None:

        def stop_tasks(session_id: str, because: str) -> None:
            self.tasks.stop_owner(session_id, because)

        def stop_runs(session_id: str, _because: str) -> None:
            self.runs.stop_runs_of(ParentLink(session_id))

        end_callbacks.register(stop_tasks)
        end_callbacks.register(stop_runs)

    def task_rows(self, session_id: str) -> list[dict[str, Any]]:
        return [task.describe() for task in self.tasks.tasks_of(session_id)]

    def stop_task(self, session_id: str, task_id: str) -> dict[str, Any]:
        task = self.tasks.get(session_id, task_id)
        self.tasks.stop(task, STOPPED_FROM_THE_APP)
        return task.describe()

    def stop_all_tasks(self, because: str) -> int:
        return self.tasks.stop_all(because)

    def runs_in_flight(self) -> bool:
        return self.runs.in_flight()

    def stop_every_run(self, limit_seconds: float) -> None:
        self.runs.stop_every_run(limit_seconds)

    def run_rows(self, session_id: str) -> list[dict[str, Any]]:
        return self.runs.listing(ParentLink(session_id))

    def stop_run(self, session_id: str, run_id: str) -> list[dict[str, Any]]:
        self.runs.stop(ParentLink(session_id), run_id)
        return self.runs.listing(ParentLink(session_id))

    @staticmethod
    def child_rows(manifests: Sequence[SessionManifest], session_id: str) -> list[dict[str, Any]]:
        children = sorted(
            parent_links.list_children(manifests, session_id), key=lambda m: m.created_at
        )
        return [
            {
                "session_id": child.session_id,
                "name": child.name,
                "driver": child.driver,
                "created_at": child.created_at,
            }
            for child in children
        ]
