"""Merge the breakdown parts into the ordered breakdown; report needs that name no card or land later; group cards into waves.

A CHANGES row replaces the card of the same id. A merged card names the card it joined. ACTIVE_STAGE is the stage whose
cards are being run, raised in the commit that starts the next one. From STRICT_PATHS_FROM a path a card writes is in
coverage/inventory-current.txt or is marked "(new)" by a card, and only that. No stage from OPEN_CARDS_BEFORE on starts while a card
in OPEN-*.txt is unbuilt. Cards of one wave that write a common file run one after the other, in list order (plan section
10). Each stage's integrator (test harness 1 T27.n) needs every other card of its stage, so it is the stage's last wave.
"""

import collections
import csv
import pathlib
import re
import sys

FOLDER = pathlib.Path(__file__).parent
ACTIVE_STAGE = 6
OPEN_CARDS_BEFORE = 6
STRICT_PATHS_FROM = 6
cards = {}
for part in sorted(FOLDER.glob("BREAKDOWN-2026-12-10-master-refactor-*.tsv")) + sorted(
    FOLDER.glob("CHANGES-2026-12-10-master-refactor-*.tsv")
):
    for row in csv.DictReader(part.open(), delimiter="\t"):
        cards[row["id"].strip()] = row
for card_id in [c for c, r in cards.items() if r["kind"].strip() in ("merged", "pointer")]:
    target = cards[card_id]["needs"].strip()
    for row in cards.values():
        row["needs"] = ",".join(target if n.strip() == card_id else n for n in row["needs"].split(","))
    del cards[card_id]

INVENTORY = (FOLDER.parent / "coverage" / "inventory-current.txt").read_text().split()
PLANS = "\n".join(
    p.read_text() for p in [*(FOLDER.parent / "layers").glob("*.md"), FOLDER.parent / "PLAN-2026-12-10-master-refactor.md"]
)
PATH = re.compile(r"[\w.-]+(?:/[\w.*{}-]+)+")


def known(path):
    """A written path is known when the inventory or a layer plan names it (globs and braces cut at the first wildcard)."""
    stem = re.split(r"[*{]", path)[0].rstrip("/")
    bare = re.sub(r"^(substrate-ui/|substrate/src/)", "", stem)
    if len(bare) < 4:
        return True
    tail = "/".join(bare.split("/")[-2:])
    name = bare.split("/")[-1]
    named = "." in name and len(name) > 8 and f"`{name}`" in PLANS
    folder = f"{name}/" in PLANS if "." not in name and len(name) > 3 else False
    planning = bare.startswith("process/planning/")
    return any(bare in item for item in INVENTORY) or bare in PLANS or tail in PLANS or named or folder or planning


def split_outside(text, separators):
    pieces, depth, current = [], 0, ""
    for character in text:
        depth += (character in "{(") - (character in "})")
        if character in separators and depth == 0:
            pieces.append(current)
            current = ""
        else:
            current += character
    pieces.append(current)
    return [piece.strip() for piece in pieces if piece.strip()]


def expand_braces(text):
    if "{" not in text:
        return [text]
    start, depth = text.index("{"), 0
    for position in range(start, len(text)):
        depth += (text[position] == "{") - (text[position] == "}")
        if depth == 0:
            break
    else:
        return [text]
    options = split_outside(text[start + 1 : position], ",")
    tails = expand_braces(text[position + 1 :])
    return [text[:start] + head + tail for option in options for head in expand_braces(option) for tail in tails]


NEW_MARK = re.compile(r"\s*\(new\)$")
ANNOTATION = re.compile(r"\s*\([^()]*\)$")


def written_paths(writes):
    """Yield (pattern, marked_new) for every path entry of a writes field."""
    for piece in split_outside(writes, ",;"):
        for entry in re.split(r"\s+->\s+", piece):
            marked = bool(NEW_MARK.search(entry))
            text = ANNOTATION.sub("", entry).strip()
            if re.fullmatch(r"[\w.@+*?{},/-]+", text) and ("/" in text or re.search(r"\.\w+$", text)):
                for pattern in expand_braces(text):
                    yield re.sub(r"^(substrate-ui/|substrate/src/)", "", pattern), marked


def stem_of(pattern):
    return re.split(r"[*?]", pattern)[0]


def is_open_ended(pattern):
    return stem_of(pattern) != pattern or pattern.endswith("/")


def stage_of(row):
    return int(re.match(r"\d+", row["stage"]).group())


problems = []
edges = collections.defaultdict(set)
for card_id, row in cards.items():
    for need in [n.strip() for n in row["needs"].split(",") if n.strip() and n.strip() not in ("?", "-", "none")]:
        if need not in cards:
            problems.append(f"{card_id}: needs unknown card {need!r}")
        elif stage_of(cards[need]) > stage_of(row):
            problems.append(f"{card_id} (stage {row['stage']}): needs {need} (stage {cards[need]['stage']})")
        else:
            edges[card_id].add(need)

for card_id, row in cards.items():
    for entry in re.split(r"[,;]\s*|\s*->\s*", row["writes"]):
        entry = entry.strip()
        if entry and entry not in ("-", "?") and not re.fullmatch(r"\.?[\w.*{}/-]*[\w*}/]", entry.split(" ")[0]):
            problems.append(f"{card_id}: writes {entry!r}, which is not a path")
    if stage_of(row) < STRICT_PATHS_FROM:
        for path in PATH.findall(re.sub(r"\{[^}]*\}", "*", row["writes"])):
            if not known(path):
                problems.append(f"{card_id}: writes {path}, which no inventory entry or layer plan names")

