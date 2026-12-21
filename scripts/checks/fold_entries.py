# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fold every card's baseline entry into the shared baselines and product list, then delete it."""

import sys
from pathlib import Path

import check_complexity
import check_dead_code
from baselines.entries import (
    apply_products,
    entry_files,
    load_entries,
    merged,
    read_counts,
    read_products,
    write_baseline,
)

ROOT = Path(__file__).resolve().parents[2]
BASELINES = ROOT / "scripts" / "checks" / "baselines"
COUNT_NAMES = ("file_size", "names", "private_imports")
PRODUCT_LIST = ROOT / "harness" / "library" / "product_imports.json"


def fold_counts() -> None:
    for name in COUNT_NAMES:
        path = BASELINES / f"{name}.json"
        write_baseline(path, merged(name, read_counts(path)))


def fold_products() -> None:
    products = read_products(PRODUCT_LIST)
    for entry in load_entries():
        products = apply_products(products, entry.get("product_imports", {}))
    write_baseline(PRODUCT_LIST, products)


def fold_findings() -> None:
    check_complexity.write_baseline(check_complexity.load_baseline())
    check_dead_code.write_baseline(check_dead_code.load_baseline())


def main() -> int:
    files = entry_files()
    fold_counts()
    fold_products()
    fold_findings()
    for path in files:
        path.unlink()
    print(f"fold_entries: {len(files)} entries folded into the shared baselines")
    return 0


if __name__ == "__main__":
    sys.exit(main())
