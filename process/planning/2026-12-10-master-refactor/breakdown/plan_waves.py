# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Group the cards of the four lists into waves, stage by stage.

Cards of one stage with no need between them and no written path in common form a wave. A stage's
integrator (T27.n) forms its last wave alone. A `writes` entry that is neither a path nor a glob
rooted at a repository is an error; `?` is counted apart as an open field.

usage: plan_waves.py [harness] [program] [substrate] [surface]   (default: all four lists)
"""

import collections
import csv
import fnmatch
import pathlib
import re
import sys

FOLDER = pathlib.Path(__file__).parent
PARTS = ("harness", "program", "substrate", "surface")
FIELDS = ("needs", "writes", "checks")
PLACEHOLDERS = ("", "-", "?", "none")
INTEGRATOR = re.compile(r"T27\.\d+$")
PATH_TEXT = re.compile(r"[\w.@+*?{},/-]+")
EXTENSION = re.compile(r"\.\w+$")
ANNOTATION = re.compile(r"\s*\([^()]*\)$")
WILDCARDS = re.compile(r"[*?]")


def load_cards(parts):
    cards = {}
    for kind in ("BREAKDOWN", "CHANGES"):
        for part in parts:
            with (FOLDER / f"{kind}-2026-12-10-master-refactor-{part}.tsv").open() as source:
                for row in csv.DictReader(source, delimiter="\t"):
                    cards[row["id"].strip()] = row
    for card_id in [c for c, row in cards.items() if row["kind"].strip() in ("merged", "pointer")]:
        target = cards[card_id]["needs"].strip()
        for row in cards.values():
            needs = [need.strip() for need in row["needs"].split(",")]
            row["needs"] = ",".join(target if need == card_id else need for need in needs)
        del cards[card_id]
    return cards


def stage_of(row):
    return int(re.match(r"\d+", row["stage"]).group())


def needs_of(row):
    needs = (need.strip() for need in row["needs"].split(","))
    return [need for need in needs if need not in PLACEHOLDERS]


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
    heads = [inner for option in options for inner in expand_braces(option)]
    return [text[:start] + head + tail for head in heads for tail in tails]


def path_patterns(entry):
    """The patterns an entry writes, or None when it is not a path or a glob rooted at a repository."""
    text = ANNOTATION.sub("", entry).strip()
    if not PATH_TEXT.fullmatch(text) or not re.search(r"[A-Za-z0-9]", text):
        return None
    if "/" not in text and not EXTENSION.search(text):
        return None
    patterns = expand_braces(text)
    for pattern in patterns:
        root = pattern.split("/")[0]
        if "{" in pattern or "}" in pattern or not root or WILDCARDS.search(root):
            return None
    return [normalised(pattern) for pattern in patterns]


def normalised(pattern):
    pattern = pattern.removeprefix("substrate-ui/")
    return pattern + "**" if pattern.endswith("/") else pattern


def writes_of(row):
    patterns, not_paths, open_fields = [], [], 0
    for piece in split_outside(row["writes"], ",;"):
        for entry in re.split(r"\s+->\s+", piece):
            if entry == "?":
                open_fields += 1
            elif entry not in PLACEHOLDERS:
                found = path_patterns(entry)
                if found is None:
                    not_paths.append(entry)
                else:
                    patterns += found
    return patterns, not_paths, open_fields


def segments_meet(first, second):
    if first == second:
        return True
    if not WILDCARDS.search(first) and not WILDCARDS.search(second):
        return False
    if not WILDCARDS.search(second):
        return fnmatch.fnmatchcase(second, first)
    if not WILDCARDS.search(first):
        return fnmatch.fnmatchcase(first, second)
    heads = [WILDCARDS.split(segment)[0] for segment in (first, second)]
    tails = [WILDCARDS.split(segment)[-1] for segment in (first, second)]
    return (heads[0].startswith(heads[1]) or heads[1].startswith(heads[0])) and (
        tails[0].endswith(tails[1]) or tails[1].endswith(tails[0])
    )


def overlap(first, second):
    if not first or not second:
        return all(segment == "**" for segment in first or second)
    if first[0] == "**":
        return overlap(first[1:], second) or overlap(first, second[1:])
    if second[0] == "**":
        return overlap(first, second[1:]) or overlap(first[1:], second)
    return segments_meet(first[0], second[0]) and overlap(first[1:], second[1:])


def common_path(first_patterns, second_patterns):
    for first in first_patterns:
        for second in second_patterns:
            if overlap(first.split("/"), second.split("/")):
                return f"`{first}`" if first == second else f"`{first}` and `{second}`"
    return None


def reaches(edges, start, goal):
    seen, pending = set(), [start]
    while pending:
        card_id = pending.pop()
        if goal in edges[card_id]:
            return True
        seen.add(card_id)
        pending += [need for need in edges[card_id] if need not in seen]
    return False


def order_shared_paths(cards, edges, patterns):
    ordered = []
    by_stage = collections.defaultdict(list)
    for card_id, row in cards.items():
        if not INTEGRATOR.search(card_id):
            by_stage[stage_of(row)].append(card_id)
    for stage, card_ids in by_stage.items():
        for position, first in enumerate(card_ids):
            for second in card_ids[position + 1 :]:
                common = common_path(patterns[first], patterns[second])
                if (
                    common
                    and not reaches(edges, first, second)
                    and not reaches(edges, second, first)
                ):
                    edges[second].add(first)
                    ordered.append(f"- {first}, then {second} (stage {stage}): both write {common}")
    return ordered


def wave_numbers(cards, edges, problems):
    waves, active = {}, set()

    def wave(card_id):
        if card_id in active:
            problems.append(f"cycle through {card_id}")
            return 0
        if card_id not in waves:
            active.add(card_id)
            earlier = [wave(need) for need in edges[card_id] if need in cards]
            waves[card_id] = 1 + max(earlier, default=0)
            active.discard(card_id)
        return waves[card_id]

    for card_id in cards:
        if not INTEGRATOR.search(card_id):
            wave(card_id)
    for card_id, row in cards.items():
        if INTEGRATOR.search(card_id):
            others = [w for other, w in waves.items() if stage_of(cards[other]) == stage_of(row)]
            waves[card_id] = 1 + max(others, default=0)
    return waves


def edges_of(cards, problems):
    edges = collections.defaultdict(set)
    for card_id, row in cards.items():
        for need in needs_of(row):
            if need not in cards:
                continue
            if stage_of(cards[need]) > stage_of(row):
                problems.append(
                    f"{card_id} (stage {row['stage']}): needs {need} (stage {cards[need]['stage']})"
                )
            elif stage_of(cards[need]) == stage_of(row):
                edges[card_id].add(need)
    return edges


def main(argv):
    parts = tuple(argv[1:]) or PARTS
    if not set(parts) <= set(PARTS):
        print(f"usage: plan_waves.py [{'] ['.join(PARTS)}]")
        return 2
    cards = load_cards(parts)
    problems, not_paths = [], []
    patterns, open_fields = {}, collections.Counter()
    for card_id, row in cards.items():
        patterns[card_id], bad_entries, open_writes = writes_of(row)
        not_paths += [
            f"{card_id}: writes {entry!r} is not a path or a glob rooted at a repository"
            for entry in bad_entries
        ]
        open_fields.update(field for field in FIELDS if "?" in row[field] and field != "writes")
        open_fields["writes"] += open_writes
    edges = edges_of(cards, problems)
    ordered = order_shared_paths(cards, edges, patterns)
    waves = wave_numbers(cards, edges, problems)
    by_wave = collections.defaultdict(list)
    for card_id, row in cards.items():
        by_wave[(stage_of(row), waves[card_id])].append(card_id)
    print(f"lists {', '.join(parts)}; cards {len(cards)}; waves {len(by_wave)}")
    print(f"open fields with '?': {', '.join(f'{field} {open_fields[field]}' for field in FIELDS)}")
    print(
        f"ordered by a shared path {len(ordered)}; non-path writes {len(not_paths)}; problems {len(problems)}"
    )
    for (stage, number), card_ids in sorted(by_wave.items()):
        print(f"stage {stage} wave {number}: {'; '.join(card_ids)}")
    print("\n".join(ordered))
    print("\n".join(not_paths + problems))
    return 1 if not_paths or problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
