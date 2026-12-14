# PLAN: the master refactor, test harness and tooling, part 2d

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md`, bound by its goal, principles, nouns and the rulings of its section 6. Scope: the 33 files of `../coverage/reading/part-test-harness-2d.txt`. Names of library modules, gate folders and card kinds follow `PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (cited as "part 1"). Cards here are headed `D1` to `D15`, with `D7a`, and cited in prose as `TH2d-D1` to `TH2d-D15` (the card lists: `test harness 2d D<n>`), so they do not collide with part 1's `T` cards, the master plan's `H` cards or Electron main's defect cards.*

## 1. Read in full: 33 of 33 files

Every listed file was read with `Read`, start to end, no file over the cap. Also read in full: the master plan (164 lines) and part 1 (305 lines). The old test-harness draft was not read. Facts taken by command only: each file's line count at 100 columns (`max(1, ceil(columns / 100))` per line), the existence of `daemon/` and of `harness/fixtures/code/memchr.rs`, the file list of `harness/shakeout/lib/`, and `grep` of `electron-builder.config.js` for `daemon` (lines 75, 93: `"daemon/**"`).

**What the 33 files are.**

- **Gates, 27 files.** Each launches Electron (all but `packaged_app_smoke.ts` and `resume_ended_session.ts` through `launchArgs`), asserts, and exits 0 or 1. Two of them are live-roster gates (`reply_code_claude.ts:18`, `no_default_model.ts:19`); `resume_ended_session.ts` runs a real model unless `SMOKE_DRIVER=deterministic` (lines 15-16); `packaged_app_smoke.ts` runs the app's default real model (lines 49-50).
- **Flows, 2 files.** `refused_open.ts` and `refused_turn.ts` each `export const flow: Flow` with `declared` tags and return `{ emitted, defects }` (`refused_open.ts:11-65`, `refused_turn.ts:12-58`). They launch nothing and never exit.
- **Diagnosis probes, 3 files.** `probes/choose_folder_live.ts` ("Diagnosis probe (not a gate)", line 3), `probes/edit_menu_probe.ts` and `probes/vim_mode_probe.ts` print and assert nothing.
- **The flow runner, 1 file.** `run.ts` walks the flows of three axes, runs each N times, writes a report, and owns the shakeout server (lines 4-5, 28-62).
- **One gate, `packaged_app_smoke.ts`, is the packaged build's own check**: bundle present, fresh, signed (lines 137-172), its `resourcesPath` and interpreter (204-215, 354-361), and no orphan backend (367-378).

**Helpers written again in these files**, each already named by part 1's library:

| Helper | Files here | Part 1 home |
|---|---|---|
| `until<T>(win, what, read, ok, ms)` | `narrow_text.ts:22-28`, `sent_message_chips.ts:25-31` | `window_reading.untilSettled` |
| `returned(win)`, the turn's `Returned` count | `narrow_text.ts:21`, `sent_message_chips.ts:24` | `record_reading` |
| a menu item clicked in main | `narrow_text.ts:37-40`, `new_window.ts:17-23`, `pane_grid.ts:46-48`, `pane_signals.ts:54`, `record_open_signals.ts:41` | `main_process_driving` |
| the stubbed `dialog.showOpenDialog` / `showMessageBox` | `record_open_signals.ts:38-40`, `probes/choose_folder_live.ts:21-23`, `renderer_crash_recovery.ts:42-46` | `main_process_driving` |
| the window's content size set in main | `narrow_text.ts:60, 82`, `pane_grid.ts:60`, `records_box_width.ts:22`, `records_workspace_box.ts:45`, `reply_code_blocks.ts:109`, `reply_code_claude.ts:26`, `sent_message_chips.ts:49`, `side_graph_scroll.ts:56` | `main_process_driving` |
| `APP_BOOTED` packaged read from `main.jsonl` | `narrow_text.ts:91-94`, `sent_message_chips.ts:85-86`, `session_hunks.ts:77-78` | `trace_reading`, `run_folder` |
| a trace file read from the last boot folder | `narrow_text.ts:91-93`, `pane_signals.ts:79-81`, `renderer_crash_recovery.ts:19-24`, `sent_message_chips.ts:80-82`, `session_hunks.ts:66-68` | `trace_reading` |
| the screenshots folder `runs/packaged/sprint-N-...` | `narrow_text.ts:48-50`, `reply_code_blocks.ts:100-101`, `reply_code_claude.ts:19-20`, `sent_message_chips.ts:35-37` | `run_folder` |
| a scratch git repository | `sent_message_chips.ts:38-42`, `session_hunks.ts:24-28`, `probes/vim_mode_probe.ts:11-14` | `scratch_repository` |
| a session record's `events-*.jsonl` read from disk, with `$blob` payloads resolved | `session_prompt_once_across_restart.ts:42-57` | `record_reading` (gains the `$blob` read) |
| a raw `fetch` to the daemon | `reply_code_blocks.ts:83` | `daemon_client` |

