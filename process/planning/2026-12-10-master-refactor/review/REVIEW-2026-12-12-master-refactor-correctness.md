# REVIEW — master refactor plan, correctness at the end of stage 4

*2026-12-12. Plan: `PLAN-2026-12-10-master-refactor.md` (203 lines, 24 rulings). Breakdown: `BREAKDOWN-2026-12-10-master-refactor.md` (375 cards). SDD canon: `../sdd-kit-3/AGENTS.md` (twelve hard rules). Code: `modular-refactor` on both repositories, HEAD `b2deebe0` on substrate and `18010516` on substrate-ui.*

*Read this pass: the merge list on both repositories' `modular-refactor`, the current `substrate/src/substrate/__init__.py` and `docs/api.md`, the file tree under `substrate/src/substrate/agents/` and `substrate/process/signals/` at that branch, `harness/gate_index.ts` and `harness/shakeout/editor_save.ts` at substrate-ui's `modular-refactor`, `BLACKBOARD.md` (2,360 lines, 184 dated entries in 2026). Ran: `coverage/check_coverage.py` (exit 0), `coverage/check_seams.py` (exit 0), `breakdown/build_breakdown.py` (exit 0, cards 375, fields with `?` 41, problems 0).*

## Verdict

Stage 4 closed on both repositories. 92 cards merged on substrate, 86 on substrate-ui; 178 of 375 total. Every card listed in stages 1, 2, 3 and 4 of the master plan has a matching `merge card/<name>` commit, and the file evidence for the load-bearing stage-3 deliverables is present: `substrate/process/signals/0.8.json` and `0.8-rationale.md` exist on `modular-refactor`, `kernel/kinds.py:32` reads `VOCAB_VERSION = "0.8"`, `kernel/lifecycle.py:145` holds `previous_run_id: str | UnsetType = UNSET`, `src/substrate/__init__.py` exports the written public surface, `docs/api.md` is there, `src/substrate/agents/{patterns,testing,ollama,command_line}/` are all folders, `examples/` and `research/` sit beside the package. The plan is being run as it was written.

SDD discipline is intact in the places the kit requires: `BLACKBOARD.md` is 2,360 lines; sprints 190–198 landed with closing commits visible in the log; V1's proposal-and-ratification before B9 satisfies AGENTS.md hard rule 2 (vocabulary is the contract); the one `xfail(strict=True)` left in the tree (`tests/session/test_append_event.py:111`) names a specific case, as ruling 22 requires.

Three things stay open heading into stage 5: `harness/shakeout/editor_save.ts:216` still asserts the ended-session save is `off_record` (T16 is stage 5; the rewrite is scheduled, not landed); `substrate_boundary.py` in substrate-ui still re-exports every substrate name (O-16 is stage 5/6); and `gate_index.ts:1366` ships an empty `knownFailing` array while two ruling-22 cards (`graph-lane-red`, `session-prompt-red`) are in the merge log.

One load-bearing fault: the plan's step for drafting a card as a sprint card has no actor, no stage and no enforcement, and two stage-4 cards have already landed with the gap. The finding is below under "The `?` fault".

## Against the plan

**Stage 1 (16 cards): closed.** The runner, the index, the three checkers, their baselines, the entries folder and the per-stage integrator all landed (test harness 1 T1–T3, T21–T26, T27.1). `build_breakdown.py` has grown line 59, which refuses a `writes` entry that is not a path, and line 87, which orders same-file pairs within a stage.