INVENTORY_PATHS = {re.sub(r"^(substrate-ui/|substrate/src/)", "", item) for item in INVENTORY}
MARKED_NEW = {
    pattern
    for row in cards.values()
    for pattern, marked in written_paths(row["writes"])
    if marked
}


def exists_or_new(pattern):
    stem = stem_of(pattern)
    if pattern in INVENTORY_PATHS or pattern in MARKED_NEW:
        return True
    if is_open_ended(pattern) and any(item.startswith(stem) for item in INVENTORY_PATHS):
        return True
    return any(is_open_ended(new) and stem.startswith(stem_of(new)) for new in MARKED_NEW)


for card_id, row in cards.items():
    if stage_of(row) >= STRICT_PATHS_FROM:
        for pattern, marked in written_paths(row["writes"]):
            if not marked and not exists_or_new(pattern):
                problems.append(f"{card_id}: writes {pattern}, which is not in the tree and no card marks it (new)")
            if marked and pattern in INVENTORY_PATHS:
                problems.append(f"{card_id}: writes {pattern} marked (new), which is already in the tree")

written = {}
for card_id, row in cards.items():
    written[card_id] = {re.sub(r"^(substrate-ui/|substrate/src/)", "", p) for p in PATH.findall(re.sub(r"\{[^}]*\}", "*", row["writes"]))}
shared = []
by_stage = collections.defaultdict(list)
for card_id, row in cards.items():
    by_stage[stage_of(row)].append(card_id)
INTEGRATOR = re.compile(r"test harness 1 T27\.\d+")
for card_id, row in cards.items():
    if INTEGRATOR.fullmatch(card_id):
        edges[card_id].update(
            c for c in by_stage[stage_of(row)] if not INTEGRATOR.fullmatch(c) and card_id not in edges[c]
        )


def reaches(card_id, other, seen=None):
    seen = seen if seen is not None else set()
    if other in edges[card_id]:
        return True
    seen.add(card_id)
    return any(reaches(n, other, seen) for n in edges[card_id] if n not in seen)


for stage, ids in by_stage.items():
    for i, first in enumerate(ids):
        for second in ids[i + 1:]:
            common = written[first] & written[second]
            if common and not reaches(first, second) and not reaches(second, first):
                edges[second].add(first)
                shared.append(f"- {first}, then {second} (stage {stage}): both write `{sorted(common)[0]}`")

level = {}


def depth(card_id, seen=()):
    if card_id in level:
        return level[card_id]
    if card_id in seen:
        problems.append(f"cycle through {card_id}")
        return 0
    same = [n for n in edges[card_id] if stage_of(cards[n]) == stage_of(cards[card_id])]
    level[card_id] = 1 + max((depth(n, seen + (card_id,)) for n in same), default=0)
    return level[card_id]


cell = lambda text: text.replace("|", "\\|")
with (FOLDER.parent / "BREAKDOWN-2026-12-10-master-refactor.md").open("w") as out:
    out.write("# BREAKDOWN — the master refactor, card by card\n\n*Generated by `breakdown/build_breakdown.py` from the four parts beside it. Run the cards in this order: by stage, then by wave.*\n\n")
    out.write("| stage | wave | id | kind | title | needs | writes | checks |\n|---|---|---|---|---|---|---|---|\n")
    for card_id, row in sorted(cards.items(), key=lambda kv: (stage_of(kv[1]), depth(kv[0]), kv[0])):
        fields = [row["stage"], str(depth(card_id)), card_id, row["kind"], row["title"], row["needs"], row["writes"], row["checks"]]
        out.write("| " + " | ".join(cell(field) for field in fields) + " |\n")
with (FOLDER / "GAPS-2026-12-10-master-refactor.md").open("w") as gaps:
    gaps.write("# GAPS — card fields the plans leave unknown\n\n*Written by `build_breakdown.py`. Each is settled when its card is written as a sprint card.*\n\n")
    for card_id, row in cards.items():
        for field in ("needs", "writes", "checks"):
            if "?" in row[field]:
                gaps.write(f"- {card_id}, {field}: {row[field]}\n")
    gaps.write("\n## Cards run one after the other because they write a common file\n\n" + "\n".join(shared) + "\n")
open_cards = [
    line for part in sorted(FOLDER.glob("OPEN-*.txt")) for line in part.read_text().splitlines() if line and not line.startswith("#")
]
problems += [f"{card_id}: listed as open, but no card has that id" for card_id in open_cards if card_id not in cards]
active = int(sys.argv[sys.argv.index("--start-stage") + 1]) if "--start-stage" in sys.argv else ACTIVE_STAGE
for card_id in open_cards:
    if card_id in cards and stage_of(cards[card_id]) < active and active >= OPEN_CARDS_BEFORE:
        problems.append(f"stage {active} cannot run: {card_id} (stage {cards[card_id]['stage']}) is open")
for card_id, row in cards.items():
    for field in ("needs", "writes", "checks"):
        if "?" in row[field] and stage_of(row) <= active:
            problems.append(f"stage {active} cannot run: {card_id} (stage {row['stage']}) has '?' in {field}")
unknown = sum(1 for row in cards.values() for field in ("needs", "writes", "checks") if "?" in row[field])
print(f"cards {len(cards)}; fields with '?' {unknown}; ordered by a shared file {len(shared)}; problems {len(problems)}")
for problem in problems:
    print(problem)
sys.exit(1 if problems else 0)
