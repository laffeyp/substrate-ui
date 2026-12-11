# REVIEW: master refactor, test harness and tooling plans

*2026-12-10. Adversarial review of `PLAN-2026-12-10-master-refactor-test-harness-part-1.md` against the master plan and the code, with spot checks of parts 2a-2f. Findings are to be verified, analysed and applied under master principle 8, not followed as commands.*

## Verdict

Not ready to execute. The file-by-file mapping of part 1 is accurate: 18 of 22 code claims checked hold exactly. The plan fails at the seams. The card it depends on first (H4) exists in no plan; its card IDs collide with three other plans; it does not implement master ruling 16; and three of its section 3 checks start from baselines that are wrong for the grep as written, so they cannot reach 0 when the plan says they will.

## Findings

**1. The card everything waits on does not exist.** CONFIRMED.
Claim: T4 "Needs part 2's H4 (the library by move) first" (part-1:251); master stage 1 schedules "test harness H1–H4", stage 2 "H5–H8" (master:135-136); parts 2a:161 and 2c:104 also need "H4".
Evidence: a grep for a bold `**H4` card heading over every plan in the folder finds nothing. Part 2's cards are `T2A-*`, `H2b-*`, `T2c.*`, `D*`, `E*`, `F*`. The library move is in fact `H2b-2`/`H2b-3` (2b:123-125).
Wrong: stage 1 and stage 2 schedule cards nobody wrote, and the wave script (master:186) cannot resolve "needs H4".

**2. Card IDs collide across plans.** CONFIRMED.
Part 1 uses T1-T20; substrate's tests also use T1-T19 (master:136, 139 "substrate's tests T19"). Part 2d defines D1-D15, and substrate-tests-part-2 defines D1-D12; master stage 3 says "D11 first" and the defects table cites "D19", "W5, D4" (master:137, 151, 157). Part 2f defines F2, and substrate-tests-part-2 defines F2 too, while master stage 1 cites "F2". Master ruling 18 cites "F9", "F11" with no plan prefix.
Wrong: a "needs" list of bare IDs is ambiguous, and the wave script reads exactly those lists.

**3. Ruling 16 is not implemented, and nothing says so.** CONFIRMED.
Master ruling 16 (master:93) wants one generated file, `harness/library/product_imports.json`, read by dependency-cruiser. No test-harness plan mentions `product_imports`. Part 1 instead hand-writes a regex `pathNot` list in `.dependency-cruiser.cjs` (part-1:233-235) and a separate "allowed list" in prose (part-1:299).
Wrong: this contradicts master section 6 silently. Section 6's own text requires the first card to amend the plan, and no card does.

**4. Check 4's repository-copy baseline is wrong for its grep, so T4 cannot reach 0.** CONFIRMED.
Claim: `grep -rlE '"init", "-q"' harness ... | wc -l` "(39 today)" and "check 4 reaches 0 for that helper in its commit" (part-1:224, 251).
Evidence: over the 107 files of part 1, 39 is right; over `harness` as the command reads, 50 files match. Same pattern for `APP_BOOTED packaged`: 37 in part 1, 43 across `harness`; `async function until`: 32 vs 40; `startsWith("events-")`: 16 vs 18.
Wrong: one T4 commit replaces part 1's copies only; the whole-harness grep stays above 0 until part 2's cards land. Either scope the grep to part 1's files or make the check a stage-end check.

**5. Check 3's flow baseline is wrong.** CONFIRMED.
Claim: `grep -rl "export const flow" harness | grep -v "^harness/flows/"` "(9 files today)" (part-1:222).
Evidence: 14 files today; the extra five (`refused_open`, `refused_turn`, `tool_delegate_many`, `slash_router`, `stream_reconnect`) are mapped by part 2, two of them by card "D2", not T6.
Wrong: T6 alone leaves 5, not 0.

**6. One decision, two homes: the packaged check.** CONFIRMED (plan text).
`run_folder.ts` hides "whether the launch was the packaged build, read from `APP_BOOTED`" (part-1:49); `trace_reading.ts` "gains ... the `APP_BOOTED` read" (part-1:57).
Wrong: principle 3 gives a decision one module. Place it where the trace is read; `run_folder` then holds the folder only.

**7. `id-length` keeps single letters, against master section 1.** CONFIRMED.
Evidence: `eslint.config.mjs:60` allows 21 one-letter names (correct as claimed). T2 keeps `_ x y i j k` (part-1:97, 247).
Wrong: master:12 says "Every name is a full word". Keeping `x`, `i`, `k` may be right, but it is a contradiction of the master plan that section 5 does not list.