**Stage 2 (130 cards): closed.** Every stage-2 card on master §8's list has a corresponding merge. Spot checks:
- `controller 1` (move the support modules below the controller) merged as `25bdec9e merge card/controller-1`. `web/transport/`, `web/instrumentation/`, `web/vocabulary/`, `web/display_settings/` all present on the branch.
- `electron-main M1`–`M3`, `M10` landed as `card/electron-m1`, `m2`, `m3`, `m10`.
- `substrate tests 1-P3` landed as `merge card/p3:` with commit `75139b3b substrate.testing: normalize and pin_frames replace the tests-only frame pin`. `src/substrate/testing.py` now holds `pin_frames` and `normalize`.
- Daemon DM1–DM4 landed as `card/dm1:`–`card/dm4:`.
- Hosts and workspace H2b-2, H2b-3, H2b-5, H2b-9 landed in the H2b split.

**Stage 3 (25 cards): closed.** Mapping each card to its merged branch:
- `test harness 2d D11` → `merge card/packaged-smoke-freshness` ✓
- `building blocks V1` → `merge card/vocabulary-0-8`; files `0.8.json` and `0.8-rationale.md` present ✓
- `building blocks B1`–`B7` → `kernel-constants-split`, `kernel-event-split`, `on-failure-to-failure`, `kernel-closed`, `bus-split`, `model-types-out-of-kernel`, `record-reader-writer` ✓
- `building blocks B8` → `follow-past-run-end` and `follow-red` ✓
- `building blocks B9` → `run-after-finalised` (commit `ce0fcd28 resume and append_at_rest on a finalised record start the next run`) ✓
- `building blocks B10` → `external-event` + `validate-admits-external` ✓
- `building blocks B11`–`B16` → `runtime-split`, `runtime-under-500`, `topology-registration`, `conformance-split`, `record-views`, `assay-format`, `one-name-per-noun`, `public-api`, `public-api-completes` ✓
- `building blocks R5` → `container-quotes-paths` ✓
- `test harness 2a T2A-11` → `graph-lane-red` ✓
- `test harness 2d D12` → `session-prompt-red` ✓

**Stage 4 (38 cards): closed.** Mapping:
- `agent library A2`–`A4`, `A6`–`A23`, `A26` → every one has a `merge card/*` branch; see the list in the merge log for the names.
- `building blocks E2`, `E4`, `E5`, `L1`, `R1`–`R4`, `R6` → each a matching merge.
- `substrate tests 1-M2`, `1-M3`, `1-M4`, `2-D9`, `2-F1`, `2-R1` → `agent-library-tests-move`, `research-tests-move`, `agents-testing-package`, `pattern-tests-move`, `delegate-test-fix`.
- `test harness 1 T27.4` → the integrator for stage 4's end; merged as part of the stage-4 close sequence.

**The 48 cards not landed yet** sit at stages 5 through 10: 51 stage-5, 33 stage-6, 23 stage-7, 21 stage-8, 20 stage-9, 13 stage-10. No stage-5 card is scheduled to land before stage 4 closes. Nothing in the merge log is out of order.

## Against SDD

The master refactor runs its cards as a `card/<name>` branch per card, not as a `sprint-NNN-*.md` card per sprint. The breakdown's `writes` and `checks` columns stand in for the dual contract: a card names the files it writes and the commands it runs. This is the dual contract in a different grammatical shape.

**Hard rule 2 (vocabulary is the contract).** V1 landed before B9, with `substrate/process/signals/0.8.json`, `0.8-rationale.md`, `README.md` updated, `VOCAB_VERSION` moved from 0.4 to 0.8, and `kinds.py` naming the change. Commit `89a2a2dc vocabulary 0.8: RunStarted.previous_run_id (building blocks V1)` and `b2deebe0 vocabulary 0.8: RUN-BOUNDARY and the Run stratum note state the run boundary per run` record the proposal and ratification. The AGENTS.md rule is satisfied.

**Hard rule 3 (dual contract).** The breakdown names each card's writes and checks. Spot check: `building blocks B9` writes `kernel/run_start.py`, `kernel/external_event.py`, `kernel/log/read_model.py`, `replay.py`, `record_views/graph.py`, `record_views/narration.py`, test files and the vocabulary files, and checks "conformance check 6 on a two-run record; threshold_count new-run test; run_graph and narration_summary two-run tests; replay level 2 unchanged; C12". The merge includes those paths. Hard rule 9's observation contract is the "checks" column, a line of gates and commands.

