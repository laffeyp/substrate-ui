# DISPOSITION: full review, test harness parts 1 and 2a-2f, Electron main

*2026-12-10. Answers the items the workflow assigned from `REVIEW-2026-12-10-master-refactor-full.md` for the eight plans this fork owns. Paths are relative to `layers/` unless named. Line numbers are those of the edited files. Card rows changed: `breakdown/CHANGES-2026-12-10-master-refactor-harness.tsv`, 24 rows.*

The assigned items do not match the review's numbering one to one. "Finding 3" here is the follow-route needs; "finding 7" is the stage-1 machinery the review raises in findings 1, 5 and 8 and its practice note on `entries/`; "finding 8" is the row checks' paths. Each item was checked against the plans and against `worktrees/modular-refactor/`.

## Finding 3: follow-route needs and card numbers

| Item | Outcome | Evidence | Reason |
|---|---|---|---|
| T15 needs controller 15 | applied | `PLAN-…-test-harness-part-1.md:269, 315`; `PLAN-…-controller.md:399` | Controller card 9 is the seq minter (`controller.md:326`); card 15 is "one Follower, by record root". Prose said card 9; the card list already said 15. |
| E8 needs controller 15 | applied | `part-2e.md:125, 143` | Prose now names daemon DM19 and controller card 15; the stage note says E8 is stage 8 (it said stage 6, which is DM19's stage). |
| F7 needs controller 15 | applied | `part-2f.md:167` | Same as T15. |
| Card 9 in 2c and 2f needs lists | applied | `part-2c.md:105`, `part-2f.md:197` | "card 9's one attach" named the wrong card; now card 15. |
| T20 cites controller card 14 for the polls | applied | `part-1.md:326`; `controller.md:313-324, 390` | Card 14 is the role enum. Card 8 (a dropped pane's timers outlive it) is the close-time stop, and its gates include `gate:fanout`. |
| T20: polls' in-flight guard | request to controller plan | `harness/shakeout/fanout_and_polls.ts:5-8`; `controller.md:83` (`run_listing.ts` names the periods, not the guard) | No controller card adds an in-flight guard to `refreshTasks`, `refreshRuns`, `refreshChildren`. Request: card 8 or a new card states the guard and names `fanout_and_polls` `FANOUT_STAGE=7` as its gate. |
| T20: `loadAssays`, `loadAssayReport` | request to controller plan | `harness/shakeout/controls_load.ts:22-24, 452`; `window-editor.md:366` sends their spec to the controller layer | `grep loadAssay` finds no controller card. Request: a card that deletes them or names their caller. |
| T20: `/api/validate`, `/api/build` 404 | request to daemon plan | `controls_load.ts:476-479`; `grep validate daemon.md` finds only DM3, DM14-16, which are unrelated | Request: a daemon card that routes them, or a window card that drops the Studio's buttons. |
| T2A-12 cites controller card 13 | applied | `part-2a.md:154, 166`; `controller.md:372, 468-491` | Card 13 is the Input's echo. The pool defect's owner is controller card 22 (the four-windows check, stage 2), which runs the gate and decides. |
| "daemon D19" to DM19 everywhere | applied | `part-1.md:269`; `part-2e.md:57, 125, 143`; `part-2f.md:167, 187`; CHANGES row F16 | `daemon.md:293` defines DM19. No bare `D19` remains in the eight plans. |
| D19 in the harness card list | request to integrator of `breakdown/BREAKDOWN-…-harness.tsv` | its row `test harness 2f F16`, checks column | Superseded by the F16 row in CHANGES. |

## Finding 7: stage-1 machinery

| Item | Outcome | Evidence | Reason |
|---|---|---|---|
| `gate_runner.ts`, `gate_index.ts`, `run_gates.ts`, `check_gate_index.py` have no creating card | applied: T21, stage 1 | `part-1.md:103` (section 1.7), `299` | Twelve cards name them as "part 2's" (2a 122, 143; 2b 113; 2c 79, 95, 104; 2d 99, 121, 140; 2e 104, 134; 2f 149, 173, 192), and no part 2 card makes them. The index holds today's paths at stage 1, so T16 (stage 5) and the smallest-test-set script have something to write and read; T9 (stage 10) updates paths after the moves. This also closes review findings 1 (T16's `gate_index.ts` write) and 8. "Part 2's" references in 2a-2f now say "part 1, T21/T22". |
| One path per checker | applied: T22; `scripts/` of substrate-ui | `part-1.md:103-121`; `worktrees/modular-refactor/substrate-ui/scripts/` holds `check_code_unchanged.py`, `check_complexity.py`, `complexity_baseline.json` | The checks and their baselines already live in substrate-ui's `scripts/`; substrate calls them as `../substrate-ui/scripts/`. `check_private_imports.py` goes there too. |
| Plans that name another checker path | request to each plan | below | See "Requests". |
| Parallel-safe suite | applied: T23 | `part-1.md:303`; `harness/shakeout/lib/server.ts:88, 91` (`String(PORT)`); `lib/electron.ts:35-50`; `electron/main.ts:587, 591, 618`; `server.py:171` | Electron main already passes `--port 0`; the launch already has its own user data and home. The gaps are `server.ts`'s fixed port and a trace and run folder per launch. |
| Smallest test set | applied: T24 | `part-1.md` T24; master section 10 | Needs T21's index. |
| Wave script | applied: T25, `breakdown/plan_waves.py` | master section 10 "Waves" | It reads the card lists, so it sits beside `build_breakdown.py`. Its check depends on `writes` holding paths (review finding 5), which is the breakdown owner's work. |
| Per-card entries and integrator | applied: T26 and T27.1-T27.10, under `scripts/baselines/entries/` | review "Correctness by general practice", last bullet; `scripts/complexity_baseline.json` | CI reads these files, so they sit beside the checks. Master section 10 names `process/planning/…/entries/`: request below. T27.n needs only T27.(n-1) in the list; "every card of its stage" is stated in prose, because the builder has no stage-wide need. |

## Finding 8: row checks and command paths

| Item | Outcome | Evidence | Reason |
|---|---|---|---|
| Row checks read `…/reading/` and `…/PLAN-…` at the folder root | applied | check 1 in `part-1.md:242`, `2a:111`, `2b:104`, `2c:72`, `2d:114`, `2e:98`, `2f:142` | The files are in `coverage/reading/` and `layers/`. All seven commands, run from `substrate-ui/`, exit 0: 107, 16, 23, 13, 33, 23, 32 files, 0 unmapped. |
| Electron main check 7 runs `…/check_coverage.py` at the folder root | applied | `electron-main.md:154` | Now `coverage/check_coverage.py`; it exits 0 (inventory 1306, unmapped 0). |
| Part 1 names `part-test-harness-2.txt` | applied | `part-1.md:3` | No such file; part 2 is `-2a.txt` to `-2f.txt`. |

## Electron main section 5 and bare card ids

| Item | Outcome | Evidence | Reason |
|---|---|---|---|
| Item 6, the building-blocks file | applied: struck | `electron-main.md:330`; `building-blocks.md:1, 7, 16` | The file opens with its own title and sections 0 and 1. |
| Item 4, `trace_files.ts` under `gates/daemon/` | applied: settled | `electron-main.md:326`; `part-2f.md:106` | Found stale while checking item 6: part 2f already files it under `gates/electron_main/`. |
| Item 3 cites controller card 13 for `paneLink` | applied | `electron-main.md:324`; `controller.md:162` | `paneLink` stays per pane under cards 19 and 20. |
| Bare `D` ids in 2d prose | applied: `TH2d-D<n>` | `part-2d.md:3` states the rule | Headings keep `D1`-`D15`; the card lists keep `test harness 2d D<n>`. |
| Bare `D` ids in Electron main prose | applied: `EM-D<n>` | `electron-main.md:168` states the rule | Headings keep `D1`-`D6`. Line 323 is left alone: its "D2" quotes the window-editor plan. |

## Requests to other plans

1. **Window-editor plan**, checks 7-9 (`window-editor.md:463, 469, 473`): `tools/check_names.py` and `tools/check_file_size.py` become `scripts/check_names.py` and `scripts/check_file_size.py`. No `tools/` folder exists in substrate-ui.
2. **Orchestration plan**, check 2 (`orchestration.md:270`): `python ../scripts/check_file_size.py orchestration` becomes `uv run python ../substrate-ui/scripts/check_file_size.py src/substrate/orchestration`, the form `building-blocks.md:332` uses.
3. **Master plan**, section 7: name `substrate-ui/scripts/check_private_imports.py`, the repository included.
4. **Master plan**, section 10: per-card entries go under `substrate-ui/scripts/baselines/entries/<card>.json`, not `process/planning/…/entries/`; cite test harness 1 T21-T27 as the stage-1 cards; stage table row 1 adds T21-T26.
5. **Controller plan**: an in-flight guard card for the three polls, gated by `fanout_and_polls`; a card for `loadAssays` and `loadAssayReport`.
6. **Daemon plan**: a card for `/api/validate` and `/api/build`.
7. **Breakdown owner**: fold `CHANGES-…-harness.tsv` into `BREAKDOWN-…-harness.tsv`; finding 5's path check makes T25's gate meaningful.
