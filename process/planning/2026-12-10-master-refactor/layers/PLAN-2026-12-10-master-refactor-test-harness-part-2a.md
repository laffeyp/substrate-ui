# PLAN: the master refactor, test harness and tooling, part 2a

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md`, bound by its goal, principles, nouns and the rulings of its section 6. Scope: the 16 files of `../coverage/reading/part-test-harness-2a.txt`, the gates from `first_run_footer.ts` to `language_lens_views.ts` and the Python fixture between them. Library modules, folders and card style follow `PLAN-2026-12-10-master-refactor-test-harness-part-1.md` ("part 1"); its cards are T1 to T20, so this part's cards are T2A-1 onward. The old test-harness draft was not read.*

## 1. Read in full: 16 of 16 files

Every file was read with `Read`, start to end, with no range: `first_run_footer.ts` (125 lines), `fixtures/write_session_shapes.py` (150), `fold_frame_profile.ts` (197), `four_windows_load.ts` (533), `git_workspace_label.ts` (56), `graph_model_lane_on_resume.ts` (104), `handoff_live.ts` (75), `health_nav_characterization.ts` (602), `image_chip_claude.ts` (129), `input_bar.ts` (106), `invariant_signals.ts` (119), `key_signals.ts` (88), `language_bar_line.ts` (101), `language_lens_bars.ts` (95), `language_lens_turns.ts` (88), `language_lens_views.ts` (96). Also read in full: the master plan (164 lines) and part 1 (305 lines). Facts outside these were taken by command only: `package.json`'s scripts (`gate:windows`, `profile:fold-frame`, `gate:health-nav`, and which files `gates:electron` names) and a `grep` for the callers of `write_session_shapes.py` and `fold_frame_profile.ts`. "Lines at 100 columns" counts each line as `max(1, ceil(columns / 100))`.

**What the 16 files are, read whole.** 14 gates, 1 measurement, 1 fixture writer:

- **Gates (14).** Each launches Electron, asserts, and exits 0 or 1 (2 for "could not run" in `four_windows_load.ts:45-46`). In `gates:electron` today: `first_run_footer`, `git_workspace_label`, `graph_model_lane_on_resume`, `handoff_live`, `health_nav_characterization`, `input_bar`, `invariant_signals`, `key_signals`, `language_bar_line`, `language_lens_bars`, `language_lens_turns`, `language_lens_views` (12). With a script of their own: `four_windows_load` (`gate:windows`; "Today it exits 1 with four windows of three panes", line 54, so it is in no set) and `health_nav_characterization` (`gate:health-nav`, also in `gates:electron`). `image_chip_claude` is in no script; it runs the live `claude` driver (line 63).
- **Measurement (1).** `fold_frame_profile.ts` prints a CPU profile and exits 0, or 2 when it could not run (lines 19-20); it asserts nothing. Script `profile:fold-frame`.
- **Fixture writer (1).** `fixtures/write_session_shapes.py` writes two finished sessions through the kernel and prints their ids (lines 3-9). It is code, not frozen data: four gates in three folders run it (`golden_master.ts:128`, `both_session_shapes.ts:31`, `action_signals.ts:46`, `tool_output_toggle.ts:26`).

**Copies of part 1's helpers in these files.** The same bodies part 1 section 0 counts, written again here:

| Helper | Files here | Where |
|---|---|---|
| `until` polling on `settled` | 1 (and `waitFooter`, a named variant) | `image_chip_claude.ts:29-35`; `first_run_footer.ts:25-34` |
| scratch git repository | 2 | `image_chip_claude.ts:57-62`; `git_workspace_label.ts:23-25` (bare `init`) |
| a scratch folder under `harness/shakeout/.scratch` by `__dirname` | 3 | `git_workspace_label.ts:23`, `key_signals.ts:26`, `image_chip_claude.ts:57` |
| `main.jsonl` read from the latest trace folder | 4 | `health_nav_characterization.ts:88-95`, `invariant_signals.ts:31-38`, `four_windows_load.ts:233-262`, `image_chip_claude.ts:110-115` (also `server.jsonl`) |
| `APP_BOOTED packaged` check | 1 | `image_chip_claude.ts:115-116` |
| the run folder `runs/packaged/sprint-N-<stamp>-...` | 3 | `image_chip_claude.ts:53-56`, `four_windows_load.ts:513-515`, `fold_frame_profile.ts:184` |
| nearest-rank percentile | 1 | `fold_frame_profile.ts:79` |
| `printVerdicts` | 1 | `four_windows_load.ts:147-150` |
| a planted copy of `dist-main/main.js` | 1 | `health_nav_characterization.ts:99-116` (part 1's `planted_host.ts` is made from `close_and_cancel.ts:459-482`; this is the second copy) |
| quit and wait for close in main | 1 | `health_nav_characterization.ts:122-135` |
| the long record described from its hot segment | 1 | `fold_frame_profile.ts:38-50` |
| `type` and `turn` through pane 1's input bar, and `visible(attr)` | 4 | `language_bar_line.ts:28-34`, `language_lens_bars.ts:20-33`, `language_lens_turns.ts:22-31`, `language_lens_views.ts:21-34` |
| the bar line read, `BAR` | 4 | `language_bar_line.ts:26`, `language_lens_bars.ts:18`, `language_lens_turns.ts:19`, `language_lens_views.ts:19` |

**Page globals read directly.** All 13 Electron gates and the measurement read `window.__vm`; `first_run_footer.ts`, `input_bar.ts` and `key_signals.ts` read `__vmSignals`; `invariant_signals.ts:82` calls `window.native.signal`; `fold_frame_profile.ts:57-58` writes `window.__prof` and `window.__oneFrame`.

## 2. The target these files feed

Module sizes are estimates at 100 columns; `scripts/check_file_size.py` (part 1, T22) decides. "Library" is part 2's `harness/library/`, which owns the definitions; this part names what it puts there.

### 2.1 Library modules: additions and one new module

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `harness/library/session_shapes.py` (new; moved from `harness/shakeout/fixtures/write_session_shapes.py`) | Fixture (session shapes) | which events a record written before vocabulary v0.3 holds and which a v0.3 record holds, written by the kernel through a one-producer topology | the two sessions it writes under `$SUBSTRATE_HOME/sessions` | `substrate` public names, `orchestration` (the session registry) | 140 |
| `harness/library/language_driving.ts` (new) | Pane input (language gates) | how a language gate sends a turn and waits for it to return, reads the session bar line, and lists the visible elements of a `data-*` attribute | none | `window_reading`, playwright types | 50 |

Added to part 1's and part 2's modules:

- `trace_reading.ts` gains `mainRecords(launch)` (the four `main.jsonl` readers), `serverRecords(launch)` (`image_chip_claude.ts:112`) and `openedWindows(launch)` with `wallsOf(launch, file, tag, windowId)` (`four_windows_load.ts:238-262`).
- `run_folder.ts` takes the three run-folder copies; `fold_frame_profile.ts:184` writes into it, which also creates the folder (defect T2A-9).
- `scratch_repository.ts` and part 2's `scratch_folders` take the scratch repository and the three `.scratch` folders.
- `statistics.ts` takes `nearest` (`fold_frame_profile.ts:79`).
- `step_verdicts.ts` takes `printVerdicts` (`four_windows_load.ts:147-150`).
- `planted_host.ts` (part 1, T13) is made from two copies, `close_and_cancel.ts:459-482` and `health_nav_characterization.ts:99-120`, which have the same decision: one edit, refused when the edit point does not occur exactly once.
- `main_process_driving.ts` gains `closeAndWait(app, bound)` (`health_nav_characterization.ts:122-135`).
- `long_record_build.ts` takes `describeRecord` (`fold_frame_profile.ts:38-50`); part 1 already gives it "describing it (envelopes, chunks, last seq, hot segment)".
- `pixel/png.ts` gains `solidPng(width, height, rgb)` (`image_chip_claude.ts:37-50`): encoding a PNG with zlib only is that module's decision.
- `window_reading.ts` takes `untilSettled` for `image_chip_claude.ts:29-35` and `first_run_footer.ts:25-34`.

### 2.2 Gates: `harness/gates/<layer>/`

| Folder | Gates from this part | Helpers kept in the folder |
|---|---|---|
| `gates/window/` | 9: `first_run_footer`, `git_workspace_label`, `graph_model_lane_on_resume`, `input_bar`, `key_signals`, `language_bar_line`, `language_view_bars`, `language_view_turns`, `language_view_deviation_and_ribbons` | none |
| `gates/electron_main/` | 3: `startup_health_probe`, `navigation_filter_and_content_policy` (two claims split from `health_nav_characterization`), `invariant_signals` | none |
| `gates/hosts/` | 1: `four_windows_load` (split) | `window_boot_measure.ts` (~260), `four_windows_report.ts` (~190) |
| `gates/orchestration/` | 2: `handoff_live`, `image_attachment_claude_live` | none |

The split modules:

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `gates/hosts/four_windows_load.ts` | Gate (four windows) | the run: windows opened one by one, panes streaming, editors exercised, the extra turn, the reload, one close, the quit; the exit code | the gate's `Win` table and session-owner map | `window_boot_measure`, `four_windows_report`, `library/` | 280 |
| `gates/hosts/window_boot_measure.ts` | Boot measure | when a window counts as booted: `WINDOW_BOOTED` and the four boot loaders, each read from resource timing, the client boundary and the controller's signal, within 5 s of `WINDOW_OPENED` or the reload call | none | `library/trace_reading`, `library/window_load` (part 2's name for `lib/window_load.ts`) | 260 |
| `gates/hosts/four_windows_report.ts` | Report (four windows) | how a request is named by window and pane, the queue-time table, the trace counts, the verdict lines | none | `library/step_verdicts`, `library/trace_reading` | 190 |
| `gates/electron_main/startup_health_probe.ts` | Gate (health probe) | part 1: the fake daemon, the poll answers, gaps, the cut poll, the start order, the never-up box and `INVARIANT_BROKEN T2`; plant `health` | the fake daemon's scratch folder | `library/planted_host`, `library/trace_reading`, `library/main_process_driving` | 300 |
| `gates/electron_main/navigation_filter_and_content_policy.ts` | Gate (navigation and policy) | parts 2 and 3: the other-origin server, the links and `window.open`, `NAVIGATION_BLOCKED` in order, the page's five directives; plants `is-external`, `csp` | the other-origin server | the same | 330 |

Both gate names say the claim; "characterization" says how the gate was written, not what it holds.

### 2.3 Measurement: `harness/measurements/record_view_frame_profile.ts`

`fold_frame_profile.ts`, renamed: "fold" names a projection, which master section 4 calls a View. It keeps its CDP profile summary (`summarize`, `stackOf`, `table`, lines 81-120) and its page-side frame driver (54-75), which is a sampler of the same kind as part 1's `frame_sampler.ts` and moves there in T2A-7. About 200 lines after T4's copies leave. It imports `library/long_pane_views` (part 2), `library/long_record_build`, `library/run_folder`, `library/statistics`.

## 3. The mapping

One row per file of `../coverage/reading/part-test-harness-2a.txt`, 16 rows, paths as listed. Targets are relative to `substrate-ui/`. "Move" is checked as a move: the body unchanged but for imports, the gate skeleton (part 1's T8) and the helper call sites part 1's T4 and this part's T2A-2 replace, each excluded by the card's stated diff.

| Path | Goes to | Action | Reason |
|---|---|---|---|
| `substrate-ui/harness/shakeout/first_run_footer.ts` | `harness/gates/window/first_run_footer.ts` | move (T8) | the footer's three spans before a session, after a turn and after the end, and the first-run sheet (lines 3-10); window behaviour; 145 lines at 100 columns |
| `substrate-ui/harness/shakeout/fixtures/write_session_shapes.py` | `harness/library/session_shapes.py` | rewrite (T2A-3) | a fixture writer run by four gates in two folders (controller: `golden_master`, `both_session_shapes`; window: `action_signals`, `tool_output_toggle`), so it is library; code, not the frozen data ruling 15 excludes; imports `substrate_boundary` (lines 31-45), which O-16 deletes |
| `substrate-ui/harness/shakeout/fold_frame_profile.ts` | `harness/measurements/record_view_frame_profile.ts` | move (T7), then rewrite (T2A-7) | prints a profile and asserts nothing (lines 19-20); "fold" is a retired word for a View; `describeRecord` (38-50) to `long_record_build`, `nearest` (79) to `statistics`, `FRAME_DRIVER` (54-75) to `frame_sampler` |
| `substrate-ui/harness/shakeout/four_windows_load.ts` | `harness/gates/hosts/four_windows_load.ts` (1-115, 364-379, 456-533); `harness/gates/hosts/window_boot_measure.ts` (168-362); `harness/gates/hosts/four_windows_report.ts` (116-146, 152-166, 381-454); `library/step_verdicts.ts` (147-150); `library/trace_reading.ts` (233-262) | rewrite (T2A-5) | 756 lines at 100 columns; one claim (the shared six-connection pool under several windows, lines 3-8) whose boot timing and report are separable decisions |
| `substrate-ui/harness/shakeout/git_workspace_label.ts` | `harness/gates/window/git_workspace_label.ts` | move (T8) | the records page labels a git folder "git" (lines 3-4); its `git init` (25) to `scratch_repository` |
| `substrate-ui/harness/shakeout/graph_model_lane_on_resume.ts` | `harness/gates/window/graph_model_lane_on_resume.ts` | rewrite (T2A-11) at today's path in stage 3, then move (T8) | the graph's model lane after an end and a resume (lines 3-14); its record holds one `SessionEnded` per end and resumes past them, which ruling 6 changes |
| `substrate-ui/harness/shakeout/handoff_live.ts` | `harness/gates/orchestration/handoff_live.ts` | move (T8), then rewrite (T2A-10) | the handoff setting's text reaches the prompt on a real model (lines 3-12), an orchestration rule; calls `substrate handoff` (50) and `substrate_boundary` (54, 59) |
| `substrate-ui/harness/shakeout/health_nav_characterization.ts` | `harness/gates/electron_main/startup_health_probe.ts` (1-58 for its part, 60-95, 157-342, 573-602 for its plants); `harness/gates/electron_main/navigation_filter_and_content_policy.ts` (1-58 for its parts, 137-155, 344-571, 573-602 for its plants); `library/planted_host.ts` (97-120); `library/main_process_driving.ts` (122-135); `library/trace_reading.ts` (87-95) | rewrite (T2A-6) | 768 lines at 100 columns; main's health probe and main's navigation filter with the page's policy are two claims (part 1 against parts 2-3, lines 11-47) |
| `substrate-ui/harness/shakeout/image_chip_claude.ts` | `harness/gates/orchestration/image_attachment_claude_live.ts` | move (T8) | an image chip goes by reference and the model opens it (lines 3-11), the by-reference rule part 1 also places in orchestration; live roster, in no script, entered in the `live` set; `until` (29-35), the repository (57-62), the run folder (53-56), the trace reads (110-116) to the library; `solidPng` (37-50) to `pixel/png.ts` |
| `substrate-ui/harness/shakeout/input_bar.ts` | `harness/gates/window/input_bar.ts` | move (T8) | one input bar in both views (lines 3-15) |
| `substrate-ui/harness/shakeout/invariant_signals.ts` | `harness/gates/electron_main/invariant_signals.ts` | move (T8) | main's runtime checker writes `INVARIANT_BROKEN` (lines 3-21); ruling 14 gives the checker's spec to Electron main; `mainRecords` (31-38) to `trace_reading` |
| `substrate-ui/harness/shakeout/key_signals.ts` | `harness/gates/window/key_signals.ts` | move (T8) | the window's keymap writes `KEY_ROUTED` (lines 3-9) |
| `substrate-ui/harness/shakeout/language_bar_line.ts` | `harness/gates/window/language_bar_line.ts` | move (T8) | the bar line names its settings and carries shifts (lines 3-18); `type` and `BAR` to `language_driving` |
| `substrate-ui/harness/shakeout/language_lens_bars.ts` | `harness/gates/window/language_view_bars.ts` | move (T8) | the language View's bars (lines 3-9); "lens" is a retired word; `type`, `turn`, `visible`, `BAR` to `language_driving` |
| `substrate-ui/harness/shakeout/language_lens_turns.ts` | `harness/gates/window/language_view_turns.ts` | move (T8) | the language View's turns stream (lines 3-9); its helpers to `language_driving` |
| `substrate-ui/harness/shakeout/language_lens_views.ts` | `harness/gates/window/language_view_deviation_and_ribbons.ts` | move (T8) | the deviation and ribbons views (lines 3-10); "lens" retired, and "views" alone does not say which; its helpers to `language_driving` |

## 4. The checks

Each runs from `substrate-ui/`. Counts are today's; each must reach the stated value at its card and never rise.

1. **Every row mapped.** `python3 -c "import sys; p=open('process/planning/2026-12-10-master-refactor/coverage/reading/part-test-harness-2a.txt').read().split(); t=open('process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2a.md').read(); m=[x for x in p if '| \`'+x+'\` |' not in t]; print(len(p),'files',len(m),'unmapped',m); sys.exit(bool(m))"` prints `16 files 0 unmapped`.
2. **Size.** `for f in harness/shakeout/four_windows_load.ts harness/shakeout/health_nav_characterization.ts; do awk '{l=length($0); s+=(l==0)?1:int((l+99)/100)} END{print FILENAME, s}' $f; done` prints 756 and 768 today; after T2A-5 and T2A-6 the same command over `harness/gates/hosts/*.ts harness/gates/electron_main/*.ts` prints nothing over 499.
3. **No `substrate_boundary` in the harness.** `grep -rln "substrate_boundary" harness` prints `harness/shakeout/fixtures/write_session_shapes.py` and `harness/shakeout/handoff_live.ts` today; nothing after T2A-3 and T2A-10, before O-16.
4. **One copy of each helper.** After T2A-2, each prints 0:
   - `grep -rlE "function mainRecords|readFileSync\(join\(traces, boot, \"(main|server)\.jsonl\"" harness/gates harness/measurements | wc -l` (4 today in this part)
   - `grep -rlE "^const BAR = |async function (type|turn)\(win" harness/gates | wc -l` (4 today)
   - `grep -rl "function solidPng" harness | grep -v pixel/png.ts | wc -l` (1 today)
   - `grep -rl "function plantedApp\|function plantedHost" harness | grep -v library/planted_host.ts | wc -l` (2 today, one in each part)
   - part 1's check 4 over the whole harness, which these files raise by the counts of section 1's table.
5. **Retired words in file names.** `ls harness/gates/*/ harness/measurements/ | grep -E "lens|fold|characterization"` prints nothing after T14 (5 files today in this part).
6. **Contracts.** Part 1's check 5, with the named product list extended for these gates: `web/vm/signals\.gen`, `electron/signals\.gen`, `web/vm/language_measures\.gen`, `web/vm/types`, `web/reveal/language_lens` (renamed with the window layer's rename, ruling 14's rule that the list changes in the renaming card).
7. **Sets hold their count.** `npx tsx harness/run_gates.ts --set electron` passes the 12 of this part that `gates:electron` runs today, the health gate counted as its two halves (13); `--set load` adds `four_windows_load` at `WINDOWS=1 PANES=2` (its passing size, line 55); `--set live` adds `image_attachment_claude_live`; `npm run gate:health-nav` runs both halves; `NAV_PLANT=is-external`, `=health`, `=csp` each still exit 1.
8. **The fixture's four callers.** `grep -rn "shakeout/fixtures/write_session_shapes" harness` prints nothing after T2A-3 (4 today), and `golden_master`, `both_session_shapes`, `action_signals`, `tool_output_toggle` each pass alone.

## 5. The cards, in order

Before stage 10 a card here edits each gate at today's path and under today's name, and a file it splits off sits beside its source (part 1, section 1.4, "Where a gate stands before stage 10"); a `harness/gates/<layer>/` path below is where the stage-10 move puts the file. Gates that pin today's behaviour and must assert the fixed one land red in `gate_index.ts`'s `known_failing` set with their expiry card (part 1, T21).

Owners of data first, then the functions that use them. Each runs alone, against the checks it names. Part 1's T4, T7 and T8 carry this part's files in the same commits as part 1's: the folder orders of T8 gain `electron_main` (+2), `orchestration` (+2), `window` (+9), `hosts` (+1, after T2A-5).

**T2A-1. The checks.** Checks 1, 3, 4 and 5 go into part 1's `scripts/check_harness_shape.py` and `scripts/check_layer_plan_rows.py` in report mode. Graded by matching section 4's counts.

**T2A-2. Fields: the helpers of section 2.1 (rewrite of call sites).** One helper per commit, inside part 1's T4: `mainRecords`, `serverRecords`, `wallsOf` and `openedWindows` into `trace_reading`; `closeAndWait` into `main_process_driving`; `describeRecord` into `long_record_build`; `nearest` into `statistics`; `printVerdicts` into `step_verdicts`; `solidPng` into `pixel/png.ts`; `untilSettled` callers. Then `language_driving.ts` made by moving `language_lens_bars.ts:18-33` and the other three calling it. Owner of data: none new. Gates: each gate whose copy is replaced, alone; check 4 reaches 0 for that helper in its commit.

**T2A-3. The harness and the scripts leave `substrate_boundary` (rewrite; one card for T2A-3, T2A-10, 2b H2b-8 and 2f F9, sprint 234).** `git mv harness/shakeout/fixtures/write_session_shapes.py harness/library/session_shapes.py`; its imports (lines 31-45) become `substrate`'s public names (`Producer`, `Topology`, `Initial`, `all_completed`, `Runtime`, the Event kinds) and orchestration's session registry, and the `sys.path` insert with its history comment (25-29) is replaced by running it as a module (`uv run python -m harness.library.session_shapes`, or a package path part 2 names). The four callers' command lines change in the same commit. Spec: lines 3-9 (two sessions, the same two turns, valid and attachable). Gates: `golden_master -- --compare`, `both_session_shapes`, `action_signals`, `tool_output_toggle`. Must land before orchestration's O-16 and after stage 3's public API. Amended 2026-12-13: needs building blocks B16 (the public names) and orchestration O-8 (the file already imports `Sessions` from `orchestration.sessions`). Its other names come from `orchestration.vocabulary.events` (`UserMessage`, `ModelReply`, `Park`, `Returned`, `SessionWarning`) and `substrate.agents.tool_loop.events` (`FinalAnswer`, `ToolCall`, `ToolResult`). The file's path is also written in `scripts/check_shape.py` (lines 100-102) and `scripts/baselines/names.json` (line 131), and this card changes both. Amended 2026-12-13 (sprint 234): the four cards changed 21 lines that name `substrate_boundary` in six files (`git grep -c substrate_boundary` over `write_session_shapes.py` 2, `handoff_live.ts` 2, `prompt_after_change.py` 1, `topologies_live.ts` 1, `scripts/read_trace.py` 1, `scripts/gen_kinds.py` 14), each reviewed on its own for lines of the same kind, and O-16 waited on all four. They are one card, with the gates of all four: `handoff_live` on the live roster prints both counts (the two `python -c` programs at `handoff_live.ts:86` and `:102` read `read_record` from `substrate` and `HANDOFF_TEXTS`, `HandoffPosition` from `orchestration.vocabulary.controls`); `prompt_after_change` (H2b-8: `read_record` from `substrate`, run with `uv run --project ../substrate`); `applications_live`, and `gen_kinds.py --check` exits 0 with the four `.gen.ts` files unchanged (F9: `topologies_live.ts:179`, `read_trace.py:54` and `gen_kinds.py`'s seventeen names; F14 renames `gen_kinds.py` in stage 10). It needs building blocks B16 and B19, orchestration O-8 and O-14, and H2b-4. The gate fails before the work: `git grep -c substrate_boundary -- harness/shakeout scripts/read_trace.py scripts/gen_kinds.py scripts/check_shape.py` prints the six files with their counts, and prints none after.

Amended 2026-12-13 after sprint 247 review: T2A-3 also migrates `harness/observation/scene.py` and `harness/observation/scenes_attachments.py` from the seam to public `substrate.read_record`, preserving record ordering and decoded attachment payloads. Verify observation-tool specs and unchanged deterministic attachments-scene recordings before O-16 deletes the seam. The remaining embedded reader in `harness/file_service_parity.ts` moves in the same card, with its existing parity gate unchanged. H-18 precedes this shared-file change, preserving its already-landed permission and stale-write assertions. This reader leaves O-16b early; the observation and parity readers preserve default blob resolution.

~~**T2A-4. Names.** The renames of section 3 land in their move cards; this card checks them.~~ **Merged into test harness part 1 T14**, which checks every layer's names. Check 5 is T14's gate.

**T2A-5. `four_windows_load` under 500 (rewrite).** Split per its row, after T2A-2 has taken its trace and verdict copies. Spec: its header (lines 3-57): the bounds, exit codes 0, 1 (the budget) and 2 (a step failed with nothing pending), both turn modes. Gates: `WINDOWS=1 PANES=2` passes in `node` and `WINDOWS=1 PANES=1` in `window` (lines 50-55); `WINDOWS=4 PANES=3` still exits 1 with the pending requests named, as today.

**T2A-6. The health gate as two claims (rewrite).** Split per its row, after T13 has made `planted_host.ts`. Each half keeps its plants: `NAV_PLANT=health` fails `startup_health_probe`; `NAV_PLANT=is-external` and `=csp` fail `navigation_filter_and_content_policy`; with no plant both exit 0. Spec: the header (lines 3-57). Gate: each half alone, and each plant.

**T2A-7. The profile's frame driver into the sampler (rewrite).** `FRAME_DRIVER` (lines 54-75) moves to part 1's `frame_sampler.ts` beside its "synthetic stream frames into a pane"; the measurement calls it. Gate: `PROFILE_FRAMES=5 DRAWFREE_RECORD=<kept record> npm run profile:fold-frame` (script renamed `profile:record-view-frame`) prints the frame line and both tables.

**T2A-8. The index.** Each gate, the measurement and the fixture entered in `gate_index.ts` (part 1, T21) with its set (check 7). Gate: `scripts/check_gate_index.py` (part 1, T21).

### The defects, each its own card

**T2A-9. The profile writes into a folder it never makes.** `fold_frame_profile.ts:184-185` writes `runs/packaged/sprint-724/frame-*.cpuprofile` with `writeFileSync` and no `mkdirSync`; on a checkout without that folder the whole run (a fold of up to 300 s, line 32) ends in "could not run", exit 2, after the numbers were printed. Fix: the path from `run_folder`, which makes the folder. Gate: the tool run with `runs/packaged/sprint-724` absent exits 0 and the file exists.

~~**T2A-10. `handoff_live` calls two things the refactor removes (rewrite).** It runs `uv run --project ../substrate substrate handoff <record>` (line 50), a verb ruling 8 moves to substrate-ui, and two `python -c` programs importing `substrate_boundary` (54, 59), which O-16 deletes. Fix: the substrate-ui command line's `handoff` verb, and the record read through `substrate`'s public `read_record` with the handoff texts from orchestration. Amended 2026-12-13: the verb half has landed with building blocks B19: `harness/shakeout/handoff_live.ts` runs `python -m command_line handoff` (line 50) and `command_line/handoff.py` is the verb. What remains is the two `python -c` programs (lines 86 and 102), which read `read_record` from `substrate` and `HANDOFF_TEXTS`, `HandoffPosition` from `orchestration.vocabulary.controls`; it lands before O-16. Gate: `handoff_live` on the live roster prints both counts.~~ **Merged into T2A-3 (sprint 234).**

**T2A-11. The resumed-session graph under ruling 6 (rewrite).** `graph_model_lane_on_resume.ts` builds a record by turn, end, turn, end, reload, turn (lines 43-56) and asserts a model lane on every row after the first `SessionEnded` and three side-graph segments (69-84). Under ruling 6 each turn on an ended session starts a new run with `RunStarted.previous_run_id`; the claim stands, but what marks a stretch's end in the record changes with B9. The rewrite names the event that closes a stretch under B9 and keeps three segments. It lands in stage 3 before B9, red on today's record, at `harness/shakeout/graph_model_lane_on_resume.ts`, entered in `known_failing` with expiry card building blocks B9; B9 needs this card and its commit removes the entry. Needs part 1 T21. Spec: B9's record shape. Gate: this gate red and reported before B9, green after.

**T2A-12. Defects the full read found in the product, for their layers.** Each lands a red or pinned gate here, and the owning layer's card fixes it.
- **Hosts and window: several windows share one six-connection pool.** "Today it exits 1 with four windows of three panes: twelve streams and twelve held turns compete for six connections" (`four_windows_load.ts:54-55`; the shared session, lines 3-6). Master section 8's defect list does not name it; controller card 15 (one Follower by record root) reduces streams per record, not per window. Controller card 22 (stage 2) runs the gate at 4 x 3 and owns the outcome; the gate stays out of every set until card 22 passes it, then joins `electron`.
- **Electron main: an unreachable value.** `NAVIGATION_BLOCKED`'s `file` kind is "unreachable today" from an http page (`health_nav_characterization.ts:33-38`). The Electron main plan either reaches it (stage 8's `loadFile` page) or the vocabulary drops it; the gate pins today's six records (350-353) until then.
- **Window: retired words in the page's contract.** Three gates select by `data-lang-*` and import `web/reveal/language_lens` (`language_lens_bars.ts:14`, `language_lens_turns.ts:14`, `language_lens_views.ts:15`); the window layer's rename of the language "lens" to a View carries these imports and the gates' strings in the same commit.

## 6. Needs from other layers, and contradictions

**Needs.**
- **Part 2 of this layer:** `harness/library/` by move (part 2b's H2b-2 and H2b-3), with homes for `lib/window_load.ts` (`Network`, `Steps`, `until`, `watchDaemon`, used by `four_windows_load.ts:64-67`, `health_nav_characterization.ts:67`, `language_bar_line.ts:24`), `lib/long_pane_views.ts` (`fold_frame_profile.ts:27`), `lib/daemon_api.ts` and `lib/scratch.ts`; a Python file in `harness/library/` (T2A-3), or a folder it names for one; `gate_runner.ts`, `gate_index.ts`, `check_names.py`.
- **Part 1 of this layer:** `planted_host.ts` (T13) before T2A-6; `frame_sampler.ts` and `long_record_build.ts` (T11, T12) before T2A-7.
- **Building blocks:** the public API (stage 3) before T2A-3: `Producer`, `Topology`, `Initial`, `all_completed`, `Runtime`, `read_record` and the Event kinds the fixture writes, including the pre-v0.3 `FinalAnswer` and `Park` (`write_session_shapes.py:33-44`), which must stay importable for the old shape; B9's record shape for T2A-11.
- **Orchestration:** `SessionRegistry.create` by public name (fixture line 131); `HANDOFF_TEXTS` and `HandoffPosition` (`handoff_live.ts:54`).
- **Daemon:** the `handoff` verb in substrate-ui's command line (ruling 8; T2A-10); `/api/session/<id>/language` unchanged in shape, which four gates compare against (`language_lens_bars.ts:71`, `language_lens_turns.ts:50`, `language_lens_views.ts:58`, the stub at `language_bar_line.ts:45-54`).
- **Controller:** card 22, the four-windows check, owns the pool defect (T2A-12).
- **Electron main:** `pollHealth`, `isExternal` and the strings the plants replace (`health_nav_characterization.ts:548, 576`) keep their text, or the plant card moves with them; `planted_host` refuses when the edit point moved.
- **Controller:** the rename of `__vm` and `__vmSignals`, by replace in the gates' page strings (part 1 check 6).

**Contradictions with the master plan, from the full read.**
1. **Ruling 15 ("the checks exclude `harness/fixtures/`") against `harness/shakeout/fixtures/write_session_shapes.py`.** The ruling's reason is frozen data; this file is 150 lines of code that imports the kernel (lines 31-45, 108-120) and four gates run it. It must not sit under an excluded `fixtures/` path; T2A-3 moves it to `harness/library/`.
2. **Section 7 ("`substrate_boundary.py` does not exist") and O-16 against the harness.** `write_session_shapes.py:31-45` and `handoff_live.ts:54, 59` import it. The master plan's stage 5 deletes it last; these two callers are outside orchestration's scope and break the gates `golden_master`, `both_session_shapes`, `action_signals`, `tool_output_toggle`, `handoff_live` unless T2A-3 and T2A-10 land first.
3. **Ruling 8 (`handoff` goes to substrate-ui) against `handoff_live.ts:50`,** which runs `substrate handoff` from the substrate project. Stage 6 breaks the gate unless T2A-10 lands in the same card.
4. **Section 7 ("Gates import only their own folder, their library and a named list of product modules").** These gates import five generated or product modules (`web/vm/signals.gen` in `four_windows_load.ts:62, 68`, `language_bar_line.ts:22`; `electron/signals.gen` in `health_nav_characterization.ts:64`; `web/vm/language_measures.gen` and `web/reveal/language_lens` in the three language View gates; `web/vm/types` in `language_lens_turns.ts:15`). The named list must hold them (check 6).
5. **Master section 8's defect list against `four_windows_load.ts:54-55`.** A known failing claim, the shared connection pool across windows, has no fixing card in the master plan (T2A-12).
6. **Master section 4 ("View replaces fold, index, derive, lens and snapshot") against every gate here.** All 14 read `window.__vm.get(n).snapshot()`, and three import `language_lens`; renaming the gates' files (T2A-4) is this layer's, but the page global's `snapshot()` and the product module are the controller's and window's renames, carried into the gates' strings by replace in those cards.
