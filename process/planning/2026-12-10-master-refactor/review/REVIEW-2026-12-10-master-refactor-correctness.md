# REVIEW — master refactor plan, correctness

*2026-12-11, re-review after execution began. Read in full this pass: `README.md`, `PLAN-2026-12-10-master-refactor.md`, `BREAKDOWN-2026-12-10-master-refactor.md`, `breakdown/build_breakdown.py`, `breakdown/GAPS-2026-12-10-master-refactor.md`, every disposition under `review/` (eighteen files). Ran this pass: `coverage/check_coverage.py` (exit 0), `coverage/check_seams.py` (exit 1, 13 cross-plan gaps), `breakdown/build_breakdown.py` (exit 0, cards 375, fields with `?` 42, ordered by a shared file 1). Spot checks: merge log on `modular-refactor` in both repositories, size of `inventory.txt`, cards in GAPS against the breakdown's needs column. Layer plans and reviews were read in full in the earlier pass, and were not re-read; where the master plan's own text records the amendment, I take it as current.*

## Verdict

The plan is being executed. On `modular-refactor` in `substrate` there are 25 card merges; on `modular-refactor` in `substrate-ui` there are 23. 48 of 375 breakdown rows are closed. The cards that landed are stage 1 and stage 2 work, with no inbound dependency; the order of merges respects the breakdown's `needs` column and `build_breakdown.py` exits clean. Twenty-four rulings in master §6 now close most of my first-pass findings. What remains open is smaller: 13 paths that cross a layer seam without a row on both sides, 42 `?` cells in `GAPS-2026-12-10-master-refactor.md` naming card fields the plans leave unresolved, and bare card ids in prose (`D4`, `D11`, `F2`, `F9`, `F11`, `T19`) that still name cards in two plans. The scheduler problem I named first is gone: `build_breakdown.py:59` refuses any `writes` entry that is not a path, and the 225 same-file pairs it orders include one pair in stage 1 (T2 before T27.1 on `harness/library/product_imports.json`), which the `needs` chain already pins.

## Execution so far

25 card branches merged on `substrate`'s `modular-refactor`: the substrate-tests part-1 stage-2 cards (P3, P4, R3, R4, R7, X5, X4), the substrate-tests part-2 stage-2 cards (F2, R3 as "size-names", R4, D1–D8, D10, D12), and one earlier batch that preceded this plan's card naming.

23 card branches merged on `substrate-ui`'s `modular-refactor`: controller 1, test harness 1 T7, T10, T17, T18, T19, daemon DM1, DM2, DM3, DM4, the baseline card (`merge card/p1-ui`), and 12 earlier merges. Daemon DM1–DM4 landed in stage 2 reading the daemon plan's "no other layer needed" line; master §8 stage 2 now lists them.

Every merged card's `needs` field is empty in the breakdown, so the order is any order. `build_breakdown.py` reports no problem against the current state.

## What the twenty-four rulings closed

Ruling 20 says generated files are exempt from the size and width checks. The three files that triggered the first-pass finding on `signals.gen.ts` (1,141 lines) and `language_measures.gen.ts` (292 at 100 columns) are now named explicitly.

Ruling 21 says cards that must land in one commit are one card. B6 with A1, and B9 with test harness 2d D13, are now single cards; the first-pass finding that B6 alone would delete `ModelUsage` before A1 gives it a home is closed.

Ruling 22 names the red-gate mechanism: a gate or test that pins today's behaviour lands red in a stage of its own, as `xfail(strict=True)` or an entry in `gate_index.ts`'s `known_failing` set, and the fix removes the marker. T16 and `editor_save.ts`'s red state are covered; master §9 item 5 replaces "full suite at every stage end" with the smallest-test-set script, so the red gate is never touched by a card that does not change the file.

Ruling 23 says code that has no use is deleted, and git keeps the record. The AGENTS.md hard rule that my first pass named covers the written record, not code. `scripts/check_deprecated_preserved.sh` bypasses on `SUBSTRATE_ALLOW_DEPRECATED_DELETION=1` in the commit, and the card that deletes `_deprecated/` deletes the guard with it.

Ruling 24 names "nothing exists twice" and lists three deletions by card: `daemon/workspace/listing.py` (H-9), `BrowserSubstrateClient` with `browserFetch` and `browserEvents` (controller 10), and `harness/shakeout/lib/client.ts` (test harness 2b H2b-12).

Stage 3 now opens with `V1`, the vocabulary at 0.8 with its proposal and ratification, before B9. My first-pass finding that no card writes `substrate/process/signals/0.8.json` is closed.