**8. `pane_driving` is used but not owned here, and part 2b says the opposite.** CONFIRMED.
Part 1 sends `editor_two_panes.ts:30-46` to `pane_driving` in T4 (part-1:201), but T4's list of modules omits it (part-1:251). Part 2b:3 says part 1's section 1.1 names `launch`, `binding`, `window_reading`, `pane_driving` and others; part 1's 1.1 (part-1:43-55) names none of them, and says part 2 owns them (part-1:39). The module is defined at 2b:24.
Wrong: circular attribution; T4's dependency on H2b's card is not stated.

**9. T16 has no spec for the mark it asserts.** CONFIRMED / INFERRED.
Evidence: `editor_save.ts:205` checks `fileWritten !== 6 || writtenHow[5] !== "off_record"`; `editor_save.ts:184` lists five texts; header at 16-17. Part 1 rewrites line 205 to "require `at_rest` (or the written mark orchestration names)" (part-1:277).
Wrong: the card needs a definition O-18 has not yet given; "or" in a gate spec is no spec. Separately, a red gate landing before O-18 breaks master 9.4 ("every card passes ... the gates") unless the plans name an expected-failure mechanism; none does (INFERRED: no such mechanism found in master or part 1).

**10. No stage is given for T5-T20.** CONFIRMED (plan text).
Master places only part 1's T4 (stage 2) and "the remaining H cards" (stage 10, master:144). T15 needs controller card 9 (stage 8) and daemon D19 (stage 6); T16 must precede O-18 (stage 5); T8 moves 49 editor gates. Part 1 assigns none of these a stage.
Wrong: the wave script cannot place them, and T8 run early contradicts "gates move once" (master:144) if the gate folders later follow product renames.

**11. Shallow and job-cut modules.** CONFIRMED (sizes), INFERRED (judgment).
`pane_count_sweep.ts` is made from 16 lines (`close_and_cancel.ts:599-614`), estimated at 60, writes nothing. `statistics.ts` (noun "Statistic") and `main_process_driving.ts` / `editor_reading.ts` are cut by job ("driving", "reading"), with no owned state. Under principle 3, `pane_count_sweep` with neither state nor a decision beyond a loop should merge into `gate_runner`. `statistics` is defensible as a pure library; `fan_out_timeline.ts` (controller gate folder) is a fixture of one gate and should stay in that gate unless it exceeds 500.

**12. `page_opens_no_event_source` and `page_sends_no_daemon_fetch` are placed in `gates/hosts/`.** INFERRED.
`daemon_events_probe.ts:3` and `daemon_fetch_probe.ts:3` claim the page never opens an EventSource or fetches the daemon. The state under test is the page's transport (controller layer, master:113), not a host's. By what the gate tests, these are controller gates.

**13. Small count errors.** CONFIRMED.
Pixel sampling: "6" copies but seven files listed (part-1:31). Raw `fetch`: "14" claimed (part-1:32, 230); 13 of part 1's files match `\bfetch\(`. Window gates "13 moved" (part-1:79); the mapping has 12 moves plus the `drawing_thread_free` rewrite. Line counts at 100 columns run 0.5-1% over the plan's (for example `close_and_cancel.ts` 971 vs 960, `tools.py` 995 vs 982) by an awk count; non-ASCII characters (⌘, —) likely explain it, and no size verdict changes.

## Claims checked and held

`launch(` in 86 part-1 files; 25 files click menu items; `window.__vm` read in 72; `quit_key.ts:6` and `editor_colours_seen.ts:9` say measurement/capture; `editor_two_panes.ts:114` keeps its folder; `editor_markdown_links.ts:52` reads `process/archive/`; `render_frames.ts:17` reads `../design/`; `esbuild.config.mjs:11,15` builds into the absent `src/` and `app/`; `.dependency-cruiser.cjs:13-42` holds four rules; `fanout_and_polls.ts:5-8` says no in-flight guard; `golden_master.ts:254-257` pins `STREAM_RECONNECTING`; `pool_table.ts:13` imports `PoolStats`; `pool_lanes.ts:25-29` defines `check`; the five oversized files exceed 500 as stated; `request_deadlines.ts` is under 500.

## Not read

Parts 2a-2f were not read in full; only their card headings, scope lines and the rows grepped above. The two SYNTHESIS files, the other layer plans, and substrate's code were not read. Of part 1's 107 source files, only the lines cited above were read. Target modules were checked for size by the plan's estimates, not measured.
