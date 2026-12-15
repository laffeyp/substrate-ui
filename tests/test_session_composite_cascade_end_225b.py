# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 225b — POST /end on a composite parent cascades to children.

Card's dual contract: end on parent → both records carry SessionEnded.
Standalone session ends alone. boot_scan preserves the parent link.
"""

from __future__ import annotations

import functools

import uuid
from pathlib import Path

import pytest
from _serving import call, serving, scratch_ws  # noqa: E402
from substrate_boundary import api  # noqa: E402
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_management.session_catalog.manifest import SessionStatus  # noqa: E402

import server  # noqa: E402
from topologies.session.session_management.session_creation.from_manifest import (
    topology_from_manifest,
)  # noqa: E402
from support.registry_build import make_registry  # noqa: E402


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> tuple[str, Path]:
    app.install_registry(base=tmp_path)
    with serving(app) as base:
        yield base, tmp_path


def _post(url: str, body: dict) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=30)
    assert status < 400, (status, payload)
    return status, payload


def _create_pair(registry: Sessions) -> tuple[str, str]:
    builder_id = f"s_pair_builder_{uuid.uuid4().hex[:12]}"
    registry.catalog.create(
        session_id=builder_id,
        name=f"builder-{uuid.uuid4().hex[:6]}",
        driver="deterministic",
        workspace=scratch_ws("pair-composite-test"),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    reviewer_id = f"s_pair_reviewer_{uuid.uuid4().hex[:12]}"
    registry.catalog.create(
        session_id=reviewer_id,
        name=f"reviewer-{uuid.uuid4().hex[:6]}",
        driver="deterministic",
        workspace=scratch_ws("pair-composite-test"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        parent=ParentLink(builder_id),
    )
    return builder_id, reviewer_id


def test_end_on_parent_cascades_to_child(app: server.App, base: tuple[str, Path]) -> None:
    url, _ = base
    builder_id, reviewer_id = _create_pair(app.sessions)
    _post(url + f"/api/session/{builder_id}/turn", {"text": "seed"})
    _post(url + f"/api/session/{reviewer_id}/turn", {"text": "seed"})

    status, _body = _post(url + f"/api/session/{builder_id}/end", {"source": "user_end"})
    assert status == 200

    assert app.sessions.catalog.get(builder_id).status == SessionStatus.ENDED
    assert app.sessions.catalog.get(reviewer_id).status == SessionStatus.ENDED
    for sid in (builder_id, reviewer_id):
        record = Path(app.sessions.catalog.get(sid).record_root)
        kinds = [str(env.get("kind", "")) for env in api.read_record(record)]
        assert any("SessionEnded" in k for k in kinds), (
            f"session {sid!r} missing SessionEnded on the record: {kinds!r}"
        )


def test_standalone_session_end_does_not_cascade(app: server.App, base: tuple[str, Path]) -> None:
    url, _ = base
    registry = app.sessions
    solo_id = f"s_solo_{uuid.uuid4().hex[:12]}"
    registry.catalog.create(
        session_id=solo_id,
        name="solo",
        driver="deterministic",
        workspace=scratch_ws("solo"),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    other_id = f"s_other_{uuid.uuid4().hex[:12]}"
    registry.catalog.create(
        session_id=other_id,
        name="other",
        driver="deterministic",
        workspace=scratch_ws("other"),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    _post(url + f"/api/session/{solo_id}/turn", {"text": "seed"})
    _post(url + f"/api/session/{other_id}/turn", {"text": "seed"})

    _post(url + f"/api/session/{solo_id}/end", {"source": "user_end"})

    assert registry.catalog.get(solo_id).status == SessionStatus.ENDED
    assert registry.catalog.get(other_id).status != SessionStatus.ENDED


def test_the_parent_link_survives_boot_scan(
    app: server.App, base: tuple[str, Path], tmp_path: Path
) -> None:
    _url, base_path = base
    _builder_id, reviewer_id = _create_pair(app.sessions)

    fresh = make_registry(
        base=base_path,
        session_topology_factory=functools.partial(topology_from_manifest, app.opening),
    )
    fresh.catalog.boot_scan()
    reloaded = fresh.catalog.get(reviewer_id)
    assert reloaded is not None
    assert reloaded.parent is not None
    assert reloaded.parent.session_id.startswith("s_pair_builder_")
