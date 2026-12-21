# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a text file of any size is read by lines, counted as the editor counts them, and that
a very long line is sent in part."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

import server
from backend.workspace import read
from backend.workspace.read import LINES_MAX, LINE_PIECE, workspace_lines
from topologies.session.session_inputs.attachments import decode_any
from support.serving import call, serving
from support.server_trace import TRACE


def numbered(n: int, word: str = "ligne é") -> str:
    return "".join(f"{word} {k}\n" for k in range(n))


@pytest.fixture
def ws(tmp_path: Path) -> Path:
    root = tmp_path / "ws"
    root.mkdir()
    (root / "big.txt").write_text(numbered(150_000), encoding="utf-8")
    (root / "latin.txt").write_bytes(numbered(3000).replace("\n", "\r\n").encode("latin-1"))
    (root / "wide.txt").write_bytes(b"\xff\xfe" + numbered(3000).encode("utf-16-le"))
    (root / "bom.txt").write_bytes(b"\xef\xbb\xbf" + numbered(2000).encode())
    (root / "one.json").write_bytes(b"[" + b"1," * (5 * 1024 * 1024 // 2) + b"1]")
    return root


def expected(ws: Path, name: str) -> list[str]:
    data = (ws / name).read_bytes()
    text = decode_any(data)
    assert text is not None
    return [line.removesuffix("\r") for line in text[0].split("\n")]


@pytest.mark.parametrize(
    ("name", "encoding"),
    [
        ("big.txt", "utf-8"),
        ("latin.txt", "latin-1"),
        ("wide.txt", "utf-16"),
        ("bom.txt", "utf-8-bom"),
    ],
)
def test_ranges_of_lines_equal_the_decoded_file(ws: Path, name: str, encoding: str) -> None:
    want = expected(ws, name)
    total = len(want)
    for first, count in [(0, 5), (1020, 10), (2040, 20), (total - 3, 10), (total, 5)]:
        out = workspace_lines(ws, name, first, count)
        assert (out["encoding"], out["total"], out["from"]) == (encoding, total, min(first, total))
        got = [line["text"] for line in out["lines"]]  # type: ignore[attr-defined]
        assert got == want[first : first + count], (name, first)
        assert all(line["more"] == 0 for line in out["lines"])  # type: ignore[attr-defined]
    assert want[-1] == ""
    assert (ws / name).stat().st_size > 0


def test_a_file_over_the_read_limit_reads_anywhere_after_one_pass(ws: Path) -> None:
    assert (ws / "big.txt").stat().st_size > 2 * 1024 * 1024
    before = read.LINE_INDEXES.scans
    first = workspace_lines(ws, "big.txt", 0, 1)
    last = workspace_lines(ws, "big.txt", 149_999, 1)
    middle = workspace_lines(ws, "big.txt", 75_000, 2000)
    assert read.LINE_INDEXES.scans == before + 1
    assert first["lines"] == [{"text": "ligne é 0", "more": 0}]
    assert last["lines"] == [{"text": "ligne é 149999", "more": 0}]
    texts = [line["text"] for line in middle["lines"]]  # type: ignore[attr-defined]
    assert texts == [f"ligne é {k}" for k in range(75_000, 77_000)]
    assert len(workspace_lines(ws, "big.txt", 0, 10_000)["lines"]) == LINES_MAX  # type: ignore[arg-type]
    with (ws / "big.txt").open("a", encoding="utf-8") as fh:
        fh.write("one more\n")
    again = workspace_lines(ws, "big.txt", 150_000, 2)
    assert read.LINE_INDEXES.scans == before + 2
    assert [line["text"] for line in again["lines"]] == ["one more", ""]  # type: ignore[attr-defined]


def test_a_line_past_64_kb_is_sent_in_part(ws: Path) -> None:
    size = (ws / "one.json").stat().st_size
    out = workspace_lines(ws, "one.json", 0, 10)
    assert out["total"] == 1
    (line,) = out["lines"]  # type: ignore[misc]
    assert len(line["text"]) == LINE_PIECE
    assert line["text"].startswith("[1,1,")
    assert line["more"] == size - LINE_PIECE
    assert line["rest"] == LINE_PIECE
    assert out["codec"] == "utf-8"
    assert workspace_lines(ws, "wide.txt", 0, 1)["codec"] == "utf-16-le"


def test_a_line_sent_in_part_is_cut_on_a_whole_character(ws: Path) -> None:
    data = ("x" + "é" * 40_000 + "\nnext\n").encode()
    (ws / "accents.txt").write_bytes(data)
    out = workspace_lines(ws, "accents.txt", 0, 2)
    first, second = out["lines"]  # type: ignore[misc]
    assert first["text"] == "x" + "é" * 32_767
    assert (first["rest"], first["more"]) == (65_535, 80_001 - 65_535)
    assert data[first["rest"] : first["rest"] + first["more"]].decode() == "é" * (40_000 - 32_767)
    assert second == {"text": "next", "more": 0}


def test_a_line_in_utf16_is_not_cut_between_the_halves_of_a_character(tmp_path: Path) -> None:
    text = "x" * 32_767 + "😀😀\n"
    (tmp_path / "wide.txt").write_bytes(b"\xff\xfe" + text.encode("utf-16-le"))
    line = workspace_lines(tmp_path, "wide.txt", 0, 1)["lines"][0]
    assert line == {"text": "x" * 32_767, "rest": 65_536, "more": 8}


def test_a_line_in_latin1_is_cut_at_the_piece(tmp_path: Path) -> None:
    (tmp_path / "latin.txt").write_bytes(b"\xe9" * (LINE_PIECE + 5) + b"\n")
    line = workspace_lines(tmp_path, "latin.txt", 0, 1)["lines"][0]
    assert line == {"text": "é" * LINE_PIECE, "rest": LINE_PIECE, "more": 5}


def test_the_route_reads_lines_names_each_read_and_holds_paths_to_the_workspace(
    app: server.App, ws: Path
) -> None:
    (ws / "million.txt").write_text(
        "".join(f"line {k:07d} of the million\n" for k in range(1_000_000))
    )
    with serving(app) as base:
        status, body = call(
            "POST", base + "/api/session", {"driver": "deterministic", "workspace": str(ws)}
        )
        assert status == 200, body
        sid = body["session_id"]
        mark = len(TRACE.read_text().splitlines()) if TRACE.exists() else 0
        reads = []
        for first, count in [(0, 3), (500_000, 3), (999_999, 3)]:
            status, out = call(
                "GET",
                base + f"/api/session/{sid}/lines?path=million.txt&from={first}&count={count}",
            )
            assert status == 200, out
            assert out["total"] == 1_000_001
            reads.append([line["text"] for line in out["lines"]])
        assert reads == [
            [
                "line 0000000 of the million",
                "line 0000001 of the million",
                "line 0000002 of the million",
            ],
            [
                "line 0500000 of the million",
                "line 0500001 of the million",
                "line 0500002 of the million",
            ],
            ["line 0999999 of the million", ""],
        ]
        status, refused = call("GET", base + f"/api/session/{sid}/lines?path=../x&from=0&count=1")
        assert status == 400, refused
        status, missing = call(
            "GET", base + f"/api/session/{sid}/lines?path=none.txt&from=0&count=1"
        )
        assert status == 404, missing
    events = [json.loads(x) for x in TRACE.read_text().splitlines()[mark:]]
    lines_read = [e["payload"] for e in events if e["name"] == "FILE_LINES_READ"]
    assert [(p["from"], p["count"]) for p in lines_read] == [(0, 3), (500_000, 3), (999_999, 2)]
    assert all(set(p) == {"session_id", "from", "count"} for p in lines_read)
