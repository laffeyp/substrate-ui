#!/usr/bin/env python3
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Put the license and copyright lines at the head of every source file of substrate-ui.

Idempotent: a file already carrying `SPDX-License-Identifier` is left alone.
Shebang lines and `<!DOCTYPE html>` stay on line 1; the header lands on line 2.

Usage:
  python scripts/archive/add_spdx_headers.py            # apply
  python scripts/archive/add_spdx_headers.py --check    # report missing; exit 1 if any
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LINE_SPDX = "SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0"
LINE_COPY = "Copyright (C) 2026 Peter Laffey"

EXT_HASH = {".py", ".sh"}
EXT_SLASH = {".ts", ".tsx", ".js", ".mjs", ".cjs"}
EXT_HTML = {".html"}

EXCLUDE_DIRS = {
    ".venv",
    "node_modules",
    "_deprecated",
    "dist-electron",
    ".pytest_cache",
    "runs",
    "captures",
}
EXCLUDE_SUBSTRINGS = (
    "/build/python/",
    "/build/python-native/",
    "/web/dist/",
    "/.git/",
)


def in_scope(path: Path) -> bool:
    if path.suffix not in EXT_HASH | EXT_SLASH | EXT_HTML:
        return False
    relative = path.relative_to(ROOT)
    if not EXCLUDE_DIRS.isdisjoint(relative.parts):
        return False
    return not any(excluded.strip("/") in relative.as_posix() for excluded in EXCLUDE_SUBSTRINGS)


def header_for(suffix: str) -> list[str]:
    if suffix in EXT_HASH:
        return [f"# {LINE_SPDX}", f"# {LINE_COPY}"]
    if suffix in EXT_SLASH:
        return [f"// {LINE_SPDX}", f"// {LINE_COPY}"]
    if suffix in EXT_HTML:
        return [f"<!-- {LINE_SPDX} -->", f"<!-- {LINE_COPY} -->"]
    raise ValueError(suffix)


def is_shebang(line: str) -> bool:
    return line.startswith("#!")


def is_doctype(line: str) -> bool:
    return line.lstrip().lower().startswith("<!doctype")


def already_has_header(text: str) -> bool:
    head = text.splitlines()[:6]
    return any("SPDX-License-Identifier" in line for line in head)


def insert_header(path: Path) -> None:
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    header = [line + "\n" for line in header_for(path.suffix)]
    first = lines[0] if lines else ""
    if path.suffix == ".html" and is_doctype(first):
        new = [first, *header, *lines[1:]]
    elif path.suffix in EXT_HASH | EXT_SLASH and is_shebang(first):
        new = [first, *header, *lines[1:]]
    else:
        new = [*header, *lines]
    path.write_text("".join(new), encoding="utf-8")


def files_in_scope() -> list[Path]:
    return sorted(path for path in ROOT.rglob("*") if path.is_file() and in_scope(path))


def main(arguments: list[str]) -> int:
    files = files_in_scope()
    missing = [path for path in files if not already_has_header(path.read_text(encoding="utf-8"))]
    if "--check" in arguments:
        for path in missing:
            print(path.relative_to(ROOT))
        print(f"[spdx] {len(missing)} / {len(files)} missing", file=sys.stderr)
        return 1 if missing else 0
    for path in missing:
        insert_header(path)
    print(f"[spdx] applied to {len(missing)} / {len(files)} files", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
