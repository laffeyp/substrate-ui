# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Report reading-list files that have no row in a layer plan."""

from __future__ import annotations

import sys
from pathlib import Path


def main(arguments: list[str]) -> int:
    if len(arguments) != 2:
        print("usage: check_layer_plan_rows.py <reading list> <layer plan>")
        return 2
    reading_list, layer_plan = (Path(argument).read_text() for argument in arguments)
    paths = reading_list.split()
    unmapped = [path for path in paths if f"| `{path}` |" not in layer_plan]
    print(f"{len(paths)} files {len(unmapped)} unmapped")
    for path in unmapped:
        print(path)
    return 1 if unmapped else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
