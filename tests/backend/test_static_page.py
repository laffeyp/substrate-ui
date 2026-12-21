# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the server sends the window's page, at the root and at the page's old address."""

from __future__ import annotations

from urllib.request import urlopen


def test_static_index_is_served(base: str) -> None:
    with urlopen(base + "/", timeout=10) as page:
        assert "<title>substrate · reveal</title>" in page.read().decode()


def test_the_page_answers_at_both_its_addresses(base: str) -> None:
    with urlopen(base + "/", timeout=10) as root, urlopen(base + "/reveal.html", timeout=10) as old:
        assert old.read() == root.read()
        assert old.headers["Content-Type"] == "text/html"
