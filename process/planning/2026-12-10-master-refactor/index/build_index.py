"""Merge the card index parts; report needs that name no card or land later; group cards into waves."""

import collections
import csv
import pathlib
import re
import sys

FOLDER = pathlib.Path(__file__).parent
cards = {}
for part in sorted(FOLDER.glob("CARDS-*.tsv")):
    if part.name == "CARDS.tsv":
        continue
    for row in csv.DictReader(part.open(), delimiter="\t"):
        cards[row["id"].strip()] = row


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


with (FOLDER / "CARDS.tsv").open("w") as out:
    out.write("stage\twave\tid\tplan\tkind\ttitle\tneeds\twrites\tchecks\n")
    for card_id, row in sorted(cards.items(), key=lambda kv: (stage_of(kv[1]), depth(kv[0]), kv[0])):
        out.write("\t".join([row["stage"], str(depth(card_id)), card_id, row["plan"], row["kind"],
                             row["title"], row["needs"], row["writes"], row["checks"]]) + "\n")
unknown = sum(1 for row in cards.values() for field in ("needs", "writes", "checks") if "?" in row[field])
print(f"cards {len(cards)}; fields with '?' {unknown}; problems {len(problems)}")
for problem in problems:
    print(problem)
sys.exit(1 if problems else 0)
