# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The file routes' methods, guards and refusal areas today; see `tests/_file_routes.py`."""

from __future__ import annotations


import pytest

from daemon.trace import api_area
from signals_gen import (
    ApiRefusedArea,
)
from _serving import call

from _file_routes import (
    FILES,
    SESSION,
    Daemon,
    trace_mark,
    traced_refusals,
    workspace_files,
)


# --------------------------------------------------- routing and the guards


def test_the_file_routes_have_one_method_each_and_other_methods_are_refused(daemon: Daemon) -> None:
    mark = trace_mark()
    sid = daemon.sid
    assert daemon.put("files", {}) == (
        404,
        {"error": f"no put endpoint '/api/session/{sid}/files'"},
    )
    assert daemon.put("search", {}) == (
        404,
        {"error": f"no put endpoint '/api/session/{sid}/search'"},
    )
    assert daemon.post("file?path=README.md", {}) == (
        404,
        {"error": f"no control endpoint '/api/session/{sid}/file'"},
    )
    assert daemon.post("files", {}) == (
        404,
        {"error": f"no control endpoint '/api/session/{sid}/files'"},
    )
    assert call("DELETE", daemon.url("file")) == (
        404,
        {"error": f"no delete endpoint '/api/session/{sid}/file'"},
    )
    assert call("PATCH", daemon.url("file"), {}) == (
        404,
        {"error": f"no patch endpoint '/api/session/{sid}/file'"},
    )
    assert daemon.get("files/nope") == (404, {"error": f"not found: /api/session/{sid}/files/nope"})
    assert traced_refusals(mark) == [
        (FILES, 404),
        (FILES, 404),
        (FILES, 404),
        (FILES, 404),
        (FILES, 404),
        (FILES, 404),
        (SESSION, 404),
    ]


def test_the_file_routes_refuse_a_foreign_host_and_a_foreign_origin(daemon: Daemon) -> None:
    before = workspace_files(daemon.ws)
    mark = trace_mark()
    foreign_host = {"Host": "evil.example"}
    foreign_origin = {"Origin": "http://evil.example"}
    assert daemon.get("files", headers=foreign_host) == (403, {"error": "unexpected Host header"})
    assert daemon.get("file?path=README.md", headers=foreign_origin) == (
        403,
        {"error": "cross-origin request refused"},
    )
    assert daemon.put("file?path=README.md", {"text": "evil"}, headers=foreign_origin) == (
        403,
        {"error": "cross-origin request refused"},
    )
    assert daemon.post("search", {"q": "needle"}, headers=foreign_origin) == (
        403,
        {"error": "cross-origin request refused"},
    )
    assert daemon.post("search/replace", {"q": "a"}, headers=foreign_host) == (
        403,
        {"error": "unexpected Host header"},
    )
    assert workspace_files(daemon.ws) == before
    assert traced_refusals(mark) == [(FILES, 403)] * 5


@pytest.mark.parametrize(
    ("path", "area"),
    [
        ("files", FILES),
        ("file", FILES),
        ("files/list", FILES),
        ("files/find", FILES),
        ("files/watch", FILES),
        ("diff", FILES),
        ("search", FILES),
        ("search/replace", FILES),
        ("lines", SESSION),
        ("bytes", SESSION),
    ],
)
def test_each_file_route_belongs_to_the_area_a_refusal_or_a_fault_is_traced_under(
    path: str, area: ApiRefusedArea
) -> None:
    assert api_area(f"/api/session/s_1/{path}") == area
