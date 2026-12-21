# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""`POST /api/workspaces` answers 400 to a body that is not JSON, as every other route does."""

from __future__ import annotations

import json
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import pytest
from support.serving import serving

import server


def test_workspace_add_answers_400_to_a_body_that_is_not_json(app: server.App) -> None:
    with serving(app) as url:
        with pytest.raises(HTTPError) as caught:
            urlopen(Request(url + "/api/workspaces", data=b"not json", method="POST"))  # noqa: S310
        with caught.value:
            assert caught.value.code == 400
            assert "not JSON" in json.loads(caught.value.read())["error"]
