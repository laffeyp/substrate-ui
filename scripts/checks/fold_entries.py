# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fold every card's baseline entry into the shared baselines and product list, then delete it."""

import json
import sys
from pathlib import Path

import check_complexity
import check_dead_code
from baselines.entries import apply_counts, apply_products, entry_files, load_entries

ROOT = Path(__file__).resolve().parents[2]
BASELINES = ROOT / "scripts" / "checks" / "baselines"
COUNT_NAMES = ("file_size", "names", "private_imports")
PRODUCT_LIST = ROOT / "harness" / "library" / "product_imports.json"


def read(path: Path, empty):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else empty


def write(path: Path, data) -> None:
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def main() -> int:
    files = entry_files()
    entries = load_entries()
    for name in COUNT_NAMES:
        path = BASELINES / f"{name}.json"
        counts = read(path, {})
        for entry in entries:
            counts = apply_counts(counts, entry.get(name, {}))
        write(path, counts)
    products = read(PRODUCT_LIST, [])
    for entry in entries:
        products = apply_products(products, entry.get("product_imports", {}))
    write(PRODUCT_LIST, products)
    check_complexity.write_baseline(check_complexity.load_baseline())
    check_dead_code.write_baseline(check_dead_code.load_baseline())
    for path in files:
        path.unlink()
    print(f"fold_entries: {len(files)} entries folded into the shared baselines")
    return 0


if __name__ == "__main__":
    sys.exit(main())