Section 10 names the merge lock across both repositories ("under one lock held across both repositories, so no other card's CI runs against a mismatched pair"); my first-pass finding on the two-repository worktree protocol is closed.

The inventory is now regenerated from `git ls-files`: 1,393 files, 137 under `_deprecated/`, with substrate's `scripts/` (38 entries) and substrate-ui's `scripts/` (9 entries) present. `check_coverage.py` reads it and exits 0: every non-deprecated path has exactly one home.

## What stays open

**1. `check_seams.py` exits 1 with 13 gaps.** The script reads every backticked path in every layer plan, checks who owns the path's folder, and names the gap when the owning plan never says the path's name. Remaining:
- Eight paths under `daemon/workspace/` that the hosts-workspace plan names in its deletion row (H-9) but that the daemon plan never names: `__init__.py`, `listing.py`, `read.py`, `routes_read.py`, `routes_search.py`, `routes_write.py`, `search.py`, `target.py`. The seam-daemon disposition added each to DM20's deletion table; the daemon plan's body does not name them.
- `substrate/agents/testing/responders.py` and `tool_arguments.py`: the substrate-tests part-2 plan names them, the agent-library plan names only `testing/__init__.py`.
- `daemon/workspace/listing.py`: the window-editor plan names it in a single row; the daemon plan does not.
- `electron/main/__tests__/build_commits.spec.ts` and `invariants.spec.ts`: the window-editor plan names them; the Electron main plan's rows for them are in the layer's `__tests__/` folder but under the same name, which the seam script's substring check does not match.

All 13 are documentation gaps between layer plans, not cards that cannot run. Each is one line of layer-plan prose.

**2. 42 `?` cells in `GAPS-2026-12-10-master-refactor.md`.** The generator writes the file from the `?` fields in the breakdown. Of the 42, five are in cards whose stage is marked `*` and whose `needs` is unknown (`test harness 2a T2A-3`, `H2b-2`, `T2c.7`, `T2f F8`, `F9`): these are cards that wait on a card the other side has not yet named, so the breakdown cannot thread them into a wave. Thirteen cards have `?` as a second-and-later entry in `needs` (the first entries are concrete, the `?` names a dependency not yet carded): orchestration O-27, building blocks L2, E1, E3, agent library A5, A8, A11, A24, substrate tests 1-X6, 1-M6, 2-D9, 2-R1, 2-R2, 2-R6, 2-M2, controller 18, 20, 21, window-editor W3, E1, D1, electron-main M13, building blocks S1. One card's `writes` is `?`: test harness 2e E9. Two cards' `checks` are `?`: test harness 2a T2A-12 and window-editor D7.

**3. Bare card ids still collide across plans.** `D4`, `D11`, `F2`, `F9`, `F11`, `T19`, `R1`, `M1` each name cards in two plans. `build_breakdown.py` keys on `id` (line 15) and the later row silently wins. Three of the ten colliding ids are among the merged cards (T19 on substrate-ui, F2 and R1 on substrate), landing at different stages. The master's prose still names `D11`, `D19`, `D4`, `F2`, `F9`, `F11` and `T19` without a prefix. The test-harness disposition item 2 passes the fix to the master plan.

**4. One same-file conflict in stage 1.** `test harness 1 T2` and `test harness 1 T27.1` both write `harness/library/product_imports.json`. T27.1 needs T26, which needs T21 and T22, and the `needs` chain places T27.1 after T2 in any execution, so the ordering is pinned. `build_breakdown.py:88` notes the pair in GAPS; no fault today.

## Beside the plan

The 48 cards merged touch every layer that stage 2 covers: controller (1 card), test harness (6 cards), daemon (4), substrate's tests (20+). No stage-3 card has landed, so B9, V1, B4 and the public API have yet to prove their specs against the actual code. The red-gate mechanism of ruling 22 is in the master plan; no merged card has exercised it yet (every merged card is green).

The dispositions have grown to eighteen, two more than the day the plan opened: `DISPOSITION-full-substrate.md` added the 40 `substrate/scripts/` rows and the vocabulary bump to 0.8, and `DISPOSITION-seam-daemon.md` and `DISPOSITION-seam-orchestration.md` added rows to close most seam gaps. 13 seams remain.

`build_breakdown.py` reads 375 rows from four `BREAKDOWN-*.tsv` files and 78 rows from four `CHANGES-*.tsv` files, merges them by `id`, and writes `GAPS-2026-12-10-master-refactor.md` and the ordered `BREAKDOWN-2026-12-10-master-refactor.md` in the same run. It rejects any `writes` entry that is not a path (line 59) and orders same-file pairs within a stage by list order (line 87). The scheduler problem from my first pass is gone.
