# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the words the server opens a reference line with are those the page looks for."""

from __future__ import annotations

from pathlib import Path

from topologies.session.session_inputs import attachments

PAGE = (
    Path(__file__).resolve().parents[4]
    / "src"
    / "renderer"
    / "views"
    / "transcript"
    / "sent_attachments.ts"
)


def test_the_page_reads_the_server_s_reference_lines() -> None:
    page = PAGE.read_text()
    assert f'export const NOT_INLINED = "{attachments.ATTACH_NOT_INLINED}";' in page
    assert f'export const NOT_FOUND = "{attachments.ATTACH_NOT_FOUND}";' in page
