# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The test's app behind a server of its own, by the server's address."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
import server
from support.serving import serving
from topologies.session.session_management import state_folders


@pytest.fixture
def base(app: server.App) -> Iterator[str]:
    with serving(app) as address:
        yield address


@pytest.fixture
def base_and_store(app: server.App, base: str) -> tuple[str, Path]:
    return base, app.sessions.base


@pytest.fixture
def own_sessions_folder(app: server.App, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(state_folders, "sessions_base", lambda: app.sessions.base)


@pytest.fixture
def loaded_applications(app: server.App, own_sessions_folder: None) -> None:
    app.applications.load()