**Page globals part 1 does not list.** Part 1's check 6 names `__vmTape`, `__substrateEditor`, `__substrateFind`, `__substrateStream`, `__routeDeadlines`, `__windowLinkObserver`. These files read four more: `__substrateSettings` (`reveal_keys.ts:13-15`, `reveal_timing.ts:53`), `__substrateInputBar` (`sent_message_chips.ts:60`, which writes the store), `__substrateStudio` (`page_signals.ts:48`) and `__substrateCodeParses` (`reply_code_blocks.ts:168`). `__vmTape` is read by `run_panes.ts:51`, `__substrateEditor` by `probes/vim_mode_probe.ts:27`.

## 2. The target these files feed

No new library module. Every helper above has a home in part 1's section 1.1 or in part 2's library; this part's files call them. Part 2's own modules are named by what part 1 calls them (`launch`, `binding`, `window_reading`, `trace_reading`, `step_verdicts`, `daemon_client`, `scratch_folders`, `pane_driving`, `gate_runner`, `gate_index`, `run_flows.ts`). Four `lib/` files these gates import have no name in part 1; section 6 asks part 2 for them under these proposed names:

| Today | Proposed library module | Used here by |
|---|---|---|
| `lib/procs.ts` (`backendPids`) | `harness/library/backend_processes.ts` | `packaged_app_smoke.ts:71, 93-95` |
| `lib/window_load.ts` (`watchDaemon`, `sessionApi`, `readsNotAtDaemon`) | `harness/library/daemon_relay.ts` | `session_action_signals.ts:23`, `session_hunks.ts:17` |
| `lib/transcript_reveal.ts` (`revealByWheel`) | `harness/library/transcript_scrolling.ts` | `reply_code_blocks.ts:31`, `reply_code_claude.ts:12`, `sent_message_chips.ts:18` |
| `lib/flow.ts`, `lib/client.ts`, `lib/server.ts`, `lib/report.ts` | `harness/library/flow.ts`, `node_client.ts`, `shakeout_server.ts`, `flow_report.ts` | `run.ts:7-11`, `refused_open.ts:7-9`, `refused_turn.ts:8-10` |

### 2.1 One new folder: `harness/probes/`

| Path | Noun | Decision hidden | State it alone writes | May import | Lines at 100 columns |
|---|---|---|---|---|---|
| `harness/probes/` (folder) | Probe | none of its own: a probe prints what it sees and asserts nothing; it is in no gate set and no `package.json` script | the scratch folders it makes | `harness/library/` only | 3 files, 145 + 27 + 52 |

A probe is not a measurement: a measurement prints numbers a person compares across runs (part 1, section 0); a probe prints a log for one diagnosis. Placing the three under `harness/measurements/` would put logs beside baselines.

### 2.2 Where the gates go

Gate folders are part 1's (section 1.4). Each gate's body moves; its skeleton becomes `runGate(name, body)` (part 1, T8).

| Folder | Gates from this part | Lines at 100 columns, today |
|---|---|---|
| `harness/gates/window/` | 19: `narrow_text`, `no_default_model`, `one_top_bar`, `page_signals`, `pane_grid`, `pane_signals`, `record_open_signals`, `records_box_width`, `records_keys`, `records_workspace_box`, `reply_code_blocks`, `reply_code_claude`, `reveal_keys`, `reveal_timing`, `run_panes`, `sent_message_chips`, `session_action_signals`, `session_start_line`, `side_graph_scroll` | largest `reply_code_blocks` 238 |
| `harness/gates/electron_main/` | 3: `new_window`, `renderer_crash_recovery`, `packaged_application_smoke` | `packaged_application_smoke` 421 |
| `harness/gates/controller/` | 2: `reply_interleave`, `resume_after_two_ends` | 97 |
| `harness/gates/orchestration/` | 2: `resume_ended_session`, `session_prompt_once_across_restart` | 174 |
| `harness/gates/hosts/` | 1: `session_hunks` | 124 |