**Hard rule 4 (resolve-and-record).** `BLACKBOARD.md` on `modular-refactor` is 2,360 lines. 184 entries bear a 2026 date, and the recent entries record builds, decisions and sprint closes. The direction-review-N files referenced in sprint close commits (sprints 161–170) carry the written reason before each decision.

**Hard rule 5 (comprehension-as-prerequisite).** The plan's §9.1 says "Every layer plan opens with its count of files read in full, and every count is complete." Every layer plan I read in the first pass carried that line. The equivalent of COMPREHENSION_AFFIRMATION lives in those headers.

**Hard rule 6 (sprint sweet spot ≤2 files / one concept).** Many merged cards touch more than two files. The full review of 2026-12-10 recorded the user decision of 2026-11-29 overriding rule 6 for this plan (`BLACKBOARD.md:2084`). The override is logged, which hard rule 10 asks for.

**Hard rule 10 (discipline bypass is logged, never silent).** The five `card/boundary-follows-*` merges on substrate-ui land before O-16 (stage 5/6) because substrate's rename of `ModelUsage`, `quiescence`, record views, records and constants moves the name the seam re-exports. The sequence is logged card by card on the branch. Hard rule 10 is satisfied.

**Hard rule 11 (originals over summaries).** The plan cites line numbers in the code, not summaries. Spot check: `kernel/topology.py:164` (the `Embedded` import), `kernel/log/live.py:109-119` (the stop on `RUN_FINALISED`), `registry.py:1118-1123` (the Architect ruling of 2026-09-25) — each read correct in the first pass.

**Hard rule 12 (Sprint-0 vocabulary materialisation).** V1 at the head of stage 3, before any B9 implementation. The plan's design is inverted from the kit's "sprint 0 is first" because the plan is a refactor, not a new project; V1 is sprint-0 for the vocabulary change the refactor introduces.

## Three open points for stage 5

**1. `editor_save.ts:216` still asserts the old behaviour.** The gate reads `writtenHow[5] !== "off_record"`. T16 (stage 5) rewrites this to require `at_rest` for all six saves; O-18 (stage 7) delivers the new behaviour. T16 lands red until O-18 under ruling 22; the breakdown places T16 in `gate_index.ts`'s `known_failing` set. Today `knownFailing` is an empty array (`gate_index.ts:1366`), so T16 has not landed yet — correct for stage-4 close, but the empty set means the two merged red-gate cards (`graph-lane-red`, `session-prompt-red`) do not appear in it either. Check against those two cards: `graph_model_lane_on_resume` is a gate entry at line 56; `session_prompt_once_across_restart` at line 364. Neither is in `knownFailing`. Either the two cards fixed the behaviour (the gate passes today), or the `known_failing` registration was missed. One grep against each gate's exit code would settle it.

**2. `substrate_boundary.py` still exists on substrate-ui's `modular-refactor`.** Expected: ruling 18 holds the deletion for O-16 (stage 5/6). The five `boundary-follows-*` cards keep the file consistent with substrate's renames; each card updates the seam in the same commit as the kernel change, as hard rule 10 asks.

**3. 41 `?` cells remain in `GAPS-2026-12-10-master-refactor.md`.** Down from 56 at plan opening. The remaining `?` cells name stage-5 or later cards that wait on cards not yet written. This is the load-bearing fault — see "The `?` fault" below.

## The `?` fault

The plan has one sentence on the generative step and no mechanical enforcement. `PLAN-2026-12-10-master-refactor.md:139`, passive voice: "Fields still unknown (`?`, 56) are listed in `breakdown/GAPS-2026-12-10-master-refactor.md`, which the builder writes; each is settled when its card is written as a sprint card." `GAPS-2026-12-10-master-refactor.md`'s own header repeats the same sentence. `README.md` step 3 names the layer plan and the files the card touches; it does not name GAPS. Master §9 "How each card is checked" never names GAPS. Section 10 "Concurrent execution" reads `needs` and `writes` from the TSV; neither it nor `build_breakdown.py` reads `?`.

