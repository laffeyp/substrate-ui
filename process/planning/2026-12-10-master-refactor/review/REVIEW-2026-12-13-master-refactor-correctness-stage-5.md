# REVIEW — master refactor plan, correctness at the end of stage 5

*2026-12-13. Plan: `PLAN-2026-12-10-master-refactor.md`. Breakdown: `BREAKDOWN-2026-12-10-master-refactor.md` (375 cards). SDD canon: `../sdd-kit-3/AGENTS.md`. Code: `modular-refactor`, HEAD `b6d07460 merge card/damage-inside-a-record` on substrate and `ac0c7250 merge card/stage-five-ends` on substrate-ui.*

*Checked this pass: every stage-5 row of the breakdown walked by script against the `writes` column on `modular-refactor` in the right repository; `harness/gate_index.ts`'s `knownFailing` array; the `substrate-ui/orchestration/` tree; the `substrate_boundary.py` file. Ran: `coverage/check_coverage.py` (exit 0), `coverage/check_seams.py` (exit 0), `breakdown/build_breakdown.py` (exit 0, 375 cards, 41 `?` cells, 225 shared-file pairs, 0 problems).*

## Verdict

Stage 5 is not closed by file evidence. `merge card/stage-five-ends` on substrate-ui is the stage-5 integrator and it landed. Of the 51 stage-5 cards, 48 show the writes column's first path on `modular-refactor` (or its planned deletion). Three do not: `substrate tests 2-D11`, `substrate tests 2-R6`, `substrate tests 2-R2`. The integrator's merge is the plan's own signal that the stage is done; the walk says that signal is wrong by three cards.

## The walk of the 51 stage-5 cards

A shell script (`/tmp/check_stage5.sh`) reads each stage-5 row from the breakdown, takes the first path in `writes`, and asks `git ls-tree modular-refactor` whether that path exists on the right repository.

Results:
- **45 pass.** The first-writes path exists on the branch.
- **3 pass as expected deletions.** `agent library A24`, `agent library A25` and `agent library A5` each move or delete the file they name. `src/substrate/topologies/tool_loop/substrate_tools.py` is gone from substrate (A24 moved it to `substrate-ui/orchestration/tools/`, which exists). `src/substrate/topologies/tool_loop/` is gone (A25 deleted it). `src/substrate/models/harness_streams.py` is gone (A5 moved its MCP names out; A25 deleted `models/`).
- **3 miss without a known-correct reason:**
  - **`substrate tests 2-D11`** (title: tool test skips on its own fixture). Writes path: `substrate/tests/topologies/tool_loop/test_substrate_tools_inspect_record_227.py`. No file by that name on either repo. No file with `inspect_record` in its name on either repo. No `substrate-ui/tests/orchestration/substrate_tools/` directory. No merge commit names `2-d11`, `tool test skips`, or `skip on its own fixture`. The card's need is `substrate tests 2-R2`, which did land. 2-D11 has no file-level evidence.
  - **`substrate tests 2-R6`** (title: private agent-library names out of substrate-ui tests). Writes: six named files — `test_respond_streaming_frames.py`, `test_realmodel_session_compaction.py`, `test_review_331.py`, `_sandbox.py`, `test_tool_args_skill_and_runs_435.py`, `test_tool_args_substrate_tools_436.py`. None exists on either repo. `card/tests-on-public-names` on substrate-ui and `card/substrate-tests-subjects` on substrate did merge; both may have renamed or absorbed the six files, but I did not open their diffs to verify.
  - **`substrate tests 2-R2`** (title: records and registries reached by an old route). Writes column reads "the test files listed in card R2" — prose, not a path. `merge card/substrate-tests-subjects` on substrate (SHA `880394ce`) is the plausible landing. The merge exists; the card's behaviour I did not verify.

Three cards not demonstrably landed is not a closed stage.

## What verifies cleanly

- `merge card/stage-five-ends` on substrate-ui: test harness 1 T27.5, the integrator that folds `scripts/baselines/entries/` back into the shared files at stage close.
- `substrate-ui/orchestration/` tree is built: `applications/`, `background_work.py`, `bundles/`, `delegation/`, `drivers/`, `inputs/`, `language/`, `mcp_channel.py`, `names.py`, `opening/`, `records/`, `registry/`, `runs/`, `session/`, `session_ending/`, `session_runs/`, `skills/`, `stopping.py`, `tools/`, `turns/`, `vocabulary/`, `workspace/`, `state_folders.py`, `run_listing.py`, `session_removal.py`, `sessions.py`.
- `harness/gate_index.ts:1408`: `knownFailing = [{ gate: "editor_save", expiry: "orchestration O-18" }]`. T16 landed red, correctly held by ruling 22. `harness/shakeout/editor_save.ts:376` asserts the fixed behaviour (`writtenHow.some((w) => w !== "at_rest")`).
- `substrate_boundary.py` still exists on substrate-ui's `modular-refactor`. O-16 (ruling 18) is stage 6. Correct.
- `coverage/check_coverage.py`, `coverage/check_seams.py`, `breakdown/build_breakdown.py` all exit 0.

## The `?` fault, at stage-5 close

Every card whose row in the breakdown still carries `?` in its `needs` column:

- Stage 2: `test harness 2b H2b-2`, `test harness 2d D7`, `test harness 2a T2A-12` (its `?` is in `checks`, not `needs`).
- Stage 4: `agent library A8`, `agent library A11`.
- Stage 5: `agent library A5`, `agent library A24`, `building blocks E1`, `building blocks E3`, `building blocks L2`, `building blocks S1`, `orchestration O-27`, `substrate tests 1-M6`, `substrate tests 1-X6`, `substrate tests 2-D9`, `substrate tests 2-M2`, `substrate tests 2-R1`, `substrate tests 2-R2`, `substrate tests 2-R6`.

Seventeen cards in all. The scheduler does not block them: `build_breakdown.py:48` drops `?` from the dependency graph. The plan's one sentence on the generative step (master §139: "each is settled when its card is written as a sprint card") names no actor, no stage and no check. `README.md` step 3 never mentions GAPS. Master §9 "How each card is checked" never mentions GAPS. Section 10 reads `needs` and `writes` from the TSV; neither it nor the builder reads `?`.

Five of the seventeen carry `?` as the only `needs` entry: `building blocks E1`, `orchestration O-27`, `substrate tests 2-D9`, `substrate tests 2-M2`, `substrate tests 2-R1`, `substrate tests 2-R6`. For those, the scheduler saw a need-count of zero and placed the card in the first wave of its stage. None has broken a run; the plan has run against its luck.

The count has risen stage over stage. Stage-4 close named two. Stage-5 close names seventeen. 115 cards remain across stages 6 through 10. Nothing in the plan catches a new `?` landing with its card.

## What needs to change

- The author of a `card/<slug>` branch opens `BREAKDOWN-*.tsv` and strikes each `?` in the card's row (as a real card id, or as a struck speculative entry) before the merge. The direction review rejects a merge that leaves `?` behind.
- `build_breakdown.py` refuses a card at its scheduled stage if `?` remains in `needs`. New failing line after line 56, keyed on `stage_of(row) <= active_stage` with `active_stage` read from a file the integrator updates at stage close.
- `README.md` step 3 names GAPS and the card's row as part of "read that card".
- The seventeen already-landed rows get a retrospective fix: open each merge, read the real dependency chain, write it into the row, commit.