That is 27 gates; every target stays under 500 lines at 100 columns.

## 3. The mapping

One row per file of `../coverage/reading/part-test-harness-2d.txt`, 33 rows, paths exactly as listed. Targets are relative to `substrate-ui/`. "Move" is checked as a move (part 1, check 7): body unchanged but for imports, the skeleton T8 replaces, and the helper call sites T4 rewrites.

| Path | Goes to | Action | Reason |
|---|---|---|---|
| `substrate-ui/harness/shakeout/narrow_text.ts` | `harness/gates/window/narrow_text.ts` | move (TH2d-D3) | the session line and bar line fit their column in two layouts (lines 3-10); `until`, `returned`, `menu`, the run folder and the `APP_BOOTED` read (21-40, 48-50, 91-94) go to the library |
| `substrate-ui/harness/shakeout/new_window.ts` | `harness/gates/electron_main/new_window.ts` | move (TH2d-D4) | Electron's menu model, New Window, Close Window and `activate` (lines 3-9) are main's; `clickMenu` (17-23) to `main_process_driving` |
| `substrate-ui/harness/shakeout/no_default_model.ts` | `harness/gates/window/no_default_model.ts` | move (TH2d-D3) | no model chip in the top bar and no lit default row in the picker (lines 3-11); live roster, entered in the `live` set |
| `substrate-ui/harness/shakeout/one_top_bar.ts` | `harness/gates/window/one_top_bar.ts` | move (TH2d-D3) | one top bar, its inset, its drag region, the focused pane's name (lines 3-14) |
| `substrate-ui/electron-builder.config.js` | `electron-builder.config.js` | stays; read by TH2d-D11 | the packaged bundle's contents and signing (`files` at line 84, `extraResources`, `notarize`); electron-builder reads it from the repository root, `scripts/release.sh:97` runs it, and the packaged smoke lists it among its freshness inputs (`packaged_app_smoke.ts:153`). It is the package's configuration, not a test; it is mapped here because D11 derives the smoke's inputs from its `files`. Added after the full review: absent from `part-test-harness-2d.txt` |
| `substrate-ui/harness/shakeout/packaged_app_smoke.ts` | `harness/gates/electron_main/packaged_application_smoke.ts` | move (TH2d-D4), then TH2d-D11 | the packaged bundle: fresh, signed, its own interpreter, real input, no orphan backend (lines 29-58); "app" is not a word (part 1, T14); its freshness list misses `daemon/` (TH2d-D11) |
| `substrate-ui/harness/shakeout/page_signals.ts` | `harness/gates/window/page_signals.ts` | move (TH2d-D3) | four `PAGE_DRAWN` in order (lines 3-8); reads `__substrateStudio` (48), which goes through `window_reading` |
| `substrate-ui/harness/shakeout/pane_grid.ts` | `harness/gates/window/pane_grid.ts` | move (TH2d-D3) | the pane grid's splits, gutter drag and closes (lines 3-12); imports `web/app/derive/panes` `dragCols` (16), which goes on the gates' named product list |
| `substrate-ui/harness/shakeout/pane_signals.ts` | `harness/gates/window/pane_signals.ts` | move (TH2d-D3) | the window's pane records and `PANE_DRAWN` (lines 3-19); its trace read (75-81) to `trace_reading`; its `current.json` read (27) stays |
| `substrate-ui/harness/shakeout/probes/choose_folder_live.ts` | `harness/probes/choose_folder_live.ts` | move (TH2d-D6) | "Diagnosis probe (not a gate)" (line 3); prints a log, asserts nothing |
| `substrate-ui/harness/shakeout/probes/edit_menu_probe.ts` | `harness/probes/edit_menu.ts` | move (TH2d-D6) | prints the Edit menu's items (line 3); the folder says "probe", so the name drops it |
| `substrate-ui/harness/shakeout/probes/vim_mode_probe.ts` | `harness/probes/editor_vim_mode.ts` | move (TH2d-D6) | prints the editor's vim mode after each key (line 3); its git init (13) to `scratch_repository`, its `__substrateEditor` read (27) to `window_reading` |
| `substrate-ui/harness/shakeout/record_open_signals.ts` | `harness/gates/window/record_open_signals.ts` | move (TH2d-D3) | three `RECORD_OPENED` in order in pane 1's context (lines 3-10); dialog stub and menu click (38-41) to `main_process_driving` |
| `substrate-ui/harness/shakeout/records_box_width.ts` | `harness/gates/window/records_box_width.ts` | move (TH2d-D3) | the records page's box matches the picker's (lines 3-6) |
| `substrate-ui/harness/shakeout/records_keys.ts` | `harness/gates/window/records_keys.ts` | move (TH2d-D3) | the records page takes the picker's keys (lines 3-8) |
| `substrate-ui/harness/shakeout/records_workspace_box.ts` | `harness/gates/window/records_workspace_box.ts` | move (TH2d-D3) | the records page's box style and centred column (lines 3-7) |
| `substrate-ui/harness/shakeout/refused_open.ts` | `harness/flows/refused_open.ts` | move (TH2d-D2) | a flow (lines 11-65), run by `run_flows.ts` in axis A (`run.ts:42`); the unused `ServerHandle` import (8) drops with the import rewrite |
| `substrate-ui/harness/shakeout/refused_turn.ts` | `harness/flows/refused_turn.ts` | move (TH2d-D2) | a flow (lines 12-58), axis A (`run.ts:41`); unused `ServerHandle` import (9) drops |
| `substrate-ui/harness/shakeout/renderer_crash_recovery.ts` | `harness/gates/electron_main/renderer_crash_recovery.ts` | move (TH2d-D4) | main's `render-process-gone` dialog and `RENDERER_*` records in `main.jsonl` (lines 3-10); `mainRecords` (19-24) to `trace_reading`; dialog stub (42-46, 59-64) to `main_process_driving` |
| `substrate-ui/harness/shakeout/reply_code_blocks.ts` | `harness/gates/window/reply_code_blocks.ts` | move (TH2d-D3) | fenced code drawn in a reply, open and closed (lines 3-21); its `post` (83) to `daemon_client`; `../pixel/ciede2000` and `../pixel/png` (27-28) to `pixel/colour_difference` and `pixel/png` (part 1, T5); `openEditor`/`leaveEditor` from `pane_driving`; the duplicate `node:fs` import (22, 24) merges |
| `substrate-ui/harness/shakeout/reply_code_claude.ts` | `harness/gates/window/reply_code_claude.ts` | move (TH2d-D3), then TH2d-D9 | a live Claude Code reply's code blocks (lines 3-6); live set; its temporary folder is never removed (TH2d-D9) |
| `substrate-ui/harness/shakeout/reply_interleave.ts` | `harness/gates/controller/reply_interleave.ts` | move (TH2d-D5), then TH2d-D8 | the controller's fold of fragments and tool calls into rows (lines 3-8): the defect it pins was in the fold, not the drawing; cleans up before closing the app (TH2d-D8) |
| `substrate-ui/harness/shakeout/resume_after_two_ends.ts` | `harness/gates/controller/resume_after_two_ends.ts` | move (TH2d-D5) | the controller's replay of a record with two ends, in record order, one send answered (lines 3-14) |
| `substrate-ui/harness/shakeout/resume_ended_session.ts` | `harness/gates/orchestration/resume_ended_session.ts` | rewrite (TH2d-D10) at today's path in stage 2, then move (TH2d-D5) | a turn on an ended session runs on the same record (lines 5-22): ruling 6's behaviour; its own launch (72-77) leaks two scratch folders and reads three variables for one setting (41-43) |
| `substrate-ui/harness/shakeout/reveal_keys.ts` | `harness/gates/window/reveal_keys.ts` | move (TH2d-D3) | the reveal keys move the settings store (lines 3-8); `__substrateSettings` (13-15) through `window_reading` |
| `substrate-ui/harness/shakeout/reveal_timing.ts` | `harness/gates/window/reveal_timing.ts` | move (TH2d-D3) | the reveal's ordering, policies, pause and jump (lines 3-15); `__substrateSettings` (53) through `window_reading` |
| `substrate-ui/harness/shakeout/run.ts` | `harness/run_flows.ts` | rewrite (TH2d-D7) | the flow runner (lines 4-5); part 1's `run_flows.ts`, reading its flow list from `gate_index.ts` (part 1, T6) instead of 13 imports (12-25) and three hard axes (34-57) |
| `substrate-ui/harness/shakeout/run_panes.ts` | `harness/gates/window/run_panes.ts` | move (TH2d-D3) | a run opens its own view-only pane, and its records (lines 3-13); `__vmTape` (51) through `window_reading` |
| `substrate-ui/harness/shakeout/sent_message_chips.ts` | `harness/gates/window/sent_message_chips.ts` | move (TH2d-D3) | the sent message's chips and `TRANSCRIPT_CHIPS_DRAWN` (lines 3-11); `until`, `returned`, git, trace and run-folder copies (21-42, 80-86) to the library; `__substrateInputBar` (60) through `window_reading` |
| `substrate-ui/harness/shakeout/session_action_signals.ts` | `harness/gates/window/session_action_signals.ts` | move (TH2d-D3) | the pane's session-action records in order (lines 3-16); `watchDaemon`, `sessionApi` from `daemon_relay` |
| `substrate-ui/harness/shakeout/session_hunks.ts` | `harness/gates/hosts/session_hunks.ts` | move (TH2d-D5) | the service host answers the diff and main writes `DIFF_READ` (lines 3-9); the session-keyed `/api/session/<id>/diff` (45) is rekeyed at ruling 7 |
| `substrate-ui/harness/shakeout/session_prompt_once_across_restart.ts` | `harness/gates/orchestration/session_prompt_once_across_restart.ts` | TH2d-D12 at today's path in stage 3, then move (TH2d-D5) | prompt fragments written once on the record across a restart (lines 3-14); `readRecord` with `$blob` (42-57) to `record_reading`; its one-`RunStarted` assertion (94) meets ruling 6 (TH2d-D12) |
| `substrate-ui/harness/shakeout/session_start_line.ts` | `harness/gates/window/session_start_line.ts` | move (TH2d-D3) | the session-start line before and after a message, and in meta (lines 3-7) |
| `substrate-ui/harness/shakeout/side_graph_scroll.ts` | `harness/gates/window/side_graph_scroll.ts` | move (TH2d-D3) | meta's side graph and stream scroll together (lines 3-13) |

