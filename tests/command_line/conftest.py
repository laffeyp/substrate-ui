# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What the tests of the command line share: an app the client reaches, and a place for bundles."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
import server
from served_daemon import served_daemon


@pytest.fixture(scope="module")
def daemon(tmp_path_factory: pytest.TempPathFactory) -> Iterator[server.App]:
    with served_daemon(tmp_path_factory.mktemp("daemon")) as (app, _base):
        yield app


@pytest.fixture
def bundles_root(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("SUBSTRATE_HOME", str(tmp_path))
    return tmp_path / "bundles"
