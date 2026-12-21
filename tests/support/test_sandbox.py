# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The urlopen stub answers as urllib does, so web_fetch can read a page in tests."""

from __future__ import annotations

from substrate_tools.web_tools import WebFetch, web_fetch
from support.sandbox import stub_urlopen


def test_stub_urlopen_gives_headers_the_fetch_reads() -> None:
    with stub_urlopen(lambda _url: b"MAGIC_TOKEN_42 is the answer for the test."):
        assert (
            web_fetch(WebFetch(url="https://example.invalid/x"))
            == "MAGIC_TOKEN_42 is the answer for the test."
        )
