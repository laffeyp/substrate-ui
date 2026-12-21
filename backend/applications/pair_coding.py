# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The pair-coding application: a builder session and the reviewer that ends with it.

Ending or removing the builder ends the reviewer; ending the reviewer leaves the builder.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING, Any

from topologies.session.session_records.run_lineage.run_record import ParentLink

if TYPE_CHECKING:
    from topologies.session.session_management.session_catalog.catalog import SessionCatalog
    from topologies.session.session_management.session_catalog.manifest import SessionManifest


_REVIEWER_TOOLS: tuple[str, ...] = ("read_file", "grep", "list_dir", "web_fetch")

_BUILDER_SEED_TEMPLATE = """\
You are the builder half of a pair-coding session. Your workspace is
{workspace}. A standing reviewer sub-agent is named {reviewer_name}.
After every logical unit of work — a new function, a fix, a refactor —
call the delegate tool:

    delegate(task="review the change I just made in <file>",
             child_session_name="{reviewer_name}")

Read the reviewer's answer before your next edit. Do not batch reviews.
"""

_REVIEWER_SEED_TEMPLATE = """\
You are the reviewer half of a pair-coding session for the builder
named {builder_name}. The builder will delegate review requests to you
between changes. You have read-only tools: read_file, grep, list_dir,
web_fetch. You do NOT have write_file, edit_file, or bash — this is
deliberate.

Answer plainly. Cite the file and line. When the change looks correct,
say so and stop.
"""


def pair_coding_application(
    *,
    catalog: SessionCatalog,
    builder_driver_model: str,
    reviewer_driver_model: str,
    workspace: str,
) -> tuple[SessionManifest, SessionManifest]:
    workspace_path = Path(workspace).expanduser().resolve()
    workspace_path.mkdir(parents=True, exist_ok=True)

    builder_id = f"s_pair_{uuid.uuid4().hex[:20]}"
    builder_name = f"pair-{uuid.uuid4().hex[:8]}"
    reviewer_name = f"{builder_name}-reviewer"

    reviewer_id = f"s_pair_rev_{uuid.uuid4().hex[:16]}"

    builder_seed = _BUILDER_SEED_TEMPLATE.format(
        workspace=workspace_path, reviewer_name=reviewer_name
    )
    reviewer_seed = _REVIEWER_SEED_TEMPLATE.format(builder_name=builder_name)

    builder_manifest = catalog.create(
        session_id=builder_id,
        name=builder_name,
        driver=builder_driver_model,
        workspace=str(workspace_path),
        workspace_shape="flat",
        bundle=None,
        seed=builder_seed,
    )
    reviewer_manifest = catalog.create(
        session_id=reviewer_id,
        name=reviewer_name,
        driver=reviewer_driver_model,
        workspace=str(workspace_path),
        workspace_shape="flat",
        bundle=None,
        seed=reviewer_seed,
        role="reviewer",
        tools=_REVIEWER_TOOLS,
        parent=ParentLink(builder_id),
    )
    return builder_manifest, reviewer_manifest


def build_pair_coding_sessions(
    catalog: SessionCatalog, inputs: dict[str, Any]
) -> tuple[SessionManifest, SessionManifest]:
    return pair_coding_application(
        catalog=catalog,
        builder_driver_model=str(inputs["builder_driver_model"]),
        reviewer_driver_model=str(inputs["reviewer_driver_model"]),
        workspace=str(inputs["workspace"]),
    )


COMPOSITE_APP_BUILDERS: dict[
    str, Callable[[SessionCatalog, dict[str, Any]], tuple[SessionManifest, SessionManifest]]
] = {
    "pair_coding": build_pair_coding_sessions,
}