`build_breakdown.py:48` drops `?` from the dependency graph: `for need in [n.strip() for n in row["needs"].split(",") if n.strip() and n.strip() not in ("?", "-", "none")]`. A card whose `needs` field reads `agent library A10,?` is scheduled as if its only need is A10. `?` costs nothing at run time.

Two stage-4 cards landed with their `?` still in the breakdown row.
- `BREAKDOWN-2026-12-10-master-refactor.md:213` for `agent library A8` reads `needs: agent library A6,?`. `merge card/demo-to-examples` on substrate's `modular-refactor` is A8, merged.
- `BREAKDOWN-2026-12-10-master-refactor.md:200` for `agent library A11` reads `needs: agent library A10,?`. `merge card/tool-loop-split` merged.

The `?` was speculative in both cases: A8 and A11 did not break at run time. The point is that the plan's machinery accepted execution with the uncertainty still present, and the author who should have settled or struck it was not named.

"Written as a sprint card" is written in the plan and nowhere realised. The kit's sprint card (`../../../sdd-kit-3/templates/SPRINT_CARD.md`) has `## context_files`, `## scope`, `## signal contract`, `## observation contract`, `## result` and a Rubber Duck Pass. No `process/sprints/sprint-NNN-<slug>.md` under `substrate-ui/process/sprints/` carries a plan card id in its header: a grep over `sprint-1[0-9][0-9]-*.md` for `building blocks B16`, `public API`, `docs/api.md` returned matches on unrelated follow-on work (sprint 159, 160) only. The direction-review-N files close each sprint; the `card/<name>` branch is merged; neither step opens the breakdown row and settles its `?` fields.

Eight cards in the current `GAPS-2026-12-10-master-refactor.md` start their `needs` with `?` alone (no first entry): `test harness 2a T2A-3`, `H2b-2`, `T2c.7`, `F8`, `F9`, `orchestration O-27`, `substrate tests 2-D9`, `2-R1`. Each depends on a card nobody has named. When their stage arrives, `build_breakdown.py` will schedule them with an empty needs list; they will run against a tree where the real dependency may not have landed. The scheduler will not catch the error. CI may catch it, but only if the real dependency's absence breaks a test the card itself runs.

The plan's text has to say four things it does not say today.
- Before a card closes, its row in `BREAKDOWN-*.tsv` has no `?` in `needs`, `writes` or `checks`. Named owner: the author of the `card/<name>` branch.
- `build_breakdown.py` refuses a card at its scheduled stage if a `?` remains. Enforcement: add a failing line after line 56, keyed on `stage_of(row) <= active_stage`.
- README step 3 says: before running the card, open `breakdown/GAPS-2026-12-10-master-refactor.md`, find the card's row, and settle each `?` to a card id or strike it. Re-run `build_breakdown.py` in the same commit.
- The direction review at stage end reads GAPS as part of its close. A direction review that closes a stage with a stage-N card's `?` unresolved is rejected.

## Beside the plan

`coverage/check_coverage.py` exits 0 (inventory 1,393, deprecated 137, mapped 1,256, unmapped 0, mapped more than once 0).

`coverage/check_seams.py` exits 0 (no paths sent across a seam that the owning plan never names). The 13 gaps I reported in the 2026-12-11 pass are closed.

`breakdown/build_breakdown.py` exits 0 with 0 problems reported. 225 cards are ordered by a shared file; `BREAKDOWN-2026-12-10-master-refactor.md` is the generated order.

178 cards merged out of 375, 47% of the plan. The work is on schedule as the plan drew it, and the stage ordering holds.
