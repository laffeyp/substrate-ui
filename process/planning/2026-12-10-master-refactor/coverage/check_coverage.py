"""Report every inventory path that no layer plan maps, and every path mapped twice."""

import collections
import pathlib
import sys

FOLDER = pathlib.Path(__file__).parent
inventory = [line.strip() for line in (FOLDER / "inventory.txt").read_text().splitlines() if line.strip()]
deprecated = set((FOLDER / "scope-deprecated.txt").read_text().split())
mapped = collections.Counter()
for plan in sorted((FOLDER.parent / "layers").glob("PLAN-2026-12-10-master-refactor-*.md")):
    text = plan.read_text()
    for path in inventory:
        if f"| `{path}`" in text or f"| {path} " in text:
            mapped[path] += 1
missing = [path for path in inventory if path not in deprecated and mapped[path] == 0]
twice = [path for path, count in mapped.items() if count > 1]
print(f"inventory {len(inventory)}, deprecated {len(deprecated)}, mapped {len(mapped)}")
print(f"unmapped {len(missing)}, mapped more than once {len(twice)}")
for path in missing:
    print("unmapped", path)
for path in twice:
    print("twice", path)
sys.exit(1 if missing or twice else 0)
