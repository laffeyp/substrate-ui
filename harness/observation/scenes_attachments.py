# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A turn with an attachment of each kind, sent whole and by reference."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from scene import Scene

PNG_HEAD = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
LARGE_FILE_BYTES = 80 * 1024
WHOLE: tuple[tuple[str, dict[str, Any]], ...] = (
    ("file", {"kind": "file", "label": "notes.txt", "ref": "notes.txt"}),
    (
        "lines",
        {
            "kind": "lines",
            "label": "notes.txt",
            "ref": "notes.txt",
            "span": [2, 3],
            "text": "two\nthree\n",
        },
    ),
    ("folder", {"kind": "folder", "label": "docs", "ref": "docs", "text": "a.md\nb.md\n"}),
    (
        "time_range",
        {"kind": "time_range", "label": "a clip", "ref": "clip.wav", "span": [1.5, 4.0]},
    ),
    ("element", {"kind": "element", "label": "a button", "ref": "button#save"}),
    ("plan_item", {"kind": "plan_item", "label": "step two", "ref": "plan:2"}),
)
BY_REFERENCE: tuple[tuple[str, dict[str, Any]], ...] = (
    ("file too large", {"kind": "file", "label": "large.txt", "ref": "large.txt"}),
    ("file that is binary", {"kind": "file", "label": "binary.bin", "ref": "binary.bin"}),
    ("file that is missing", {"kind": "file", "label": "missing.txt", "ref": "missing.txt"}),
    (
        "lines of a file on disk",
        {"kind": "lines", "label": "notes.txt", "ref": "notes.txt", "span": [1, 2]},
    ),
    (
        "lines without text, too large",
        {"kind": "lines", "label": "large.txt", "ref": "large.txt", "span": [1, 9000]},
    ),
    ("folder without a listing", {"kind": "folder", "label": "docs", "ref": "docs"}),
    ("image", {"kind": "image", "label": "pic.png", "ref": "pic.png"}),
    ("image sent as a file", {"kind": "file", "label": "pic.png", "ref": "pic.png"}),
)
REFUSED: tuple[tuple[str, Any], ...] = (
    ("not a list", "x"),
    ("not an object", ["x"]),
    ("unknown kind", [{"kind": "video", "label": "x", "ref": "x"}]),
    ("no label", [{"kind": "file", "label": "", "ref": "x"}]),
    ("ref not a string", [{"kind": "file", "label": "x", "ref": 5}]),
    ("bad span", [{"kind": "lines", "label": "x", "ref": "notes.txt", "span": [3, 1]}]),
    ("text on a file", [{"kind": "file", "label": "x", "ref": "notes.txt", "text": "x"}]),
    ("outside the workspace", [{"kind": "file", "label": "x", "ref": "../outside.txt"}]),
    ("event without a seq", [{"kind": "event", "label": "x", "ref": "now"}]),
    ("event past the record", [{"kind": "event", "label": "x", "ref": "seq:9999"}]),
)


def write_workspace(workspace: Path) -> None:
    (workspace / "notes.txt").write_text("one\ntwo\nthree\nfour\n")
    (workspace / "large.txt").write_text("line\n" * (LARGE_FILE_BYTES // 5))
    (workspace / "binary.bin").write_bytes(b"ab\x00cd" * 40)
    (workspace / "pic.png").write_bytes(PNG_HEAD)
    (workspace / "docs").mkdir()
    (workspace / "docs" / "a.md").write_text("a\n")


def recorded_attachments(record: str) -> list[Any]:
    from substrate_boundary import api

    return [
        envelope["payload"].get("attachments")
        for envelope in api.read_record(Path(record))
        if envelope["kind"] == "UserMessage"
    ]


def attachments(scene: Scene) -> None:
    session_id, record = scene.create("deterministic")
    base = f"/api/session/{session_id}"
    write_workspace(Path(scene.quiet("GET", base)["workspace"]))
    for label, item in (*WHOLE, *BY_REFERENCE):
        scene.http(
            f"turn with {label}", "POST", f"{base}/turn", {"text": label, "attachments": [item]}
        )
    scene.http(
        "turn with an event",
        "POST",
        f"{base}/turn",
        {"text": "event", "attachments": [{"kind": "event", "label": "an event", "ref": "seq:5"}]},
    )
    every = [item for _, item in (*WHOLE, *BY_REFERENCE)]
    scene.http(
        "turn with every attachment", "POST", f"{base}/turn", {"text": "all", "attachments": every}
    )
    for label, value in REFUSED:
        scene.http(
            f"turn refused: {label}", "POST", f"{base}/turn", {"text": "x", "attachments": value}
        )
    scene.note("attachments as recorded", recorded_attachments(record))
    scene.kinds("record kinds", record)
