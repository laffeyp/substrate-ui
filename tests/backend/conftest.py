# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What the server's tests share: the app behind a server of its own, its sessions folder, its
applications, and descriptors numbered above 1100."""

from __future__ import annotations

import contextlib
import os
import resource
from collections.abc import Iterator
from pathlib import Path
from typing import TYPE_CHECKING

import pytest
import server
from backend import waits
from support.serving import serving
from topologies.session.session_management import state_folders

if TYPE_CHECKING:
    from _typeshed import FileDescriptorLike

FILLERS = 1150
ABOVE = 1100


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


@pytest.fixture
def descriptor_bound() -> Iterator[int]:
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    wanted = min(4096, hard)
    if soft < wanted:
        resource.setrlimit(resource.RLIMIT_NOFILE, (wanted, hard))
    held: list[int] = []
    try:
        held = [os.open(os.devnull, os.O_RDONLY) for _ in range(FILLERS)]
        assert max(held) >= ABOVE, f"the fillers reached descriptor {max(held)} only"
        yield ABOVE
    finally:
        for descriptor in held:
            with contextlib.suppress(OSError):
                os.close(descriptor)
        resource.setrlimit(resource.RLIMIT_NOFILE, (soft, hard))


@pytest.fixture
def watched(monkeypatch: pytest.MonkeyPatch) -> list[int]:
    numbers: list[int] = []
    readable_within = waits.readable_within

    def note_and_wait(file: FileDescriptorLike, timeout: float) -> bool:
        numbers.append(file if isinstance(file, int) else file.fileno())
        return readable_within(file, timeout)

    monkeypatch.setattr(waits, "readable_within", note_and_wait)
    return numbers