Rows: 33. Files: 33. Moves: 30 (two then take a defect card). Rewrites: 2 (`run.ts`, `resume_ended_session.ts`). Deletes: 0.

## 4. Runnable checks

Each runs from `substrate-ui/`.

1. **Every row mapped.** `python3 -c "import sys; p=open('process/planning/2026-12-10-master-refactor/coverage/reading/part-test-harness-2d.txt').read().split(); t=open('process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2d.md').read(); m=[x for x in p if '| \`'+x+'\` |' not in t]; print(len(p),'files',len(m),'unmapped',m); sys.exit(bool(m))"` prints `33 files 0 unmapped`.
2. **Kinds by folder.** After TH2d-D2 and TH2d-D6: `ls harness/shakeout/probes 2>/dev/null | wc -l` prints 0; `grep -l "export const flow" harness/flows/refused_open.ts harness/flows/refused_turn.ts | wc -l` prints 2; `grep -rlE "assert|throw new Error" harness/probes | wc -l` prints 0.
3. **One copy of each helper.** Part 1's check 4 commands, run over the new paths, stay at 0 after TH2d-D3 to TH2d-D5; in addition `grep -rlE "getMenuItemById|setContentSize|showOpenDialog =|showMessageBox =" harness/gates harness/probes | wc -l` prints 0 (12 files today in this part).
4. **Page globals have one reader.** Part 1's check 6 with the list widened: `grep -rlE "__vmTape|__substrateEditor|__substrateFind|__substrateStream|__routeDeadlines|__windowLinkObserver|__substrateSettings|__substrateInputBar|__substrateStudio|__substrateCodeParses" harness | grep -v library/window_reading.ts | wc -l` prints 0 after TH2d-D3 (7 files today in this part).
5. **Clean up after the app.** `grep -nB1 "await app.close" harness/gates/controller/reply_interleave.ts | grep -c "launch.cleanup"` prints 0 after TH2d-D8; two runs of each of `reply_code_claude`, `reply_interleave`, `resume_ended_session` leave no new folder under `$TMPDIR` (`ls -d $TMPDIR/{reply-claude-,resume-home-,resume-ud-,electron-shakeout-}* | wc -l` unchanged).
6. **One name per setting.** `grep -rlE "SMOKE_APP|SMOKE_TARGET" harness | wc -l` prints 0 after TH2d-D10 and TH2d-D11 (2 files today).
7. **Freshness covers the bundle.** After TH2d-D11, `node -e` over `electron-builder.config.js`'s `files` prints no top-level folder or file that `packaged_application_smoke.ts`'s inputs list lacks.
8. **Sets.** `npx tsx harness/run_gates.ts --set electron` passes every gate of this part that `gates:electron` runs today; `--set live` holds `no_default_model`, `reply_code_claude`, `resume_ended_session` and `packaged_application_smoke`; `npx tsx harness/run_flows.ts` runs `refused_open` and `refused_turn` 5 of 5.
9. **Size and names.** `check_file_size.py` names no file of this part; `check_names.py` names none (`packaged_app_smoke`, `edit_menu_probe`, `vim_mode_probe` renamed).

