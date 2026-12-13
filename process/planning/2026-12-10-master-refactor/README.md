# The master refactor of substrate and substrate-ui

This folder holds the plan for refactoring both repositories, so that the code states what the program is: substrate as building blocks; substrate-ui as orchestration, a daemon and a surface. The plan rests on the research in `../2026-12-10-what-substrate-ui-is/` and on a full read of every source file in both repositories.

## To run the refactor

The code the plan cites, with its line numbers, is the code on the `modular-refactor` branch of both repositories, substrate and substrate-ui, where the earlier modular refactor's moves landed. The cards run against that code.

1. Read `PLAN-2026-12-10-master-refactor.md` in full. It gives the goal, the principles, the layers, the nouns, the rulings between layers, the contracts, the order of stages, how each card is checked, and how cards run in parallel.
2. Open `BREAKDOWN-2026-12-10-master-refactor.md`. It lists all 383 cards in the order to run them, by stage and then by wave. Take the first card that has not landed.
3. Read that card in its layer plan in `layers/`, then read in full the files the card touches. If the code has changed since the plan was written, the plan is amended before the card runs. If `breakdown/GAPS-2026-12-10-master-refactor.md` lists the card, settle each `?` first: name the card, file or check it stands for, or strike it, and run `breakdown/build_breakdown.py` in the same commit.
4. Run the card. Run its checks. Commit and push.
5. Before a stage starts, raise `ACTIVE_STAGE` in `breakdown/build_breakdown.py`. The builder then fails on a `?` in any card up to that stage, and from stage 6 on it fails while `breakdown/OPEN-2026-12-12-master-refactor.txt` lists a card not built. A stage ends when every card in it is built or is in that list.

## What else is here

| Path | What it is | When to read it |
|---|---|---|
| `layers/` | 17 layer plans. Each one gives the target modules of a layer, a mapping of every current file into them, the layer's checks, and its cards in order. The test harness and substrate's tests are each split into parts. | For the card you are running |
| `breakdown/` | The four card lists the breakdown is built from, `build_breakdown.py`, which regenerates it and checks every card's dependencies, and `GAPS-2026-12-10-master-refactor.md`, the card fields the plans leave unknown, which the builder writes | When a card's needs, files or checks are unknown, or after changing a card list |
| `review/` | Eleven reviews of the plan against the code, and ten dispositions recording each finding as applied or rejected, with the reason | When questioning a choice in the plan |
| `coverage/` | `inventory.txt` (every source file in both repositories, as read on 2026-12-10); `inventory-current.txt` (the same listing from the tree at the start of stage 6, which `build_breakdown.py` reads); the `scope-*.txt` and `reading/part-*.txt` lists that assigned the files to readers; `check_coverage.py`, which confirms every file has exactly one home in the layer plans | After changing a layer plan's mapping |
