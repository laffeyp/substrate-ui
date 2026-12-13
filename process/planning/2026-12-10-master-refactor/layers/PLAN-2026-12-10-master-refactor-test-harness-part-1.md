# PLAN: the master refactor, test harness and tooling, part 1 of 2

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md`, bound by its goal, principles, nouns and the rulings of its section 6. Scope: the 107 files of `../coverage/reading/part-test-harness-1.txt`. Part 2 (`../coverage/reading/part-test-harness-2a.txt` to `-2f.txt`, six plans, `-part-2a.md` to `-part-2f.md`) holds `harness/shakeout/lib/`, `run.ts`, the gates from `first_run_footer.ts` on, the probes, `scripts/` and `vite.config.ts`; its fork maps those. `PLAN-2026-12-10-master-refactor-test-harness.md` was read as a draft to check; where this part differs from it, the difference is named with line evidence.*

**Read in full: 107 of 107 files.** Every file was read with `Read`, start to end; `close_and_cancel.ts`, `connection_baselines.ts`, `controls_load.ts`, `drawing_thread_free.ts` and `fanout_and_polls.ts` with `allow_large`. Also read in full: the master plan (155 lines) and the draft (452 lines, in two reads). Facts outside the 107 files were taken by command only: `package.json`'s scripts (which file each script runs), the existence of `src/`, `app/`, `../design/` and `process/archive/RUNBOOK-2026-11-12-project-r10.md`, and `grep` counts across the 107 files. Line counts "at 100 columns" count each line as `max(1, ceil(columns / 100))`.

## 0. What the 107 files are, read whole

The draft calls every file under `shakeout/` a gate on one skeleton. The full read finds four kinds, and the kind decides the home:

- **Gates, 79 files: 76 that launch Electron and 3 Node tests.** 86 files of this part call `electron.launch(`; less the 3 flows, the 6 measurements that launch and `pixel/capture.ts`, 76 are gates. Of the 76, 64 are in `gates:electron`; 9 have a script of their own (`gate:close-cancel`, `gate:budget`, `gate:controls-load`, `gate:daemon-events`, `gate:daemon-fetch`, `gate:fanout`, `gate:drawing-free`, `golden-master`, and `gate:baselines` for a measurement); `attachments_by_reference_live.ts` is in none.
- **Flows, 9 files.** `attach_existing`, `bundle_picked`, `chat_one_turn`, `cli_discovery`, `cli_version_picker`, `cold_boot`, `electron_deeplink`, `electron_menu`, `electron_smoke` each `export const flow: Flow` with `declared` tags and a `run()` returning `{ emitted, defects }` (for example `attach_existing.ts:15-93`, `electron_smoke.ts:14-58`). They launch nothing of their own except the three `electron_*` ones, never call `process.exit`, and are run by `run.ts` (part 2). The draft maps all nine as "on the gate runner (card H6)" (draft lines 144, 147, 148, 150, 152, 154, 218, 219, 221): a flow has no gate skeleton to replace.
- **Measurements, 7 files.** `quit_key.ts` says "A measurement, not a gate" (line 6); `editor_colours_seen.ts` "A capture: it prints, it asserts nothing" (line 9); `editor_open_frames.ts` "A capture, not a gate" (line 8); `connection_baselines.ts` reports medians and p90s and fails only when a run gave no result (lines 3-4, 546); `measure_window.ts` (line 6), `replay_memory.ts` (line 14) and `pool_table.ts` print numbers. The draft maps `quit_key.ts` to `gates/electron_main/` (line 136), `connection_baselines.ts` to `gates/hosts/` (line 155), and the two captures to `gates/editor/` (lines 173, 201).
- **Node tests, 3 files.** `pool_lanes.ts`, `request_deadlines.ts`, `search_worker_stall.ts` run window-host and service-host modules in Node with stub daemons, no Electron (`pool_lanes.ts:5`, `request_deadlines.ts:6`, `search_worker_stall.ts:9`), under `test:pool-lanes`, `test:request-deadlines`, `test:search-worker-stall`. They import product modules deeply: `electron/window_host/main`, `electron/window_host/requests`, `electron/service_host/files`, `electron/service_host/search`, `web/vm/electron_client`, `web/vm/route_family`, `web/vm/window_link`.

**One body, written forty times.** Across the 107 files the same helpers are written again in each gate, which the draft's library (draft section 1.1) does not name:

| Helper | Files that write their own copy | Example |
|---|---|---|
| a scratch git repository: `git(repo, "init", "-q", "-b", "main")`, user, add, commit | 39 | `editor_chips.ts:40-45`, `editor_find.ts:56-60` |
| `async function until<T>(win, what, read, ok, ms)` polling on `settled` | 32 | `editor_bytes.ts:30-36`, `editor_search.ts:40-46` |
| the `APP_BOOTED` packaged check read from `main.jsonl` | 37 | `editor_centre.ts:138-139`, `editor_undo.ts:95-96` |
| the screenshots folder `runs/packaged/sprint-N-<stamp>-<source|packaged>` | 46 | `editor_tree.ts:151-154` |
| a session record's `events-*.jsonl` read from disk | 16 | `attachments_by_reference_live.ts:24-25`, `editor_follow.ts:138` |
| a menu item clicked in main (`getMenuItemById(...).click()`) | 25 | `editor_save.ts:46`, `assay_page.ts:14-20` |
| `breaksOf` and `judgeBreaks` over `INVARIANT_BROKEN` in `main.jsonl` | 4 in this part (`close_and_cancel.ts:579-597`, `controls_load.ts:641-666`, `drawing_thread_free.ts:597-626`, `fanout_and_polls.ts:426-451`); 3 more in part 2 | |
| `runAt` and `smallestFailing`, the PANES sweep | 2 (`close_and_cancel.ts:599-614`, `controls_load.ts:670-685`) | |
| median, p90, nearest-rank, least-squares slope | 5 (`measure_window.ts:68-79`, `connection_baselines.ts:60-66`, `drawing_thread_free.ts:105-113`, `search_worker_stall.ts:345`, `fanout_and_polls.ts:196`) | |
| the long Claude Code record built in a first launch | 2 here (`connection_baselines.ts:263-297`, `drawing_thread_free.ts:119-173`), a third in part 2 (`long_session_open.ts`, named by `drawing_thread_free.ts:10-11`) | |
| the `/language` record sized by calibration (`prose`, `largeSession`) | 1 here (`close_and_cancel.ts:122-176`), copied from `language_load.ts` ("the sizing is written again here", `close_and_cancel.ts:19-20`) | |
| pixel sampling of a box, a divider line, an accent count | 7 (`editor_centre.ts:42-54`, `editor_folds.ts:27-36`, `editor_layout.ts:37-44`, `editor_resize.ts:39-58`, `editor_ground.ts:44-51`, `editor_groups.ts:73-86`, `editor_markdown_links.ts:99-105`) | |
| a raw `fetch` to the daemon from the gate's process | 13 (`measure_window.ts:95`, `escape_interrupts_queued.ts:50`, `editor_follow_per_pane.ts:27-37`, `cli_discovery.ts:32`) | |
| the multi-pane steps `firstTurn`, `openEditor`, `leaveEditor` | 1 copy outside `lib/multipane.ts` (`editor_two_panes.ts:30-46`) | |

**Page globals read directly.** 72 files read `window.__vm`, 12 `window.__vmSignals`, 9 `globalThis.__substrateEditor`, 2 `window.__vmTape` (`delegate_pane.ts:55`, `fanout_and_polls.ts:105`); one each `__substrateFind` (`editor_find.ts:156`), `__substrateStream` (`fault_signals.ts:113`), `__routeDeadlines` (`close_and_cancel.ts:435`), `__windowLinkObserver` (`request_deadlines.ts:267`). The draft names `__vm` and `__vmSignals` only (draft line 446).

## 1. The target this part feeds

Every module below is under 500 lines at 100 columns; numbers are estimates from the current text, and `scripts/check_file_size.py` (part 1, T22) decides. "Library" modules are added to part 2's `harness/library/`; part 2 owns their definitions, and this part names what its files put there.

### 1.1 Library modules made from this part's copies

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `harness/library/scratch_repository.ts` | Scratch repository | how a gate's git repository is made: init on a named branch, the gate's user, files written, one commit, files left uncommitted after it | the repository folders it makes, removed at exit | `scratch_folders`, node | 90 |
| `harness/library/record_reading.ts` | Record (on disk) | how a session's frames are read from `events-*.jsonl` in order, and the lookups gates make of them (a call's result, the turn's `Returned`, a path relative to the workspace) | none | node | 110 |
| `harness/library/editor_reading.ts` | View (the editor's) | how a gate reads the editor without eval helpers: the code's lines through the shadow root, tree rows, tabs, the status line, INFO rows, hunk cards, chips, the editor's snapshot | none | `window_reading`, playwright types | 220 |
| `harness/library/main_process_driving.ts` | Main process | the steps a gate takes in main: a menu item by id, the window's content size, the stubbed `dialog` and `shell.openExternal`, a second window by File > New Window | none | playwright types | 120 |
| `harness/library/run_folder.ts` | Run folder | where a gate's screenshots go and how the folder is named; the `source` or `packaged` suffix is passed in, read by its caller from `trace_reading` | the run folder | node | 50 |
| `harness/library/statistics.ts` | Statistic | median, p90 by nearest rank, the distribution line, least-squares slope | none | none | 60 |
| `harness/library/pane_count_sweep.ts` | Sweep | running a gate again in a child process at each PANES and naming the smallest that fails | none | node | 60 |
| `harness/library/long_record_build.ts` | Fixture (long record) | building the long Claude Code record in a first launch and describing it (envelopes, chunks, last seq, hot segment) | the kept launch folder | `long_session_fixture`, `launch`, `daemon_client`, `trace_reading` | 140 |
| `harness/library/language_record_sizing.ts` | Fixture (sized record) | seeded prose and the calibration that sizes a record so `/language` takes a target time | the calibration and large sessions | `daemon_client` | 90 |
| `harness/library/planted_host.ts` | Plant | a scratch copy of `dist-main/` with one edit made at named points, refusing when the edit points moved | the scratch app folder | `scratch_folders`, node | 70 |
| `harness/library/frame_sampler.ts` | Sampler | the page-side samplers: frame gaps by animation frame, keypress-to-draw, long tasks, synthetic stream frames into a pane | the page's `__df` and `__vf` objects | playwright types | 190 |

Added to part 2's modules: `trace_reading.ts` gains `invariantBreaks(state)` (the four `breaksOf` copies) and the `APP_BOOTED` read; `window_reading.ts` gains `untilSettled` (the 32 `until` copies) and is the one reader of `__vmTape`, `__substrateEditor`, `__substrateFind`, `__substrateStream`, `__routeDeadlines`, `__windowLinkObserver`; `step_verdicts.ts` gains `printVerdicts`, `byRoute` and `printFailure` (written in `close_and_cancel.ts:536-562`, `controls_load.ts:598-627`, `fanout_and_polls.ts:396-467`); `daemon_client.ts` absorbs the 13 raw `fetch` callers. Whether a launch was the packaged build is decided in `trace_reading` alone, where `main.jsonl` is read; `run_folder` holds the folder only.

### 1.2 Pixel comparison: `harness/pixel/`

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `pixel/png.ts` | PNG | decoding and encoding Playwright's PNGs with zlib only | none | node | 103 |
| `pixel/colour_difference.ts` | Colour difference | sRGB to L*a*b* and CIEDE2000 | none | none | 41 |
| `pixel/volatile_text.ts` | Volatile text | which text changes between runs and its fixed stand-ins | the page's text nodes | none | 57 |
| `pixel/screenshot_colours.ts` (new) | Colour sample | reading colours out of a screenshot: a box's average, its inked core, a divider line's positions, an accent count | none | `png` | 120 |
| `pixel/screen_capture.ts` | Capture | the 14 screens at two sizes, and the retake when text changes under a shot | `captures/pixel/<label>/` | `library/launch`, `library/binding`, `library/window_reading`, `volatile_text` | 182 |
| `pixel/screen_comparison.ts` | Comparison | zero differing pixels at threshold 0.1 | `captures/pixel/<candidate>/diff/` | `png`, pixelmatch | 58 |

### 1.3 Flows: `harness/flows/` (new folder)

Nine flows, each a `Flow` with declared tags, run by `run_flows.ts` (part 2). A flow may import `harness/library/`, `web/vm/session_controller.ts` and the controller's client types; it never calls `process.exit`. 760 lines in all; the largest, `command_line_version_picker.ts`, is 165.

### 1.4 Gates: `harness/gates/<layer>/`

| Folder | Gates from this part | Helpers kept in the folder |
|---|---|---|
| `gates/editor/` | 49 | none |
| `gates/window/` | 14 (12 moved; `drawing_thread_free.ts` split in two) | none |
| `gates/hosts/` | 9 (6 sources; `close_and_cancel` and `controls_load` split in two each; `search_worker_pool.ts` split off) | `held_request_rig.ts` (~150), `request_rows.ts` (~240), `service_host_thread.ts` (~150) |
| `gates/controller/` | 6 (`page_opens_no_event_source`, `page_sends_no_daemon_fetch` among them) | `fan_out_timeline.ts` (~170) |
| `gates/electron_main/` | 3 | none |
| `gates/orchestration/` | 2 | none |

A helper in a gate folder is imported by gates of that folder only (rule `gate-imports-own-folder-only`); it moves to `library/` the day a second folder needs it.

**Where a gate stands before stage 10.** The `gates/<layer>/` folders are made by the move cards of stage 10 (T8, part 2's folder moves, E1), and gates move once. A card of stages 1 to 9 that rewrites a gate edits it at today's path (`harness/shakeout/<name>.ts`, or `harness/<name>.ts` for the few gates at the top today, such as `search_worker_stall.ts`, `window_host_requests.ts`, `golden_master.ts`), under today's name. A file such a card splits off takes its target name and sits beside the file it came from. The stage-10 move carries the edit, renames included, and is checked as a move. T21's index holds every gate at its path of the day, and each card that adds or splits a gate updates its entry in the same commit. The alternative, making the folders in stage 2, was not taken: it would move half the gates twice.

The files split off before stage 10 and the path each holds until its move: `harness/shakeout/close_and_cancel_pane.ts`, `harness/shakeout/close_and_cancel_window.ts`, `harness/shakeout/held_request_rig.ts`, `harness/shakeout/request_rows.ts`, `harness/shakeout/controls_load_bars.ts`, `harness/shakeout/controls_load_pages.ts`, `harness/shakeout/drawing_thread_free_views.ts`, `harness/shakeout/fan_out_timeline.ts` (T11); `harness/service_host_thread.ts`, `harness/search_worker_pool.ts` (T10); `harness/shakeout/startup_health_probe.ts`, `harness/shakeout/navigation_filter_and_content_policy.ts`, `harness/shakeout/window_boot_measure.ts`, `harness/shakeout/four_windows_report.ts` (part 2a); `harness/shakeout/multiple_pane_steps.ts`, `harness/shakeout/language_request_reading.ts`, `harness/shakeout/prompt_after_change.py` (part 2b); `harness/shakeout/main_free_probes.ts` (part 2c); `harness/shakeout/tool_output_session.ts`, `harness/shakeout/stream_resume_daemon.ts`, `harness/shakeout/stream_resume_controller.ts` (part 2e); `harness/window_host_connection_reuse.ts`, `harness/daemon_requests_rig.ts`, `harness/shakeout/host_isolation_trace.ts`, `harness/shakeout/write_rate_report.ts` (part 2f).

### 1.5 Measurements: `harness/measurements/`

`measure_window.ts`, `pool_table.ts`, `replay_memory.ts`, `quit_key_latency.ts`, `editor_colours_seen.ts`, `editor_open_frames.ts`, and `connection_baselines.ts` split into `connection_baselines.ts` (the driver and report, ~210), `baseline_quit_run.ts` (~260) and `baseline_long_record_open.ts` (~230). Each prints and exits 0 unless the run itself failed; none is in a gate set. They import `harness/library/` and `harness/pixel/` only, except `pool_table.ts`, which reads the `PoolStats` type of `electron/window_host/requests.ts` (line 13).

### 1.6 Tooling and configuration

| Path | Noun | Decision hidden | State | May import | Lines |
|---|---|---|---|---|---|
| `scripts/render_design_frames.ts` | Design frame | which design-sheet card is a frame and how it is shot at device scale 1 | `runs/design/sheet-v11/` | playwright | 60 |
| `.dependency-cruiser.cjs` | Import contract (TypeScript) | the layer rules and the harness rules of section 3; the allowed product modules it reads from `harness/library/product_imports.json` (master ruling 16) | none | none | 140 |
| `harness/library/product_imports.json` (generated) | Product import list | which product modules harness code may import, one list for gates, flows, Node tests and measurements (master ruling 16) | the list | none | generated |
| `eslint.config.mjs` | Lint contract | `max-len` 100, `id-length` with exception `_` only (master section 1: every name is a full word), complexity 10, the envelope-kind ban, the one door to the daemon | none | none | 110 |
| `harness/fixtures/code/{aws4.js,bytes.ts,models.py,tools.py}` | Corpus | none: frozen inputs the editor gates open | none | none | excluded from size and name checks |

**Module count for this part:** 11 library modules, 6 pixel modules, 4 gate-folder helpers, 1 script, 2 configuration files: 24 shared modules. Beside them: 83 gates (74 moved whole, 9 made by splitting 5), 9 flows, 9 measurements (7 moved, 2 made by splitting one), 3 fixtures. `esbuild.config.mjs` is deleted.

### 1.7 Stage-1 machinery: the runner, the index, the checks, the parallel suite

Master section 10 makes these stage-1 work, and twelve cards across the harness parts name them (`gate_runner`, `gate_index.ts`, `run_gates.ts`, `check_gate_index.py`). No card created them before; T21 to T27 do, in stage 1. Each checker has one path, in `substrate-ui/scripts/`, beside `check_code_unchanged.py` and `check_complexity.py`, whose baseline already lives in `scripts/` (`complexity_baseline.json`). substrate runs them as `../substrate-ui/scripts/<name>.py`, as the building-blocks plan already does for `check_file_size.py`. A baseline is read by CI, so it sits beside the check that reads it (`scripts/baselines/`), not in the planning folder.

| Path | Noun | Decision hidden | State | May import | Lines |
|---|---|---|---|---|---|
| `harness/library/gate_runner.ts` | Gate runner | one gate's life: launch, try, verdict, close, cleanup, exit code; a Node-test form for the in-process tests | none | `launch`, `step_verdicts`, node | 120 |
| `harness/gate_index.ts` | Gate index | each gate, flow and measurement: its path, its sets, the modules it drives (read from its header) | the index | none | generated |
| `harness/run_gates.ts` | Set runner | which gates a set holds, run one at a time or in parallel, and the summary | none | `gate_index`, node | 120 |
| `scripts/check_gate_index.py` | Index check | every gate file (listed by `git ls-files`, not by walking the tree) has one index entry and every entry one file; every `known_failing` entry names its expiry card | none | stdlib | 120 |
| `scripts/check_file_size.py` | Size check | 500 lines at 100 columns, baseline that only shrinks | none | stdlib | 120 |
| `scripts/check_names.py` | Name check | full-word names, `--retired` word lists, baseline that only shrinks | none | stdlib, `ast` | 200 |
| `scripts/check_private_imports.py` | Private-import check | no import of a `_name` across a package (master section 7) | none | stdlib, `ast` | 120 |
| `scripts/baselines/file_size.json`, `scripts/baselines/names.json`, `scripts/baselines/private_imports.json` | Baselines | today's exceptions, keyed by path | the baselines | none | generated |
| `scripts/baselines/entries/` | Per-card entries | one file per card (`<card>.json`) for the shared files: baselines, `package.json` scripts, import contracts, home registry | the entries | none | generated |
| `scripts/fold_entries.py` | Entry fold | folds `entries/` into the shared files and empties it; the checks read the shared file plus every entry | none | stdlib | 120 |
| `scripts/smallest_test_set.ts` | Test selection | from the files a card changed, through dependency-cruiser's import graph and the index's driven modules, to the gates and specs that reach them | none | `dependency-cruiser`, `gate_index`, node | 150 |
| `process/planning/2026-12-10-master-refactor/breakdown/plan_waves.py` | Wave plan | which cards of a stage share no need and no written path; it reads the four card lists, as `build_breakdown.py` beside it does | none | stdlib | 150 |
| `package.json` | Script table | the `gates:*` scripts call `run_gates.ts --set`; `check:*` scripts call the checkers | none | none | existing |
| `WORKING_AGREEMENT.md` | Home registry | which file owns which type; the integrator folds per-card entries into it | the registry | none | existing |

## 2. The mapping

One row per file of `../coverage/reading/part-test-harness-1.txt`, 107 rows, paths as listed. Targets are relative to `substrate-ui/`. "Move" is checked as a move: the body unchanged but for imports, the gate skeleton (card T8) and the helpers card T4 replaces, each excluded by the card's stated diff. "Rewrite" names its card.

| Path | Goes to | Action | Reason |
|---|---|---|---|
| `substrate-ui/.dependency-cruiser.cjs` | `.dependency-cruiser.cjs` | rewrite (T2) | four rules today (lines 13-42); gains the harness rules of section 3 and reads the product list from `harness/library/product_imports.json` (ruling 16) |
| `substrate-ui/esbuild.config.mjs` | (none) | delete (T3) | builds `src/render/App.tsx` into `app/build.js` (lines 11, 15); neither folder exists and no script names the file |
| `substrate-ui/eslint.config.mjs` | `eslint.config.mjs` | rewrite (T2) | `id-length` allows 21 one-letter names (line 60); gains `max-len` 100; its sprint-history comments (lines 3-18, 25-34, 37, 46, 49, 63-69, 74, 78, 85, 98-100, 113) state what the configuration does instead |
| `substrate-ui/harness/design/render_frames.ts` | `scripts/render_design_frames.ts` | move (T3) | a design tool, not a test; its input `../design/received/handoff 5/...` (line 17) lies outside the repository and is absent from this worktree (defect card T17) |
| `substrate-ui/harness/fixtures/code/aws4.js` | `harness/fixtures/code/aws4.js` | stays | corpus input, npm `aws4` under MIT (`harness/fixtures/code/README.md:13`), opened by `editor_colours_seen.ts:21`'s `FILES`; data, 383 lines, excluded from size and name checks with the rest of `harness/fixtures/code/` (master ruling 15). Added after the full review: absent from `part-test-harness-1.txt` |
| `substrate-ui/harness/fixtures/code/bytes.ts` | `harness/fixtures/code/bytes.ts` | stays | corpus input (`editor_colours_seen.ts:21`, `editor_two_panes.ts:19`); data |
| `substrate-ui/harness/fixtures/code/models.py` | `harness/fixtures/code/models.py` | stays | corpus input, 817 lines at 100 columns (`editor_selection_matches.ts:88`); data |
| `substrate-ui/harness/fixtures/code/tools.py` | `harness/fixtures/code/tools.py` | stays | corpus input, 982 lines at 100 columns (`editor_colours_seen.ts:62`); data |
| `substrate-ui/harness/golden_master.ts` | `harness/gates/controller/golden_master.ts` | move (T8) | the envelopes a pane's client hands the controller, against a capture (lines 5-12); its captures pin `streamRecordByPath` ending in `STREAM_RECONNECTING` (lines 254-256), so card T15 re-captures it |
| `substrate-ui/harness/measure_window.ts` | `harness/measurements/measure_window.ts` | move (T7) | "A measurement, not a gate" (line 6); `stats` and `slope` (68-79) go to `statistics.ts` (T4) |
| `substrate-ui/harness/pixel/capture.ts` | `harness/pixel/screen_capture.ts` | move (T5) | the 14 screens and two sizes (lines 23-28) |
| `substrate-ui/harness/pixel/ciede2000.ts` | `harness/pixel/colour_difference.ts` | move (T5) | the formula, named for what it computes; one importer, `editor_highlight_seen.ts:21` |
| `substrate-ui/harness/pixel/diff.ts` | `harness/pixel/screen_comparison.ts` | move (T5) | compares two capture folders (lines 5-10) |
| `substrate-ui/harness/pixel/masks.ts` | `harness/pixel/volatile_text.ts` | move (T5) | the text that changes between runs and its stand-ins (lines 15-40) |
| `substrate-ui/harness/pixel/png.ts` | `harness/pixel/png.ts` | stays | PNG decode and encode |
| `substrate-ui/harness/pool_lanes.ts` | `harness/gates/hosts/pool_lanes.ts` | move (T8) | a Node test of `electron/window_host/requests.ts` (lines 5-14); its `check` and exit protocol (25-29, 171) take `node_test_runner` (T8) |
| `substrate-ui/harness/pool_table.ts` | `harness/measurements/pool_table.ts` | move (T7) | prints a table (lines 3-9) |
| `substrate-ui/harness/quit_key.ts` | `harness/measurements/quit_key_latency.ts` | move (T7) | "A measurement, not a gate" (line 6); its own trace read (27-38) goes to `trace_reading` |
| `substrate-ui/harness/replay_memory.ts` | `harness/measurements/replay_memory.ts` | move (T7) | "A measurement, not a gate" (line 14) |
| `substrate-ui/harness/request_deadlines.ts` | `harness/gates/hosts/request_deadlines.ts` | move (T8) | a Node test of the window host's deadlines and cancels (lines 9-22); 469 lines at 100 columns |
| `substrate-ui/harness/search_worker_stall.ts` | `harness/gates/hosts/search_worker_stall.ts` (lines 1-38, 160-341, 411-430); `harness/gates/hosts/service_host_thread.ts` (39-158); `harness/gates/hosts/search_worker_pool.ts` (343-409) | rewrite (T10) | 541 lines at 100 columns; the host thread and `WindowLink` are a fixture, cases D1-D3 a second test |
| `substrate-ui/harness/shakeout/action_signals.ts` | `harness/gates/window/action_signals.ts` | move (T8) | the window's action tags (lines 3-24) |
| `substrate-ui/harness/shakeout/activity_clock.ts` | `harness/gates/window/activity_clock.ts` | move (T8) | the activity line's clock (lines 3-14) |
| `substrate-ui/harness/shakeout/app_view_delegate_lane.ts` | `harness/gates/window/graph_application_level_delegate_lane.ts` | move (T8) | the graph's "app" level keeps the delegate lane (lines 3-4); "app" is not a word |
| `substrate-ui/harness/shakeout/assay_page.ts` | `harness/gates/window/assay_page.ts` | move (T8) | the assay page and its openers |
| `substrate-ui/harness/shakeout/attach_existing.ts` | `harness/flows/attach_existing.ts` | move (T6) | a flow (lines 15-93), not a gate |
| `substrate-ui/harness/shakeout/attachments_by_reference_live.ts` | `harness/gates/orchestration/attachments_by_reference_live.ts` | move (T8) | the 64 KB by-reference rule and `TURN_ACCEPTED` (lines 3-10); live roster; in no script, entered in the `live` set |
| `substrate-ui/harness/shakeout/both_session_shapes.ts` | `harness/gates/controller/both_session_shapes.ts` | move (T8) | the controller's View of records before and after vocabulary v0.3 (lines 3-16) |
| `substrate-ui/harness/shakeout/bundle_picked.ts` | `harness/flows/bundle_picked.ts` | move (T6) | a flow (lines 13-53) |
| `substrate-ui/harness/shakeout/chat_one_turn.ts` | `harness/flows/chat_one_turn.ts` | move (T6) | a flow (lines 16-95) |
| `substrate-ui/harness/shakeout/choose_folder_starts_session.ts` | `harness/gates/window/choose_folder_starts_session.ts` | move (T8) | the picker's folder chooser (lines 3-12) |
| `substrate-ui/harness/shakeout/cli_discovery.ts` | `harness/flows/command_line_discovery.ts` | move (T6) | a flow (lines 24-113); "cli" is not a word; its two `fetch` calls (32, 47) go to `daemon_client` (T4) |
| `substrate-ui/harness/shakeout/cli_login_signals.ts` | `harness/gates/window/command_line_sign_in_signals.ts` | move (T8) | the sign-in card's tags (lines 3-15) |
| `substrate-ui/harness/shakeout/cli_version_picker.ts` | `harness/flows/command_line_version_picker.ts` | move (T6) | a flow (lines 27-165); its `streamRecord` with its own end rule (117-130) changes in T15 |
| `substrate-ui/harness/shakeout/close_and_cancel.ts` | `harness/gates/hosts/close_and_cancel_pane.ts` (lines 369-457, 484-501); `harness/gates/hosts/close_and_cancel_window.ts` (272-367); `harness/gates/hosts/held_request_rig.ts` (92-121, 178-270, 505-534); `library/language_record_sizing.ts` (122-176); `library/planted_host.ts` (459-482); `library/trace_reading.ts` (579-597); `library/pane_count_sweep.ts` (599-614); `library/step_verdicts.ts` (536-562); header (1-78) split between the two gates | rewrite (T11) | 960 lines at 100 columns; parts 1-2 (pane close, deadline) and parts 3-4 (reload, window close) are two claims |
| `substrate-ui/harness/shakeout/cold_boot.ts` | `harness/flows/cold_boot.ts` | move (T6) | a flow (lines 11-56) |
| `substrate-ui/harness/shakeout/connection_baselines.ts` | `harness/measurements/connection_baselines.ts` (1-56, 470-560); `harness/measurements/baseline_quit_run.ts` (68-258); `harness/measurements/baseline_long_record_open.ts` (299-468); `library/long_record_build.ts` (262-297); `library/statistics.ts` (58-66) | rewrite (T12) | 721 lines at 100 columns; a measurement of three baselines (lines 3-30) |
| `substrate-ui/harness/shakeout/connection_budget.ts` | `harness/gates/hosts/connection_budget.ts` | move (T8) | the pool under six streams (lines 3-42); 208 lines |
| `substrate-ui/harness/shakeout/controls_load.ts` | `harness/gates/hosts/controls_load_bars.ts` (302-394, 515-536); `harness/gates/hosts/controls_load_pages.ts` (396-513); `harness/gates/hosts/request_rows.ts` (76-300, 538-605); `library/trace_reading.ts` (641-666); `library/pane_count_sweep.ts` (670-685); `library/step_verdicts.ts` (607-639) | rewrite (T11) | 966 lines at 100 columns; rows from the bars and rows from the pages are two claims on one rig |
| `substrate-ui/harness/shakeout/controls_mid_session.ts` | `harness/gates/orchestration/controls_mid_session.ts` | move (T8) | `SessionChanged` recorded and the next prompt carries the text (lines 3-11) |
| `substrate-ui/harness/shakeout/copy_key.ts` | `harness/gates/window/copy_key.ts` | move (T8) | ⌘C and Ctrl+C routing (lines 3-16) |
| `substrate-ui/harness/shakeout/csp_holds.ts` | `harness/gates/electron_main/csp_holds.ts` | move (T8) | the page's policy and the five governed calls refused (lines 10-21) |
| `substrate-ui/harness/shakeout/daemon_events_probe.ts` | `harness/gates/controller/page_opens_no_event_source.ts` | move (T8) | the claim is the name (line 3): the page's transport, which is the controller's (master section 7), not a host's; a probe that exits 0 or 1 is a gate |
| `substrate-ui/harness/shakeout/daemon_fetch_probe.ts` | `harness/gates/controller/page_sends_no_daemon_fetch.ts` | move (T8) | the claim is the name (line 3): the page's transport, the controller's |
| `substrate-ui/harness/shakeout/delegate_pane.ts` | `harness/gates/window/delegate_pane.ts` | move (T8) | a delegate child opens a pane (lines 3-12) |
| `substrate-ui/harness/shakeout/dialogs.ts` | `harness/gates/window/dialogs.ts` | move (T8) | settings and end-session dialogs |
| `substrate-ui/harness/shakeout/drawing_thread_free.ts` | `harness/gates/window/drawing_thread_free.ts` (1-101, 218-247, 342-596, 628-697); `harness/gates/window/drawing_thread_free_views.ts` (249-340); `library/frame_sampler.ts` (175-216, 252-286); `library/long_record_build.ts` (115-173); `library/statistics.ts` (103-113); `library/trace_reading.ts` (597-614) | rewrite (T11) | 885 lines at 100 columns; the page's drawing thread under the fold, and the views phase of sprint 724 (44-48), are two claims |
| `substrate-ui/harness/shakeout/driver_chip_on_resume.ts` | `harness/gates/window/driver_chip_on_resume.ts` | move (T8) | the top bar's chip on a resumed session |
| `substrate-ui/harness/shakeout/editor_any_size.ts` | `harness/gates/editor/editor_any_size.ts` | move (T8) | the editor at any file size |
| `substrate-ui/harness/shakeout/editor_base_colours.ts` | `harness/gates/editor/editor_base_colours.ts` | move (T8) | the text colour with no base commit |
| `substrate-ui/harness/shakeout/editor_bytes.ts` | `harness/gates/editor/editor_bytes.ts` | move (T8) | files as their bytes |
| `substrate-ui/harness/shakeout/editor_centre.ts` | `harness/gates/editor/editor_centre.ts` | move (T8) | the centre against git's hunks; `holds` (42-54) to `screenshot_colours.ts` |
| `substrate-ui/harness/shakeout/editor_changes_unsaved.ts` | `harness/gates/editor/editor_changes_unsaved.ts` | move (T8) | CHANGES follows the buffer |
| `substrate-ui/harness/shakeout/editor_chips.ts` | `harness/gates/editor/editor_chips.ts` | move (T8) | chips by ⌥-click |
| `substrate-ui/harness/shakeout/editor_colours_seen.ts` | `harness/measurements/editor_colours_seen.ts` | move (T7) | "A capture: it prints, it asserts nothing" (line 9); in no script |
| `substrate-ui/harness/shakeout/editor_context_menu.ts` | `harness/gates/editor/editor_context_menu.ts` | move (T8) | Add to message by right-click |
| `substrate-ui/harness/shakeout/editor_context_menu_escape.ts` | `harness/gates/editor/editor_context_menu_escape.ts` | move (T8) | Escape on the menu; live roster |
| `substrate-ui/harness/shakeout/editor_dots.ts` | `harness/gates/editor/editor_dots.ts` | move (T8) | changed-file dots four ways |
| `substrate-ui/harness/shakeout/editor_dots_repositories.ts` | `harness/gates/editor/editor_dots_repositories.ts` | move (T8) | dots start at the repository |
| `substrate-ui/harness/shakeout/editor_drag_chips.ts` | `harness/gates/editor/editor_drag_chips.ts` | move (T8) | chips by drag |
| `substrate-ui/harness/shakeout/editor_edit_any_file.ts` | `harness/gates/editor/editor_edit_any_file.ts` | move (T8) | every encoding saves as it is |
| `substrate-ui/harness/shakeout/editor_editing.ts` | `harness/gates/editor/editor_editing.ts` | move (T8) | vim and nano editing; its hand save is a session-keyed `PUT .../file` (line 116), rekeyed at ruling 7 |
| `substrate-ui/harness/shakeout/editor_encodings.ts` | `harness/gates/editor/editor_encodings.ts` | move (T8) | each encoding opens as text |
| `substrate-ui/harness/shakeout/editor_escape_interrupt.ts` | `harness/gates/editor/editor_escape_interrupt.ts` | move (T8) | Escape in the editor interrupts; live roster |
| `substrate-ui/harness/shakeout/editor_find.ts` | `harness/gates/editor/editor_find.ts` | move (T8) | find and replace in the open file |
| `substrate-ui/harness/shakeout/editor_find_and_close.ts` | `harness/gates/editor/editor_find_and_close.ts` | move (T8) | scenarios S6, S7 |
| `substrate-ui/harness/shakeout/editor_focus_switches.ts` | `harness/gates/editor/editor_focus_switches.ts` | move (T8) | scenario S3 |
| `substrate-ui/harness/shakeout/editor_folds.ts` | `harness/gates/editor/editor_folds.ts` | move (T8) | rails and sill; `lines` (27-36) to `screenshot_colours.ts` |
| `substrate-ui/harness/shakeout/editor_follow.ts` | `harness/gates/editor/editor_follow.ts` | move (T8) | following the session's edits; live roster |
| `substrate-ui/harness/shakeout/editor_follow_per_pane.ts` | `harness/gates/editor/editor_follow_per_pane.ts` | move (T8) | scenario S8; its `fetch` calls (27-37) to `daemon_client` |
| `substrate-ui/harness/shakeout/editor_ground.ts` | `harness/gates/editor/editor_ground.ts` | move (T8) | the editor's ground colours; `sample` (44-51) to `screenshot_colours.ts` |
| `substrate-ui/harness/shakeout/editor_groups.ts` | `harness/gates/editor/editor_groups.ts` | move (T8) | split groups |
| `substrate-ui/harness/shakeout/editor_highlight.ts` | `harness/gates/editor/editor_highlight.ts` | move (T8) | languages highlighted, by computed style |
| `substrate-ui/harness/shakeout/editor_highlight_seen.ts` | `harness/gates/editor/editor_highlight_seen.ts` | move (T8) | highlighting by decoded pixels |
| `substrate-ui/harness/shakeout/editor_history.ts` | `harness/gates/editor/editor_history.ts` | move (T8) | HISTORY's steps; its port hold (`HOLD_SCRIPT`, 49-90) stays in the gate |
| `substrate-ui/harness/shakeout/editor_inspector.ts` | `harness/gates/editor/editor_inspector.ts` | move (T8) | the inspector on real data; live roster; session-keyed file routes (120-121) |
| `substrate-ui/harness/shakeout/editor_keys.ts` | `harness/gates/editor/editor_keys.ts` | move (T8) | the window's keys in the editor |
| `substrate-ui/harness/shakeout/editor_layout.ts` | `harness/gates/editor/editor_layout.ts` | move (T8) | View menu layout commands |
| `substrate-ui/harness/shakeout/editor_left_tabs.ts` | `harness/gates/editor/editor_left_tabs.ts` | move (T8) | open and activity tabs; live roster |
| `substrate-ui/harness/shakeout/editor_markdown_links.ts` | `harness/gates/editor/editor_markdown_links.ts` | move (T8) | Markdown rendered and links followed; reads `process/archive/` (line 52), card T18 |
| `substrate-ui/harness/shakeout/editor_meta_pane.ts` | `harness/gates/editor/editor_meta_pane.ts` | move (T8) | the meta pane in the editor; live roster |
| `substrate-ui/harness/shakeout/editor_one_session_two_panes.ts` | `harness/gates/editor/editor_one_session_two_panes.ts` | move (T8) | scenarios S2, S9 |
| `substrate-ui/harness/shakeout/editor_open_frames.ts` | `harness/measurements/editor_open_frames.ts` | move (T7) | "A capture, not a gate" (line 8); in no script |
| `substrate-ui/harness/shakeout/editor_open_speed.ts` | `harness/gates/editor/editor_open_speed.ts` | move (T8) | text shown at read, not at comparison |
| `substrate-ui/harness/shakeout/editor_quick_open.ts` | `harness/gates/editor/editor_quick_open.ts` | move (T8) | quick open |
| `substrate-ui/harness/shakeout/editor_resize.ts` | `harness/gates/editor/editor_resize.ts` | move (T8) | column resize; `dividers` (39-58) to `screenshot_colours.ts` |
| `substrate-ui/harness/shakeout/editor_save.ts` | `harness/gates/editor/editor_save.ts` | rewrite (T16) at today's path in stage 5, then move (T8) | saving; it asserts research defect 7 as correct (lines 16-17, 184, 205), so ruling 6's fix rewrites its assertion |
| `substrate-ui/harness/shakeout/editor_save_on_send.ts` | `harness/gates/editor/editor_save_on_send.ts` | move (T8) | save before send; live roster |
| `substrate-ui/harness/shakeout/editor_search.ts` | `harness/gates/editor/editor_search.ts` | move (T8) | the left column's search; session-keyed `/search` (207-209) |
| `substrate-ui/harness/shakeout/editor_selection_chips.ts` | `harness/gates/editor/editor_selection_chips.ts` | move (T8) | ⌥A adds the selection |
| `substrate-ui/harness/shakeout/editor_selection_matches.ts` | `harness/gates/editor/editor_selection_matches.ts` | move (T8) | selection matches marked |
| `substrate-ui/harness/shakeout/editor_status.ts` | `harness/gates/editor/editor_status.ts` | move (T8) | the status line against git |
| `substrate-ui/harness/shakeout/editor_tree.ts` | `harness/gates/editor/editor_tree.ts` | move (T8) | the tree four ways |
| `substrate-ui/harness/shakeout/editor_tree_find.ts` | `harness/gates/editor/editor_tree_find.ts` | move (T8) | the tree's find by name |
| `substrate-ui/harness/shakeout/editor_two_panes.ts` | `harness/gates/editor/editor_two_panes.ts` | move (T8) | each pane's own tabs; its copies of `firstTurn`, `openEditor`, `leaveEditor` (30-46) go to `pane_driving` (T4); its always-kept launch (114) is card T19 |
| `substrate-ui/harness/shakeout/editor_type_digits.ts` | `harness/gates/editor/editor_type_digits.ts` | move (T8) | typing over a digit |
| `substrate-ui/harness/shakeout/editor_undo.ts` | `harness/gates/editor/editor_undo.ts` | move (T8) | Undo and Redo routed |
| `substrate-ui/harness/shakeout/editor_unsaved_per_pane.ts` | `harness/gates/editor/editor_unsaved_per_pane.ts` | move (T8) | scenarios S4, S5 |
| `substrate-ui/harness/shakeout/editor_view.ts` | `harness/gates/editor/editor_view.ts` | move (T8) | the editor view opens and returns |
| `substrate-ui/harness/shakeout/electron_deeplink.ts` | `harness/flows/electron_deeplink.ts` | move (T6) | a flow (lines 27-104) |
| `substrate-ui/harness/shakeout/electron_menu.ts` | `harness/flows/electron_menu.ts` | move (T6) | a flow (lines 28-62) |
| `substrate-ui/harness/shakeout/electron_security.ts` | `harness/gates/electron_main/electron_security.ts` | move (T8) | every window's web preferences |
| `substrate-ui/harness/shakeout/electron_smoke.ts` | `harness/flows/electron_smoke.ts` | move (T6) | a flow (lines 14-58) |
| `substrate-ui/harness/shakeout/escape_interrupts_queued.ts` | `harness/gates/controller/escape_interrupts_queued.ts` | move (T8) | the controller interrupts a turn it did not send; `returned` (28-39) to `record_reading` |
| `substrate-ui/harness/shakeout/escape_order.ts` | `harness/gates/window/escape_order.ts` | move (T8) | the keymap's Escape order |
| `substrate-ui/harness/shakeout/fanout_and_polls.ts` | `harness/gates/controller/fanout_and_polls.ts` (1-74, 173-424, 453-544 less what moves); `harness/gates/controller/fan_out_timeline.ts` (76-171, 192-228); `library/trace_reading.ts` (426-451); `library/step_verdicts.ts` (396-408, 461-467) | rewrite (T11) | 725 lines at 100 columns; the polls are the controller's `refreshTasks`, `refreshRuns`, `refreshChildren` (lines 5-8), not a host's |
| `substrate-ui/harness/shakeout/fault_signals.ts` | `harness/gates/electron_main/fault_signals.ts` | move (T8) | planted faults in main's trace |
| `substrate-ui/harness/shakeout/find_counts_transcript.ts` | `harness/gates/window/find_counts_transcript.ts` | move (T8) | ⌘F counts the pane's transcript |

## 3. The checks that hold the target

Each runs from `substrate-ui/`. Counts are today's; each must reach the stated value at its card and never rise.

1. **Every row mapped.** `python3 -c "import re,sys; p=open('process/planning/2026-12-10-master-refactor/coverage/reading/part-test-harness-1.txt').read().split(); t=open('process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md').read(); m=[x for x in p if '| \`'+x+'\` |' not in t]; print(len(p),'files',len(m),'unmapped',m); sys.exit(bool(m))"` prints `107 files 0 unmapped`.
2. **Size.** The one-liner of the draft (its section 3.1), with `harness/fixtures/` excluded, over `harness scripts`: today it prints, from this part, `close_and_cancel.ts` 960, `controls_load.ts` 966, `drawing_thread_free.ts` 885, `connection_baselines.ts` 721, `fanout_and_polls.ts` 725, `search_worker_stall.ts` 541; after T10 to T12, none.
3. **Kinds by folder.** Over this part's files (`../coverage/reading/part-test-harness-1.txt`), `xargs grep -l "export const flow"` prints nothing after T6 (9 files today). Over all of `harness`, `grep -rl "export const flow" harness | grep -v "^harness/flows/"` prints 14 today and 0 only after T6, part 2d's D2 and part 2e's E1 have moved the other five (`refused_open`, `refused_turn`, `tool_delegate_many`, `slash_router`, `stream_reconnect`); that form is a stage-end check. `grep -rlE "electron\.launch\(|process\.exit\(" harness/flows` prints `electron_deeplink.ts`, `electron_menu.ts`, `electron_smoke.ts` only for `electron.launch(` and nothing for `process.exit(`.
4. **One copy of each helper.** Each command runs over this part's files, the list of `../coverage/reading/part-test-harness-1.txt` (`sed 's#^substrate-ui/##' ... | xargs grep -l`), and the count given is for that list; after T4's commit for a helper it prints `0` for that list. The same grep over all of `harness` (50, 40, 18 and 43 today for the repository, `until`, record and packaged helpers) reaches 0 only when parts 2a-2f have taken their copies, and is checked at the end of stage 2:
   - `grep -rlE '"init", "-q"' harness --include=*.ts | grep -v library/scratch_repository.ts | wc -l` (39 today)
   - `grep -rl "async function until" harness/gates | wc -l` (32 today in this part)
   - `grep -rl 'startsWith("events-")' harness/gates harness/measurements | wc -l` (16 today)
   - `grep -rlE "function (breaksOf|judgeBreaks)" harness | grep -v library/ | wc -l` (7 today, 4 in this part)
   - `grep -rl "APP_BOOTED packaged" harness/gates | wc -l` (37 today)
   - `grep -rlE "^\s*(const|async function) (median|p90|nearest|slope)\b" harness | grep -v library/statistics.ts | wc -l` (6 today over `harness`, 4 in this part; measured by `scripts/check_harness_shape.py`, sprint 1)
   - `grep -rlE "\bfetch\(" harness/gates harness/flows harness/measurements | wc -l` (13 today; `csp_holds.ts:38` and `golden_master.ts:164` call `fetch` inside the page or for the capture's own daemon; the check excludes `csp_holds.ts`, whose page `fetch` is the planted call it tests)
5. **Contracts.** `npm run cycles` with part 2's harness rules, plus this rule for the three Node tests, which test product modules in process. Under master ruling 16 the allowed modules are not written in the rule: `.dependency-cruiser.cjs` reads `harness/library/product_imports.json` and builds `pathNot` from it. The regex below shows the seven modules the list holds for the Node tests today:
   ```js
   { name: "node-test-imports-named-product", severity: "error",
     from: { path: "^harness/gates/hosts/(pool_lanes|request_deadlines|search_worker_stall|search_worker_pool|service_host_thread)\\.ts$" },
     to: { path: "^(web|electron)/", pathNot: "^(electron/window_host/(main|requests)|electron/service_host/(files|search)|web/vm/(electron_client|route_family|window_link|signals\\.gen))\\.ts$" } },
   ```
6. **Page globals have one reader.** `grep -rlE "__vmTape|__substrateEditor|__substrateFind|__substrateStream|__routeDeadlines|__windowLinkObserver" harness | grep -v library/window_reading.ts | wc -l` prints 0 after T4 (18 today over `harness`, 15 in this part; measured by `scripts/check_harness_shape.py`, sprint 1). `window.__vm` (72 files) and `window.__vmSignals` (12) are read inside page-string expressions in every gate; they are renamed with the controller plan's rename, by a mechanical replace in that card, and are not rewritten here.
7. **Moves are moves.** `check_code_unchanged.py` (part 2) on each move card, with the card's stated exclusions: import lines, the skeleton T8 replaces, and the call sites T4 rewrites.
8. **Sets hold their count.** `npx tsx harness/run_gates.ts --set electron` passes the 64 gates of this part that `gates:electron` runs today; `--set load` runs `close_and_cancel_pane`, `close_and_cancel_window`, `connection_budget`, `controls_load_bars`, `controls_load_pages`, `fanout_and_polls`, `drawing_thread_free`, `drawing_thread_free_views`, `page_opens_no_event_source`, `page_sends_no_daemon_fetch`; `--set live` adds `attachments_by_reference_live`; `--set node` runs `pool_lanes`, `request_deadlines`, `search_worker_stall`, `search_worker_pool`; `npx tsx harness/run_flows.ts` runs the 9 flows 5 of 5.

## 4. The cards, in order

Owners of data first, then the functions that use them. Each card runs alone, against the checks it names.

Card IDs. This part's cards are named `TH-T1` to `TH-T20` outside this file (the test harness's `T` cards), because substrate's tests also number `T1`-`T19`; inside this file the bare `T` is this part's. The library move that every card below waits on is part 2b's `H2b-2` and `H2b-3`; no card `H4` exists.

Stages (master section 8). Stage 1: T1, T2, T3, T21 to T26, and T27 at the end of every stage. Stage 2: T4, T5, T6, T7, T10, T11, T12, T13, T17, T18, T19, and T20's red gates. Stage 5: T16, before O-18. Stage 8: T15, after daemon DM19 (stage 6) and controller card 15. Stage 10: T8, T9, T14, after each layer's product moves (gates move once).

**T1. The checks.** Add check 1 as `scripts/check_layer_plan_rows.py`, and checks 3, 4 and 6 as `scripts/check_harness_shape.py` in report mode, printing today's counts. Owner: none. Graded by matching the counts written in section 3.

**T2. The contracts (rewrite).** `.dependency-cruiser.cjs` gains part 2's harness rules and the rule of check 5; `eslint.config.mjs` gains `max-len` 100 and `id-length` exception `_` only (master section 1), and its history comments become statements. Existing reports go to `eslint-suppressions.json`. Specs: the four rules of `.dependency-cruiser.cjs:13-42`, `eslint.config.mjs:58-71`. Gates: `npm run cycles`, `npm run lint`, `npm run build`.

**T3. Delete and move the tooling.** Delete `esbuild.config.mjs`; `git mv harness/design/render_frames.ts scripts/render_design_frames.ts`, its usage line (6, 22) updated. Gate: `npm run build`, `grep -rn "esbuild.config\|harness/design" . --include=*.json --include=*.ts --include=*.md -l` names no live file.

**T4. Fields: the shared helpers (rewrite of call sites).** Create `scratch_repository.ts`, `record_reading.ts`, `editor_reading.ts`, `main_process_driving.ts`, `run_folder.ts`, `statistics.ts`, `pane_count_sweep.ts`, and the additions to `trace_reading`, `window_reading`, `step_verdicts`, `daemon_client` (section 1.1). Each is made by moving one existing copy (named in section 0's table) and replacing the others, one helper per commit. Owner of data: `scratch_repository` (the repository folders), `run_folder` (the run folder). Specs: the copies named in section 0. Gates: every gate whose copy is replaced, each run alone; check 4 reaches 0 for that helper over this part's files in its commit. Needs part 2b's H2b-2 and H2b-3 (the library by move, `pane_driving.ts` among it, which takes `editor_two_panes.ts:30-46`) first.

**T5. Pixel (move).** `git mv` the four renames of section 1.2 and add `pixel/screenshot_colours.ts` by moving `editor_centre.ts:42-54`, `editor_ground.ts:44-51` and `editor_resize.ts:39-58`, the others (`editor_folds.ts:27-36`, `editor_layout.ts:37-44`, `editor_groups.ts:73-86`, `editor_markdown_links.ts:99-105`) calling it. Gates: `npm run pixel:capture -- check` then `pixel:diff` against a fresh capture; the seven editor gates named.

**T6. Flows (move).** `git mv` the 9 flows to `harness/flows/` under the names of section 2; `run_flows.ts` (part 2) reads its flow list from `gate_index.ts` (part 1, T21). Gate: `SHAKEOUT_RUNS=1 npm run shakeout`, same flows, same tags.

**T7. Measurements (move).** `git mv` the 7 files of section 1.5 (connection_baselines whole, split in T12). `package.json`'s `pool:table` and `gate:baselines` point at the new paths. Gate: each runs once and prints its numbers; `npx tsc -p harness`.

**T8. Gates onto the runner (rewrite of the skeleton, one card per folder).** Each gate's `launchArgs`, launch, `firstWindow`, `waitForApp`, try, close and cleanup, and `process.exit` become T21's `runGate(name, body)`; the three Node tests take a `node_test_runner` (the `check` function and exit 0/1/2 of `pool_lanes.ts:25-29`, `request_deadlines.ts:38-42`, `search_worker_stall.ts:71-75`, defined once in part 2's `gate_runner.ts`). Order: `electron_main` (3), `orchestration` (2), `controller` (golden_master, both_session_shapes, escape_interrupts_queued; fanout in T11), `controller` also takes the two probes; `hosts` (pool_lanes, request_deadlines, connection_budget), `window` (12), `editor` (49), and `daemon` (part 2e's `stream_resume_daemon`). Spec: the skeleton as written in `editor_undo.ts:41-107`. Gate: the folder's gates, each alone; the set's pass count equal to before. A mapping row that changes a gate's folder and nothing else (the same file name, no split, no rewrite beyond the `runGate` body) says what the move buys: the rule `gate-imports-own-folder-only` (section 1.4), which needs the folder to name the layer whose helpers the gate may import. A row that cannot name that buy stays at its path, and its `gate_index.ts` path stays: the index already gives each of its 228 entries its `sets`. `harness/gates/electron_main/` and `harness/gates/hosts/` hold 8 files today, made by the cards that split a gate; 199 files stand in `harness/shakeout/`.

**T9. The index.** Each gate, flow and measurement of this part, entered at its old path by T21, takes its new path and its driven modules in `gate_index.ts` (check 8). Gate: `scripts/check_gate_index.py` (part 1, T21).

**T10. `search_worker_stall` under 500 (rewrite).** Split per its row. Spec: its cases A-D (lines 11-22) and `SEARCH_STALL_PLANT=loop` (21-22). Gates: `npm run test:search-worker-stall` passes, and with `SEARCH_STALL_PLANT=loop` exits 1.

**T11. The four load gates under 500 (rewrite, one card each).** `close_and_cancel`, `controls_load`, `drawing_thread_free`, `fanout_and_polls` split per their rows, after T4 has taken their copies. Each split gate keeps its exit codes (0, 1, 2; 3 for a planted run that passed) and its plant: `CLOSE_PLANT=abort` must still fail `close_and_cancel_pane` and `close_and_cancel_window`; `DRAWFREE_PLANT_BLOCK_MS` must still fail `drawing_thread_free`. Specs: each header (`close_and_cancel.ts:3-77`, `controls_load.ts:3-52`, `drawing_thread_free.ts:3-55`, `fanout_and_polls.ts:3-42`). Gates: each split gate alone, in `node` and `window` turn modes where the original took one.

**T12. `connection_baselines` under 500 (rewrite).** Split per its row; `long_record_build.ts` made from `connection_baselines.ts:263-297` and `drawing_thread_free.ts:119-173`, and part 2's `long_session_open.ts` calls it. Gate: `RUNS=1 npm run gate:baselines` prints the three baselines; `long_session_open` and both `drawing_thread_free` gates pass.

**T13. `language_record_sizing` and `planted_host` (rewrite).** Made from `close_and_cancel.ts:122-176` and `459-482`; part 2's `language_load.ts` and the card-668 plant (`HOST_PLANT=restart-all`, named at `close_and_cancel.ts:71`) call them. Gates: `close_and_cancel_pane`, `language_load`, and the plant runs.

**T14. Names are all full words (stage 10; replaces this card, 2a T2A-4, 2c T2c.9 and 2d D7a).** The renames of section 2 (`app_view` to `graph_application_level`, `cli` to `command_line`, `daemon_*_probe` to their claims, `quit_key` to `quit_key_latency`) land in their move cards, and the names of every other layer land in that layer's card (orchestration O-38 and O-39, daemon DM28 and DM29, building blocks B20, agent library A27, substrate tests 2-N1, controller 23, Electron main M17, window and editor W15, test harness 2f F19 for `harness/` and `scripts/`, with 2f F18 teaching the checker every binding first). The four cards that only ran the checker, one for each of parts 1, 2a, 2c and 2d, are this one: `scripts/baselines/names.json` is `{}` and `python3 scripts/check_names.py` exits 0 in both repositories. Gate: that command; part 2a's check 5.

**T21. The runner and the index (stage 1).** Create `harness/library/gate_runner.ts` (the skeleton T8 later puts in each gate), `harness/gate_index.ts` holding every gate, flow and measurement at today's path with the sets `package.json` names today, `harness/run_gates.ts`, and `scripts/check_gate_index.py`. The index has a `known_failing` set: each entry is a gate and the card whose commit fixes the behaviour it asserts (its expiry card). A gate that pins today's behaviour and must assert the fixed one lands red before its fix and is entered there; `run_gates.ts` runs it, reports it apart, and fails the set if it passes, so a fix that forgets to remove the entry fails as surely as a gate that breaks (the shape of substrate tests X5's `xfail(strict=True)`). The expiry card removes the entry in its own commit. Entries today: none; T16, T2A-11 and TH2d-D12 add theirs. The index also lists the Node harnesses that hold cases rather than steps, `harness/file_service_parity.ts` among them, by case name, so hosts and workspace H-13's red case can sit in `known_failing` with expiry orchestration O-18. `check_gate_index.py` lists gate files with `git ls-files`, so built trees (`dist-electron/`, `build/`) and `runs/` never enter it; `gates:electron`, `gates:load` and `gates:scroll` call `run_gates.ts --set`. Gates move later; T9 and each move card update the path in the same commit. Gates: `python3 scripts/check_gate_index.py` exits 0; `npx tsx harness/run_gates.ts --set electron --list` names the same files `npm run gates:electron` runs today.

**T22. The checkers, one path each (stage 1).** Create `scripts/check_file_size.py`, `scripts/check_names.py` and `scripts/check_private_imports.py`, each in report mode with its baseline in `scripts/baselines/`, then failing on growth. Every plan calls them by these paths (substrate as `../substrate-ui/scripts/`). Each lists files with `git ls-files`, never the working tree, and skips the generated and frozen files (master rulings 15 and 20): `*.gen.ts`, `signals_gen.py`, `harness/library/product_imports.json` and `harness/fixtures/code/`. Gates: each exits 0 over both repositories against its baseline; a planted 501-line file, a planted name `idx` and a planted `from substrate.kernel.event import _x` each fail.

**T23. The suite safe to run in parallel (stage 1, rewrite).** `harness/shakeout/lib/server.ts` passes `--port 0` (today `String(PORT)`, lines 88, 91) and reads the port from `server.py`'s `substrate-ui port=<n>` line (server.py 171); `harness/shakeout/lib/electron.ts`'s `launchArgs` (35-50) adds a trace folder (`SUBSTRATE_TRACE_DIR`, which main reads at main.ts 618) and a run folder under the launch's own scratch root, beside its `--user-data-dir` and `SUBSTRATE_HOME` (40, 49-50). Electron main already passes `--port 0` (main.ts 587, 591). Gates: `grep -n '"--port", String(PORT)' harness/shakeout/lib/server.ts` prints nothing; `npm run gates:electron` in two worktrees at once passes in both.

**T24. The smallest test set (stage 1).** Create `scripts/smallest_test_set.ts`: from `git diff --name-only` against the integration branch, dependency-cruiser's graph and `gate_index.ts`'s driven modules, it prints the gates and specs to run, and runs them with `--run`. Needs T21. Gates: a change to `electron/main.ts` alone selects the gates that drive main; a change to a file no gate reaches selects its specs only; an empty diff selects nothing.

**T25. The wave plan (stage 1).** Create `breakdown/plan_waves.py`: per stage, cards with no need between them and no written path in common form a wave; a `writes` entry that is not a path or a glob rooted at a repository is an error, and `?` is counted apart as an open field. Each stage's integrator card (T27.n) forms the stage's last wave alone, after every other card of stage n, so the stage-wide need the builder cannot express is held here. Gates: it exits 0 over the harness card list (`BREAKDOWN-…-harness.tsv` with `CHANGES-…-harness.tsv` folded in), whose `writes` hold paths only; over the four lists it prints each non-path entry by card and exits 1 while any remains, and those entries belong to the plans that own the cards (the program, substrate and surface lists); it names any same-stage pair whose paths intersect with no need between them; it puts T27.1 after T21 to T26.

**T26. Per-card entries (stage 1).** Create `scripts/baselines/entries/` and `scripts/fold_entries.py`; T22's checks, `.dependency-cruiser.cjs`'s product list and `check_gate_index.py` read the shared file plus every entry. A card writes `scripts/baselines/entries/<card>.json`, never the shared file. Needs T21, T22. Gate: two entries for different cards fold with no conflict, and the checks pass before and after the fold.

**T27. The integrator, at each stage's end (stages 1 to 10, one card per stage).** Runs `python3 scripts/fold_entries.py`, commits the shared files, and leaves `entries/` empty. Needs every card of its stage: the card list records only T27.(n−1), since the builder has no stage-wide need, and T25's wave plan places T27.n alone in the stage's last wave. Gates: the full suite and every check, before and after the fold, with the same result; `ls scripts/baselines/entries | wc -l` prints 0.

### The defects, each its own card

**T15. The follow route, in the harness (rewrite).** `golden_master.ts` records two streams per record and pins the by-path stream ending without `end`, read as `STREAM_RECONNECTING` (lines 7-8, 254-257); `cli_version_picker.ts` reads `streamRecord` and decides the end itself (117-130). When the daemon serves one follow route by record root with an `end` event and the controller attaches once (master plan, defects 1-2; daemon DM19; controller card 15), `golden_master.ts`'s `WRAP` (187-212) wraps the one follow method, `observeRecord` (247-259) captures one stream, the captures are taken again with `--capture`, and the flow follows to `end`. Spec: the daemon's follow route. Gates: `npm run golden-master -- --compare` against the new captures; the planted-alteration check (`--dir`, line 20) still fails.

**T16. A save in an ended session reaches the record (rewrite of `editor_save.ts`).** The gate asserts today's defect as correct: after the session ends, the save is `FILE_WRITTEN ... off_record` and the record holds five `FileWritten`, not six (lines 16-17, 168-177, 184, 205). Under ruling 6 the save starts a new run on the same record. Line 184's `wantWritten` gains the sixth text and line 205 requires `at_rest` for all six: O-18 makes the external event the first of a new run, which then pauses, so the sixth save is at rest like the first five. This card lands red in stage 5, two stages before orchestration's O-18 (stage 7), and is O-18's gate. It edits the gate where it stands, `harness/shakeout/editor_save.ts` (section 1.4); T8's editor move carries it in stage 10. It enters `editor_save` in `gate_index.ts`'s `known_failing` set with expiry card orchestration O-18 (T21's `check_gate_index.py`), so `gates:electron` closes stages 5 and 6 with the gate red and reported, and O-18's commit removes the entry. Needs T21. The draft's separate new gate D7 (draft line 440) is not needed.

**T17. The design frames' input lies outside the repository.** `render_design_frames.ts` reads `../design/received/handoff 5/sheets/...` (line 17); no `../design/` exists in this worktree, so the tool fails here. Fix: take the sheet path from an argument or `DESIGN_SHEET`, and say in its usage line what it needs. Gate: the tool run with the argument on a machine that has the sheet; without it, exit 1 with the usage line.

**T18. A gate reads the planning archive.** `editor_markdown_links.ts:52` reads `process/archive/RUNBOOK-2026-11-12-project-r10.md` as a fixture; a planning record that moves breaks a gate. Fix: copy it to `harness/fixtures/markdown/runbook.md`, the gate reading it there. Gate: `editor_markdown_links` passes with `process/archive/` absent.

**T19. A gate keeps its launch folders on success.** `editor_two_panes.ts:114` calls `launch.cleanup({ keep: true })` in `finally`, so every run leaves its state root. Fix: `keep: code !== 0`, as the other gates do. Gate: two runs leave no new `electron-shakeout-*` folder.

**T20. Defects the full read found in the product, for their layers.** Each lands a red gate here, and the owning layer's card fixes it.
- Controller: `refreshTasks`, `refreshRuns`, `refreshChildren` "None has an in-flight guard" (`fanout_and_polls.ts:5-8`); the gate's `FANOUT_STAGE=7` verdict (499-502) is the gate for the master plan's "polls outlive a closed pane" defect, which controller card 8 (a dropped pane's timers outlive it) fixes; the in-flight guard itself has no controller card (request in the disposition).
- Controller: `loadAssays` and `loadAssayReport` have no caller under `web/` (`controls_load.ts:22-24, 452`); no controller card names them (request in the disposition).
- Daemon: `/api/validate` and `/api/build` answer 404 "no control endpoint", so the Studio's buttons always show a refusal (`controls_load.ts:476-479`); no daemon card names them (request in the disposition).
- Window: `EDITOR_INSPECTOR_SWAPPED` carries `lenses` and `spine` (`editor_keys.ts:87`, `editor_meta_pane.ts:137`), retired words for a View (master section 4); the vocabulary's rename carries the gates' strings in the same commit.

## 5. Needs from other layers, and contradictions

**Needs.**
- **Part 2 of this layer:** `harness/library/` by move (part 2b's H2b-2 and H2b-3, which define `launch`, `binding`, `window_reading`, `trace_reading`, `daemon_client`, `scratch_folders` and `pane_driving`), `run_flows.ts` (part 2d's TH2d-D7), `check_code_unchanged.py` (part 2f's F2); `gate_runner.ts`, `gate_index.ts`, `run_gates.ts`, `check_gate_index.py` and the three checkers are this part's T21 and T22 (section 1.7); the definitions of the eleven modules of section 1.1 live beside its own.
- **Daemon:** one follow route by record root ending with `end` (T15). `/api/validate` and `/api/build` routed or dropped (T20).
- **Controller:** the one attach (T15); the rename of `__vm` and `__vmSignals` (check 6), made by replace in the gates' page strings; the close-time stop for the three polls (controller card 8) and their in-flight guard, which no controller card holds yet (T20).
- **Orchestration:** ruling 6's new run on a finalised record, through the save route (T16, O-18).
- **Hosts and workspace:** ruling 7 rekeys file routes by Workspace; the session-keyed routes this part's gates call, which that card rewrites in the same commit: `editor_editing.ts:116`, `editor_inspector.ts:120-121, 139-140`, `editor_search.ts:207-209`, `editor_any_size.ts:117-119`, and `request_deadlines.ts`'s route table (132-140).
- **Window and editor:** the `data-*` attributes these gates select by are that layer's contract; `web/app/derive/anchor.ts` (type import in `editor_folds.ts:22`, `editor_layout.ts:24`, `editor_tree.ts:29`) and `web/app/derive/md_links.ts` (`editor_markdown_links.ts:23`) are in `harness/library/product_imports.json`.

**Contradictions with the master plan and the draft, from the full read.**
1. **Master section 1 ("Every file is under 500 lines") against the corpus.** `harness/fixtures/code/tools.py` is 982 lines at 100 columns and `models.py` 817; they are frozen copies the editor gates open as real files (`editor_colours_seen.ts:3, 21`, `editor_selection_matches.ts:5, 88`). Splitting them would change what the gates test. The master plan's check must exclude `harness/fixtures/`, as `.dependency-cruiser.cjs:48` and `eslint.config.mjs:116` already do. The name check must exclude them too: `models.py` names `h` (line 114) and `_i` (line 274), `tools.py` names `a` (line 161).
2. **Master section 7 ("Gates import only their own folder, their library and a named list of product modules") against the Node tests.** `request_deadlines.ts:31-35`, `search_worker_stall.ts:28-31` and `pool_lanes.ts:21-22` import seven product modules deep in `electron/` and `web/vm/` to run them in process. The named list must hold them (check 5), and a host or controller plan that renames one of them changes the list in the same card.
3. **Master section 8, defect 7 ("a save in an ended session misses the record ... ruling 6, orchestration O-18").** The master plan treats this as a missing gate; `editor_save.ts` asserts the defect as the expected behaviour (lines 16-17, 184, 205), so O-18 as written turns a green gate red. T16 lands first.
4. **The draft against the files.** The draft's section 0 counts 177 launches and treats every file as a gate (draft line 9); in this part 9 files are flows, 7 are measurements and 3 are Node tests. The draft places `drawing_thread_free.ts` and `fanout_and_polls.ts` in `gates/hosts/` (draft lines 165, 224); the first measures the page's own thread (`drawing_thread_free.ts:3-6, 29-37`), the second the controller's polls (`fanout_and_polls.ts:5-8`). The draft's library (draft lines 30-53) has no home for the 39 repository copies, 32 `until` copies, 37 packaged checks or 16 record readers.