## 5. Cards, in order

Before stage 10 a card here edits each gate at today's path and under today's name, and a file it splits off sits beside its source (part 1, section 1.4, "Where a gate stands before stage 10"); a `harness/gates/<layer>/` path below is where the stage-10 move puts the file. Gates that pin today's behaviour and must assert the fixed one land red in `gate_index.ts`'s `known_failing` set with their expiry card (part 1, T21).

Owners of data first, then the code that uses them. Each runs alone against the checks it names.

**D1. The checks (report mode).** Add check 1 to part 1's `check_layer_plan_rows.py` input list; add checks 3 (menu, size, dialog), 4 (the four new globals) and 6 to `check_harness_shape.py`, printing today's counts. Graded by the counts of section 4.

**D2. Flows (move).** `git mv` `refused_open.ts` and `refused_turn.ts` to `harness/flows/`, imports pointed at `library/flow`, `library/node_client`, `library/shakeout_server`. Same commit as part 1's T6. Gate: `SHAKEOUT_RUNS=1 SHAKEOUT_FLOWS=refused_open,refused_turn npm run shakeout`, same tags declared.

**D3. Window gates onto the runner (move, skeleton rewrite).** The 19 gates of section 2.2's window row, after part 1's T4 adds `untilSettled`, `main_process_driving`, `run_folder`, `record_reading` and the widened `window_reading`. Same card as part 1's T8 window step. Gates: each of the 19 alone; `reply_code_claude` and `no_default_model` in the live set.

