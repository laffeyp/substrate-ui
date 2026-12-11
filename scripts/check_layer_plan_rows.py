# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Report reading-list files that have no row in a layer plan."""

import sys
from pathlib import Path


def main(argv):
    if len(argv) != 3:
        print("usage: check_layer_plan_rows.py <reading list> <layer plan>")
        return 2
    paths = Path(argv[1]).read_text().split()
    plan = Path(argv[2]).read_text()
    unmapped = [p for p in paths if f"| `{p}` |" not in plan]
    print(f"{len(paths)} files {len(unmapped)} unmapped")
    for path in unmapped:
        print(path)
    return 1 if unmapped else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
