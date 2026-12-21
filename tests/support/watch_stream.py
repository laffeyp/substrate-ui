# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Reads the stream of a workspace's watch: its ready event, and each event of changes."""

from __future__ import annotations

import http.client
import json
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any
from urllib.parse import urlparse

Changes = list[dict[str, str]]


@contextmanager
def open_watch(
    base: str, session_id: str, timeout: float = 15.0
) -> Iterator[http.client.HTTPResponse]:
    address = urlparse(base)
    connection = http.client.HTTPConnection(str(address.hostname), address.port, timeout=timeout)
    try:
        connection.request("GET", f"/api/session/{session_id}/files/watch")
        answer = connection.getresponse()
        with answer:
            yield answer
    finally:
        connection.close()


def read_ready(answer: http.client.HTTPResponse) -> dict[str, Any]:
    assert answer.readline() == b"event: ready\n"
    line = answer.readline()
    assert line.startswith(b"data: ")
    assert answer.readline() == b"\n"
    ready = json.loads(line.removeprefix(b"data: "))
    assert isinstance(ready, dict)
    return ready


def read_changes(
    answer: http.client.HTTPResponse, until: Callable[[Changes], bool]
) -> list[Changes]:
    events: list[Changes] = []
    while not until([change for event in events for change in event]):
        line = answer.readline()
        assert line != b"", "the stream ended"
        if line.startswith(b"data: "):
            events.append(json.loads(line.removeprefix(b"data: "))["changes"])
            assert answer.readline() == b"\n"
    return events