**D4. Electron main gates onto the runner (move).** `new_window`, `renderer_crash_recovery`, and `packaged_app_smoke.ts` renamed `packaged_application_smoke.ts`. The smoke keeps its own launch (launchd's `PATH`, lines 185-196), since `launch` builds source and bundle launches with the shell's `PATH`; it takes `backend_processes`, `scratch_folders` and `daemon_client` from the library. Gates: the three alone; the smoke with `SMOKE_TARGET=source` and on a fresh `npm run pack:dev`.

**D5. Controller, orchestration and hosts gates (move).** `reply_interleave`, `resume_after_two_ends` to `gates/controller/`; `session_prompt_once_across_restart` and `resume_ended_session` to `gates/orchestration/`, each carrying its stage-2 or stage-3 rewrite; `session_hunks` to `gates/hosts/`. Gates: each alone.

**D6. Probes (move).** `git mv harness/shakeout/probes harness/probes`, files renamed per section 3; `../lib/` imports to `library/`. Gate: each probe runs once and prints; `npx tsc -p harness`.

**D7. `run_flows.ts` (rewrite).** `run.ts` becomes part 1's `run_flows.ts`: the flow list comes from `gate_index.ts` by set (`flows`, `flows-tools`, `flows-electron`) in place of axes A, B, C; `SHAKEOUT_FLOWS`, `SHAKEOUT_RUNS`, `SHAKEOUT_FLOW_TIMEOUT_MS`, the server it owns, the report and exit code are kept. Spec: `run.ts:28-129`. Gates: `npm run shakeout` and `SHAKEOUT_AXIS=AC npm run shakeout` before and after, same flows and the same report shape; `package.json`'s `shakeout` script points at the new path.

~~**D7a. Names.** Checks the renames of section 3 landed in D4 and D6.~~ **Merged into test harness part 1 T14**, which needs D4 and D6.

### The defects, each its own card

**D8. `reply_interleave` removes its state root while the app still runs.** `finally` calls `launch.cleanup` (line 75) before `app.close()` (76); every other gate closes first (for example `reveal_keys.ts:105-106`). The running daemon then writes into a deleted `SUBSTRATE_HOME`. Fix: close, then clean up (the runner does this once D3 is in). Gate: check 5.

**D9. `reply_code_claude` leaves its workspace folder.** `mkdtempSync(join(tmpdir(), "reply-claude-"))` (line 27) is never removed. Fix: make it with `scratch_folders`, which removes it at exit. Gate: check 5.

**D10. `resume_ended_session` on the shared launch (rewrite).** It builds its own launch (lines 72-77) with two `scratchDir` folders that its `finally` (150-152) never removes, sets `HOME` instead of `SUBSTRATE_HOME`, and reads `SMOKE_TARGET`, `SMOKE_APP` and `SHAKEOUT_APP` for one setting (41-43). Fix: `launchArgs` (which already reads `SHAKEOUT_APP`, line 39's comment) and the runner's cleanup; `SMOKE_DRIVER` kept. Spec: steps 1-5 (lines 17-22). Gates: the gate on `deterministic` and on the default driver, source and bundle; check 5 and 6.

**D11. The packaged smoke passes a bundle built before a daemon change.** Its freshness inputs (`packaged_app_smoke.ts:146-157`) list `electron`, `web/dist`, `server.py` and three siblings, but not `daemon/`, which the bundle packs (`electron-builder.config.js:75, 93`). A change under `daemon/` after `pack:dev` leaves the smoke green on a stale bundle, the case the comment at lines 141-144 says it refuses. Fix: read the inputs from the builder configuration's `files` list rather than a hand list, and rename `SMOKE_APP` to `SHAKEOUT_APP` (line 76). Spec: header lines 29-36. Gate: touch a file under `daemon/` after `pack:dev`; the smoke exits 1 with "stale build"; check 7.

**D12. `session_prompt_once_across_restart` under ruling 6.** The gate requires one `substrate.RunStarted` on the record after a quit and reopen (line 94). A quit ends the session with a `RunFinalised` (`resume_after_two_ends.ts:5-8`: "a session ended twice (two app restarts) ... Each end writes a RunFinalised"). Under ruling 6 the turn "two" on that finalised record starts a new run with `previous_run_id`, so the record holds two `RunStarted` and the gate turns red for correct behaviour. Fix: assert one `RunStarted` per run, the second naming the first in `previous_run_id`, and keep the fragment assertions (95-101) unchanged. The rewrite lands in stage 3 before building blocks B9, at `harness/shakeout/session_prompt_once_across_restart.ts`, red on today's one-run record, entered in `known_failing` with expiry card B9. B9 needs this card and is the failing gate's fix; B9's commit removes the entry. Needs part 1 T21. Gate: the gate red and reported before B9, green after (two runs, linked).

**D13. `resume_ended_session` names a mechanism ruling 6 removes.** Its header (lines 9-13) names `server.py _with_session_end_threshold` and the resume past `SessionEnded`. Ruling 6 replaces that path. The gate's steps stay valid (same session id, old reply kept, new reply, parked: lines 141-144); the header is rewritten to state the behaviour, in B9's commit, at `harness/shakeout/resume_ended_session.ts`. The gate's assertions pass before and after B9, so it never goes red and has no `known_failing` entry. The header must change in the commit that changes the mechanism, so this card is folded into building blocks B9 (master ruling 21; B9's text names the header): it is no card of its own, and its row in the card list points at B9. Gate: the gate passes after B9; the header names no `server.py` function.

**D14. `renderer_crash_recovery` takes the live roster for no turn.** It launches with `roster: "live"` (line 27) but sends no message; it waits for transcript rows (35-38) that binding alone draws. A machine without network or CLIs then fails a crash-recovery gate on roster load. Fix: default roster, unless the full read at card time finds a row that needs the live one, in which case the gate goes in the `live` set. Gate: the gate passes with the network off.

**D15. A probe copies the person's real state.** `probes/choose_folder_live.ts:18` copies `~/.substrate` into the launch's state root, which `launch.cleanup` removes. It writes nothing back, but it is the only harness file here that reads the person's state, and it reads all of it, sockets aside. Fix: copy `sessions/` and the roster files only, by name. Gate: the probe runs and prints its log.

## 6. Needs from other layers, and contradictions

**Needs.**

- **Part 2 of this layer:** names and definitions for `backend_processes`, `daemon_relay`, `transcript_scrolling`, `flow`, `node_client`, `shakeout_server`, `flow_report` (section 2 table); `gate_index.ts` sets `flows`, `flows-tools`, `flows-electron` for TH2d-D7; `run_flows.ts` is part 1's name for `run.ts`'s target.
- **Part 1:** `window_reading` as the one reader of four more page globals (section 1, check 4); `record_reading` gains the `$blob` resolution of `session_prompt_once_across_restart.ts:45-53`; `main_process_driving` gains `showMessageBox` stubbing and content size (section 1 table).
- **Window and editor:** `web/app/derive/panes.ts` (`dragCols`, `pane_grid.ts:16`) on the gates' named product list; the `data-*` attributes these gates select.
- **Controller:** the rename of `__vm`, `__vmSignals`, `__vmTape` reaches these 24 files' page strings by replace.
- **Hosts and workspace:** ruling 7 rekeys `/api/session/<id>/diff` (`session_hunks.ts:45`); that card edits the gate in the same commit.
- **Building blocks:** B9 carries TH2d-D12 and TH2d-D13 in its commit.
- **Electron main:** the packaged-build card owns TH2d-D11's freshness rule if it moves the inputs list into the build scripts.

**Contradictions, with line evidence.**

1. **Ruling 6 against `session_prompt_once_across_restart.ts:94`.** Ruling 6 (master line 83): a finalised RunRecord that receives an `ExternalEvent` starts a new run. The gate requires exactly one `RunStarted` after a restart, and a restart finalises the run (`resume_after_two_ends.ts:5-8`). The master plan's defect table (lines 142-153) lists no gate that B9 turns red; this is one. TH2d-D12.
2. **Master section 7 ("Gates import only their own folder, their library and a named list of product modules", line 113) against the flows and a gate.** `refused_open.ts:6` and `refused_turn.ts:7` import `web/vm/session_controller`; part 1 allows it for flows (part 1 section 1.3). `pane_grid.ts:16` imports `web/app/derive/panes`, a window module not on part 1's list (part 1 line 299 lists `anchor.ts` and `md_links.ts` only). The named list gains `panes.ts`.
3. **Part 1 check 6 against these files.** Part 1 (line 237) says its six globals plus `__vm` and `__vmSignals` are every page global the gates read. These files read four more (`__substrateSettings`, `__substrateInputBar`, `__substrateStudio`, `__substrateCodeParses`); check 4 widens it.
4. **Part 1's kinds against the probes.** Part 1 (section 0) names four kinds: gates, flows, measurements, Node tests. Three files here are a fifth, diagnosis probes (`choose_folder_live.ts:3`), and get `harness/probes/` (section 2.1).
5. **Master section 8, stage 3 against `packaged_app_smoke.ts:146-157`.** The master plan relies on "the packaged build and smoke for stages that change what the bundle runs (3-7, 9)" (line 163). Stage 5 adds `orchestration/` and stage 6 changes `daemon/`; the smoke's freshness list names neither, so those stages' smoke runs can pass on a stale bundle. TH2d-D11 must land before stage 3's closing run.
