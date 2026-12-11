# Gaps in BREAKDOWN-2026-12-10-master-refactor-harness.tsv

Each "?" in `BREAKDOWN-2026-12-10-master-refactor-harness.tsv`, with the plan text that leaves it open. Plan file names drop the prefix `PLAN-2026-12-10-master-refactor-test-harness-`.

## A. No card makes part 2's runner and index (needs "?" on 12 cards)

The seven plans cite "part 2's" `gate_runner.ts` / `runGate`, `gate_index.ts` (with `known_failing`, `flows`, `flows-tools`, `flows-electron` and `installed` sets), `run_gates.ts`, `check_gate_index.py`, `check_names.py` and `check_file_size.py`. No card in parts 1 or 2a-2f creates them.
- part-1.md line 264 (T8): "become part 2's `runGate(name, body)` ... defined once in part 2's `gate_runner.ts`". Cards: test harness 1 T8, T9, T14, T16.
- part-1.md line 266 (T9): "entered in part 2's `gate_index.ts` ... Gate: part 2's `check_gate_index.py`".
- part-1.md line 282 (T16): "entered in `gate_index.ts`'s `known_failing` set (part 2c's `check_gate_index.py`)". Part 2c has no card that writes it.
- part-2a.md lines 135, 143 (T2A-4, T2A-8); part-2c.md lines 95, 99 (T2c.7, T2c.9); part-2c.md line 104: "`check_gate_index.py` with a `known_failing` set".
- part-2d.md line 140 (D7): "the flow list comes from `gate_index.ts` by set"; line 166.
- part-2f.md lines 173, 183, 192 (F10, F14): "`run_gates.ts` with an `installed` set, `check_names.py`".

## B. Card H4 does not exist (needs "?" on test harness 2b H2b-2)

- part-2b.md line 123 (H2b-2): "Needs the master plan's H4 (`harness/library/` exists)."
- part-2c.md line 85 (T2c.2): "Needs part 2's H4 (`harness/library/` by move)." Indexed here as H2b-2 and H2b-3.
- part-1.md line 246: "no card `H4` exists." The master plan's section 8 names no H4 either. Nothing says what card makes the `harness/library/` folder before H2b-2 runs.

## C. The public API card has no id (needs "?" on T2A-3, T2A-10, H2b-8, F9)

- part-2a.md line 133 (T2A-3): "Must land before orchestration's O-16 and after stage 3's public API."
- part-2a.md line 149 (T2A-10): "the record read through `substrate`'s public `read_record`".
- part-2b.md line 137 (H2b-8): "import `read_record` from substrate's public API (building blocks' `docs/api.md`, stage 3)".
- part-2f.md line 171 (F9): the public names of `substrate`, `substrate.agents`, `orchestration`, `orchestration.language` (ruling 3).
Master section 8 stage 3 lists "the public API and `docs/api.md`" with no card id. These four cards also sit before orchestration O-16, which `needs` does not record because O-16 is the dependent card.

## D. Ruling 7's card has no id (needs "?" on test harness 2f F8)

- part-2f.md line 169 (F8): "(rewrite, with ruling 7's card)". Master stage 7 names "Workspace id (ruling 7)" with no hosts-and-workspace card id.

## E. Red gates with no named file (writes or checks "?" on T20, T2A-12, E9)

- part-1.md lines 290-294 (T20): "Each lands a red gate here, and the owning layer's card fixes it." Only the `FANOUT_STAGE=7` verdict of `fanout_and_polls.ts` is named; for `loadAssays`, `/api/validate` and `/api/build`, and `EDITOR_INSPECTOR_SWAPPED` no gate file or command is given. The fixing cards are "the controller plan", "the daemon plan" and "the vocabulary's rename", with no ids.
- part-2a.md lines 153-156 (T2A-12): "Each lands a red or pinned gate here." The pool defect's owning card is named only by its claim ("the renderer holds no long-lived socket").
- part-2e.md lines 127-129 (E9): "Each is held by a gate here." No file is written; the gates already exist.

## F. Stages marked "*"

Part 1 (line 248) gives a stage for every card it has; T20's stage comes from "and T20's red gates" in stage 2. Master section 8 gives T2A-3, T2A-10, H2b-8, F9 and F11 stage 6; T2c.2 and T2c.3 stage 2; D11 stage 3; F2 stage 1. Every other card in 2a-2f has no stage in its plan, so section 8's rule assigned one. Cards that land "in" part 1's T8, T9 or T14 (2a T2A-4, T2A-8; 2b H2b-7; 2c T2c.7, T2c.9; 2d D3-D5, D7a, D8; 2e E1; 2f F10, F14) took stage 10. Cards that land with B9 took 3, cards that land with T15 took 8, and F8 took 7.
