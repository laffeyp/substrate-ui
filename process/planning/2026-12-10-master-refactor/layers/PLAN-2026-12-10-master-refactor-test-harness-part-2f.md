# PLAN: the master refactor, test harness and tooling, part 2f

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md`, bound by its goal, principles, nouns and the rulings of its section 6. Scope: the 32 files of `../coverage/reading/part-test-harness-2f.txt`, the tail of part 2's list: the gates from `topologies_live.ts` to `ws_input_caret.ts`, three harness files at the top of `harness/`, ten scripts and `vite.config.ts`. Names of library modules follow `PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (its section 1.1 and the part-2 modules it names: `launch`, `binding`, `scratch_folders`, `trace_reading`, `window_reading`, `step_verdicts`, `daemon_client`, `gate_runner`, `gate_index`). Cards are numbered F1 on, so they do not collide with part 1's T1 to T20.*

## 1. Read in full: 32 of 32 files

Every file was read with `Read`, start to end, with no range: none passed the Read cap. Also read in full: the master plan (164 lines) and part 1 (305 lines). The old test-harness draft was not read. Facts outside the 32 files were taken by command only: each file's line count at 100 columns (each line counted as `max(1, ceil(columns / 100))`), which `package.json` script runs each file, the `.pre-commit-config.yaml` entries that run four of the scripts (lines 95, 102, 111, 128), that `web/app/derive/control_notes.ts:11` holds the input hint "type to input", and that `server.py:20, 53` still names port 8765.

**What the 32 files are, read whole.**

- **Gates that launch Electron, 16:** `topologies_live`, `trace_files`, `trace_reader`, `transcript_follow`, `transcript_root_kept`, `transcript_spacing`, `turn_ack_after_attach`, `turn_attachments_signals`, `view_signals`, `window_host_isolation`, `window_trace_characterization`, `workspace_card`, `workspace_files_signals`, `write_rate`, `ws_column_opens_down`, `ws_input_caret`. Thirteen are in `gates:electron`; `write_rate` has `gate:write-rate` only, though its header says "It joins gates:electron at milestone 1" (line 37); `transcript_spacing` is in no script.
- **Node tests, 3:** `trace_inherit` (the harness's own server, `lib/server.ts`, keeps out of an inherited trace folder, lines 3-11), `vm_smoke` (the controller against a real daemon, lines 3-12; in `npm test` as `smoke:vm`), `window_host_requests` (`electron/window_host/requests.ts` in Node, lines 3-17; `test:window-host`).
- **Install check, 1:** `two_installs` drives two packaged installs through `open` and `osascript`, not Playwright (lines 3-21); it needs `/Applications/Substrate.app` running (line 72) and is in no script.
- **Measurements, 2:** `type_metrics` ("A capture, not a gate: it reports, it asserts nothing", line 5); `startup_timing` ("A measurement, not a gate", line 12).
- **Tools, 10:** `add_spdx_headers.py`, `check_code_unchanged.py`, `check_complexity.py`, `check_dead_code.py`, `check_server_refs.py`, `gen_kinds.py`, `gen_signals.py`, `make_icon.py`, `read_trace.py`, and the build configuration `vite.config.ts`.

**Copies of part 1's helpers in these files.**

| Helper (part 1's home) | Copies here |
|---|---|
| scratch git repository (`scratch_repository`) | `topologies_live.ts:36-54`, `transcript_spacing.ts:20, 88-89`, `type_metrics.ts:14, 36-38` |
| a trace file read as records (`trace_reading`) | `trace_files.ts:22-24`, `transcript_follow.ts:55-60`, `turn_ack_after_attach.ts:43-44`, `turn_attachments_signals.ts:64-66`, `workspace_files_signals.ts:55-57, 64`, `window_host_isolation.ts:103-109` |
| the `APP_BOOTED` packaged read (`trace_reading`) | `transcript_spacing.ts:163-166`, `two_installs.ts:119-121` |
| `breaksOf` and `judgeBreaks` (`trace_reading.invariantBreaks`) | `write_rate.ts:217-244`, one of the three part 1 counts in part 2 |
| `events-*.jsonl` read from disk (`record_reading`) | `turn_attachments_signals.ts:27-30`, `workspace_files_signals.ts:82-83` |
| a menu item clicked in main (`main_process_driving`) | `transcript_root_kept.ts:39-41`, `view_signals.ts:31-33`, `window_host_isolation.ts:216-221` |
| the run folder `runs/packaged/sprint-N-<stamp>` (`run_folder`) | `transcript_spacing.ts:83-85`, `two_installs.ts:79`, `write_rate.ts:395-396` |
| `printVerdicts`, `byRoute` (`step_verdicts`) | `write_rate.ts:344-357` |
| a raw `fetch` from the gate's process (`daemon_client`) | `turn_ack_after_attach.ts:30-31` |
| the card-668 plant on `dist-main/` (`planted_host`) | `window_host_isolation.ts:136-167`, the plant `HOST_PLANT=restart-all` that `close_and_cancel.ts:71` names |
| sRGB to L* (`pixel/colour_difference`) | `transcript_spacing.ts:40-44` |

**New in this part:** `installRecords` is written twice, here (`window_host_requests.ts:49-63`) and in `golden_master.ts`, as its own comment says (line 50); the two sit in different gate folders (hosts, controller), so it goes to the library.

## 2. The target these files feed

Every module is under 500 lines at 100 columns; numbers are estimates from the current text.

### 2.1 Library and pixel modules

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `harness/library/committed_records.ts` (new) | Record (committed) | how the committed records of `harness/fixtures/golden_master/records/` are installed into a state root: the `$HOME` token replaced, a manifest per session, an empty workspace | the installed session folders under the given state root | node | 40 |
| `harness/library/trace_reading.ts` (part 2; part 1 adds two functions) | Trace | gains `traceFolder(state)` and `traceRecords(state, file)`, the seven copies above, and takes `write_rate`'s `breaksOf` into `invariantBreaks` | none | node | per part 2 |
| `harness/library/record_reading.ts` (part 1) | Record (on disk) | unchanged; two more callers | none | node | per part 1 |
| `harness/library/scratch_repository.ts` (part 1) | Scratch repository | gains a second commit on a named branch (`topologies_live.ts:48-52`) | the repository folders | `scratch_folders`, node | per part 1, +10 |
| `harness/library/main_process_driving.ts` (part 1) | Main process | unchanged; three more callers | none | playwright types | per part 1 |
| `harness/library/run_folder.ts` (part 1) | Run folder | unchanged; three more callers | the run folder | `trace_reading`, node | per part 1 |
| `harness/library/planted_host.ts` (part 1, T13) | Plant | made by part 1 from `close_and_cancel.ts:459-482`; `window_host_isolation.ts:136-167` is the same plant with the folder copy written out, and the longer of the two is the one moved | the scratch app folder | `scratch_folders`, node | per part 1 |
| `harness/pixel/screenshot_colours.ts` (part 1, T5) | Colour sample | gains `textLightness` (the inked core's L*) and `linePitch` (the pitch between text lines), from `transcript_spacing.ts:45-54, 64-79`, using `colour_difference` for L* | none | `png`, `colour_difference` | per part 1, +45 |

### 2.2 Gates: `harness/gates/<layer>/`

| Folder | Gates from this part | Helpers kept in the folder |
|---|---|---|
| `gates/window/` | `transcript_follow`, `transcript_root_kept`, `transcript_spacing`, `view_signals`, `workspace_card`, `workspace_column_opens_down`, `workspace_input_caret` (7) | none |
| `gates/hosts/` | `window_host_isolation`, `window_trace_characterization`, `workspace_files_signals`, `window_host_requests`, `window_host_connection_reuse` (5; the last two Node tests) | `host_isolation_trace.ts` (~170), `daemon_requests_rig.ts` (~60) |
| `gates/editor/` | `write_rate` (1) | `write_rate_report.ts` (~90) |
| `gates/controller/` | `turn_ack_after_attach`, `session_controller_smoke` (Node) (2) | none |
| `gates/orchestration/` | `applications_live`, `turn_attachments_signals` (2) | none |
| `gates/electron_main/` | `trace_files`, `two_installs` (2) | none |
| `gates/tooling/` (new) | `trace_reader`, `harness_server_keeps_own_trace` (Node) (2) | none |

`gates/tooling/` is new: its two gates test what the harness and the scripts do, not a product layer. `trace_reader` tests `scripts/read_trace.py`; `trace_inherit` tests `harness/shakeout/lib/server.ts` (the sprint-487 fix was in the harness server, `trace_inherit.ts:5-8`). The gate imports rule of part 1 (gates import their own folder and the library) holds for it unchanged.

Split gates, each with noun, decision and state:

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `gates/hosts/window_host_isolation.ts` | Gate (host death) | the run: two windows, three kills, the samples, the recovery waits and the verdict with its exit codes 0, 1, 2, 3 | its launch folder | `host_isolation_trace`, library, `electron/signals.gen` | 420 |
| `gates/hosts/host_isolation_trace.ts` | Finding (host trace) | what `main.jsonl` and the windows' traces must hold for one kill: the host pair, the ports by kind, the pane reconnects, the contiguous seqs | none | `trace_reading`, `electron/signals.gen` | 170 |
| `gates/hosts/window_host_requests.ts` | Node test (daemon requests) | checks 1 to 4 of its header: records against the capture, deadlines and cancels, refused connects, bursts | the scratch sockets | `daemon_requests_rig`, `committed_records`, `electron/window_host/requests` | 390 |
| `gates/hosts/window_host_connection_reuse.ts` | Node test (connection reuse) | check 5 (sprint 684): one socket for sequential requests, a refusal with an unread body closing its connection, streams answering `Connection: close`, the ECONNRESET retry | the scratch sockets | `daemon_requests_rig`, `electron/window_host/requests` | 170 |
| `gates/hosts/daemon_requests_rig.ts` | Rig | the `check` counter, the daemon started on a scratch home with its socket-length guard, `describe` of a result | the daemon process it starts | library, `electron/window_host/requests` | 60 |
| `gates/editor/write_rate.ts` | Gate (write rate) | the rig, the writes, the final-state and second-pane bounds, the exit codes 0, 1, 2 | its launch and run folders | `write_rate_report`, library | 400 |
| `gates/editor/write_rate_report.ts` | Report (write rate) | the requests per second by route family, the trace counts, the pending lines | none | library | 90 |

### 2.3 Measurements: `harness/measurements/`

`type_metrics.ts` and `startup_timing.ts` (part 1 section 1.5's rule: each prints and exits 0 unless the run failed; none is in a gate set).

### 2.4 Tooling and configuration

| Path | Noun | Decision hidden | State | May import | Lines |
|---|---|---|---|---|---|
| `scripts/add_spdx_headers.py` | Licence header | which files carry the SPDX header and where it goes after a shebang or doctype | the source files it edits | stdlib | 124 |
| `scripts/check_code_unchanged.py` | Check (comment-only change) | that a change's code is identical once comments and docstrings are removed | none | stdlib, typescript through node | 170 |
| `scripts/check_complexity.py` | Check (complexity) | the C901 findings against `complexity_baseline.json`, which only shrinks | the baseline, with `--prune` | stdlib, ruff | 177 |
| `scripts/check_dead_code.py` | Check (dead code) | knip and vulture findings against `dead_code_baseline.json` | the baseline, with `--prune` | stdlib, knip, vulture | 185 |
| `scripts/check_server_refs.py` | Check (stale reference) | a comment that puts `server.py` beside a name now under `daemon/` | none | stdlib | 92 |
| `scripts/generate_kinds.py` | Generator (kinds) | the envelope kinds, statuses, controls and language measures the client reads, from the registration | `web/vm/*.gen.ts` (four files) | `substrate`, `substrate.agents`, `orchestration` public names | 290 |
| `scripts/generate_signals.py` | Generator (signals) | the vocabulary's names and payload types, from `current.json` | `web/vm/signals.gen.ts`, `electron/signals.gen.ts`, `signals_gen.py` | stdlib | 170 |
| `scripts/make_icon.py` | Icon | the mascot placed on Apple's icon grid and packed into `.icns` | `build/icon.icns`, `build/icon-1024.png` | Pillow, `iconutil` | 65 |
| `scripts/read_trace.py` | Trace listing | one launch's three trace files in causal order, joined to the kernel's record at a seq | none | `substrate` public `read_record` | 344 |
| `vite.config.ts` | Build configuration | the page's one entry and the build target | `web/dist/` | vite | 25 |

**Module count for this part:** 1 new library module (`committed_records`); additions to 6 of part 1's library and pixel modules; 4 gate-folder helpers; 1 new gate folder. Beside them: 21 gates (18 moved whole, 3 made by splitting 2 with a third, `window_host_requests`, split in two), 2 measurements, 10 tools.

## 3. The mapping

One row per file of `../coverage/reading/part-test-harness-2f.txt`, 32 rows, paths as listed. Targets are relative to `substrate-ui/`. "Move" is checked as a move, with part 1's exclusions (imports, the skeleton T8 replaces, the call sites T4 rewrites). Lines are at 100 columns.

| Path | Goes to | Action | Reason |
|---|---|---|---|
| `substrate-ui/harness/shakeout/topologies_live.ts` | `harness/gates/orchestration/applications_live.ts` | move (T8), then rewrite (F9) | a model calls the program's Review and Build applications (lines 3-14), which ruling 2 places in `orchestration/applications/`; "topologies" names the mechanism, not the claim; 181 lines; live roster; its `git` and `fixtureRepo` (36-54) to `scratch_repository`; it reads the review's report through `substrate_boundary.read_record` (line 130), which O-16 deletes (F9) |
| `substrate-ui/harness/shakeout/trace_files.ts` | `harness/gates/electron_main/trace_files.ts` | move (T8) | the launch's trace folder as main writes it: `main.jsonl` from `APP_BOOTED` to `APP_QUIT_COMPLETED`, the two caps by `TRACE_PLANT` (lines 3-12); 297 lines; `readJsonl` (22-24) to `trace_reading` |
| `substrate-ui/harness/shakeout/trace_inherit.ts` | `harness/gates/tooling/harness_server_keeps_own_trace.ts` | move (T8) | a Node test of the harness's own server: started from a session's environment, it writes no `server.jsonl` into the inherited folder (lines 3-11); the claim is the name |
| `substrate-ui/harness/shakeout/trace_reader.ts` | `harness/gates/tooling/trace_reader.ts` | move (T8) | the gate of `scripts/read_trace.py`: its listing for pane 1 runs from pick to reply and joins the reply to the kernel's seq (lines 3-9) |
| `substrate-ui/harness/shakeout/transcript_follow.ts` | `harness/gates/window/transcript_follow.ts` | move (T8) | the transcript's scroll rules, following, reading, resume, view switch, and `TRANSCRIPT_SCROLLED` with rule E8 (lines 3-22); 290 lines; its own `check` and `fails` (34-38) take `gate_runner`'s; `scrolledRecords` (55-60) to `trace_reading`; also in `gates:scroll` |
| `substrate-ui/harness/shakeout/transcript_root_kept.ts` | `harness/gates/window/transcript_root_kept.ts` | move (T8) | a pane's transcript element survives a split and a close (lines 3-15); `clickMenu` (39-41) to `main_process_driving` |
| `substrate-ui/harness/shakeout/transcript_spacing.ts` | `harness/gates/window/transcript_spacing.ts` | move (T8) | the line pitch and the message's lightness, read from pixels, in two looks (lines 3-10); 234 lines; asserts with exit 1, so a gate though in no script (entered in `electron` by F10); `lstar`, `textLightness`, `pitchOf` (40-79) to `pixel/screenshot_colours.ts` (F3); repository (88-89), run folder (83-85) and `APP_BOOTED` read (163-166) to the library |
| `substrate-ui/harness/shakeout/turn_ack_after_attach.ts` | `harness/gates/controller/turn_ack_after_attach.ts` | move (T8) | the controller acknowledges a turn sent in the tick its attach returns by that turn, not by the replay (lines 3-12); its raw `fetch` (30-31) to `daemon_client`; the trace read (43-44) to `trace_reading` |
| `substrate-ui/harness/shakeout/turn_attachments_signals.ts` | `harness/gates/orchestration/turn_attachments_signals.ts` | move (T8) | a turn's attachments resolved, counted in `TURN_ACCEPTED`, refused outside the workspace (lines 3-12), beside part 1's `attachments_by_reference_live`; `recordEntries` (27-30) to `record_reading`; its session-keyed `PUT .../file` (46) and `POST .../turn` are rekeyed with ruling 7 |
| `substrate-ui/harness/shakeout/two_installs.ts` | `harness/gates/electron_main/two_installs.ts` | move (T8, its own form) | a test install beside the working one, each on its own store, log and lock (lines 3-21); main's identity record decides the name and paths (5-7); Playwright is not used (8-9), so T8's `runGate` does not fit and it keeps its own launch; set `installed`, run by hand, since it needs `/Applications/Substrate.app` running (72) |
| `substrate-ui/harness/shakeout/type_metrics.ts` | `harness/measurements/type_metrics.ts` | move (T7) | "A capture, not a gate: it reports, it asserts nothing" (line 5); repository (34-38) to `scratch_repository` |
| `substrate-ui/harness/shakeout/view_signals.ts` | `harness/gates/window/view_signals.ts` | move (T8) | ten view changes, each cause once, as `VIEW_CHANGED` in order (lines 3-12); `menu` (31-33) to `main_process_driving` |
| `substrate-ui/harness/shakeout/window_host_isolation.ts` | `harness/gates/hosts/window_host_isolation.ts` (1-134, 169-323, 464-528 less what moves); `harness/gates/hosts/host_isolation_trace.ts` (325-462); `library/planted_host.ts` (136-167); `library/trace_reading.ts` (103-109); `library/main_process_driving.ts` (216-221) | rewrite (F5) | 721 lines at 100 columns; the run and the trace findings are two decisions; the plant is the card-668 plant part 1 already moves |
| `substrate-ui/harness/shakeout/window_trace_characterization.ts` | `harness/gates/hosts/window_trace_characterization.ts` | move (T8), then rewrite (F7) | the window's signals for one scripted session, pinned so stages 3 to 5 can move the streams and file requests into the window host and compare (lines 18-21); 384 lines; its fixture `harness/fixtures/window_trace/scripted_session.json` stays; its detach step pins the by-path stream ending in an error (12-17, 218-224), which the follow route changes (F7) |
| `substrate-ui/harness/shakeout/workspace_card.ts` | `harness/gates/window/workspace_card.ts` | move (T8) | the top bar's workspace card names the pane's folder (lines 3-13) |
| `substrate-ui/harness/shakeout/workspace_files_signals.ts` | `harness/gates/hosts/workspace_files_signals.ts` | move (T8), then rewrite (F8) | the workspace file operations and their trace: list, read, write, a stale write refused 409, the watch (lines 3-10); ruling 7 makes the service host their one home and keys them by Workspace, so the gate's session-keyed routes (37-52) and its `want` (67-72) change with that card; trace read (55-57) to `trace_reading`, record read (82-83) to `record_reading` |
| `substrate-ui/harness/shakeout/write_rate.ts` | `harness/gates/editor/write_rate.ts` (1-176, 246-342, 359-417 less what moves); `harness/gates/editor/write_rate_report.ts` (177-215, 349-357); `library/trace_reading.ts` (217-244); `library/step_verdicts.ts` (344-347); `library/run_folder.ts` (395-396) | rewrite (F6) | 555 lines at 100 columns; what it asserts is what the editor shows within 2 s of the last write: the tree, the open file, the search (lines 22-24); the triggers it loads are the editor's and the controller's `writeCount` (4-8); set `load`; its header's "joins gates:electron at milestone 1" (37) is stale and goes |
| `substrate-ui/harness/shakeout/ws_column_opens_down.ts` | `harness/gates/window/workspace_column_opens_down.ts` | move (T8) | the picker's workspace column fills downward and ← returns to it (lines 3-10); "ws" is not a word |
| `substrate-ui/harness/shakeout/ws_input_caret.ts` | `harness/gates/window/workspace_input_caret.ts` | move (T8) | the picker's typed path keeps its caret (lines 3-9); "ws" is not a word |
| `substrate-ui/harness/startup_timing.ts` | `harness/measurements/startup_timing.ts` | move (T7) | "A measurement, not a gate" (line 12); stages timed from main's stderr, and the single-instance guard counted (5-14); its `PROMPT` names a placeholder no longer drawn (F12) |
| `substrate-ui/harness/vm_smoke.ts` | `harness/gates/controller/session_controller_smoke.ts` | move (T8, Node form) | a Node test of `SessionController`'s public API against a real daemon (lines 3-12); "vm" is not a word; set `node`; `npm test` runs it, so `package.json`'s `smoke:vm` follows the path |
| `substrate-ui/harness/window_host_requests.ts` | `harness/gates/hosts/window_host_requests.ts` (1-313, 414-445 less what moves); `harness/gates/hosts/window_host_connection_reuse.ts` (315-412); `harness/gates/hosts/daemon_requests_rig.ts` (36-42, 319-322, 424-428); `library/committed_records.ts` (49-63) | rewrite (F4) | 558 lines at 100 columns; checks 1-4 and check 5 (lines 8-16) are two claims; `installRecords` is the copy of `golden_master.ts`'s (line 50); compares `by_path` streams with 651's captures (99-105), which F7 re-captures |
| `substrate-ui/scripts/add_spdx_headers.py` | `scripts/add_spdx_headers.py` | stays | the licence header tool; its exclusions (27-40) name no folder this refactor moves |
| `substrate-ui/scripts/check_code_unchanged.py` | `scripts/check_code_unchanged.py` | stays | the comment-only check part 1's check 7 and master stage 1 name; it fails a rename (32), so a move card runs it with `git diff -M` per part 1's stated exclusions, not alone (F2) |
| `substrate-ui/scripts/check_complexity.py` | `scripts/check_complexity.py` | rewrite (F11) | `MODULES` (45-53) lists `substrate_boundary.py`, `demo_topologies.py`, `signals_gen.py`, `gen_demo_records.py` and scans `daemon/` (81); ruling 2 makes `demo_topologies.py` a test fixture, O-16 deletes `substrate_boundary.py`, and `orchestration/` is not scanned; the list becomes the Python packages, read from the tree |
| `substrate-ui/scripts/check_dead_code.py` | `scripts/check_dead_code.py` | rewrite (F11) | `VULTURE` (54-67) names the same retired modules and not `orchestration/`; baselines follow code (30-31) |
| `substrate-ui/scripts/check_server_refs.py` | `scripts/check_server_refs.py` | stays | holds for the daemon's layering (`server` over `daemon.http`); in pre-commit (line 95) |
| `substrate-ui/scripts/gen_kinds.py` | `scripts/generate_kinds.py` | rewrite (F9, F14) | "gen" is not a word; it imports seventeen names through `substrate_boundary` (lines 30, 44-50, 83, 131-132, 159-167, 212-213), which O-16 deletes; under ruling 3 `language_catalog.Group`, `RELATION_LANES` and `language_drift.WATCHED` come from `orchestration.language`, the rest from `substrate` and `substrate.agents` public names; pre-commit (102) and `tests/test_envelope_kinds_generated_096.py` follow the name |
| `substrate-ui/scripts/gen_signals.py` | `scripts/generate_signals.py` | move (F14) | "gen" is not a word; reads only `current.json` (26); its generated note (31-34) and the tests that name it follow in the commit |
| `substrate-ui/scripts/make_icon.py` | `scripts/make_icon.py` | stays, then rewrite (F13) | builds the committed icon; its source `../substrate-art/MASCOT-canonical-oref.png` (26) lies outside the repository, the same fault as part 1's T17 |
| `substrate-ui/scripts/read_trace.py` | `scripts/read_trace.py` | stays, then rewrite (F9) | one launch's trace for a reader; `trace_reader.ts` is its gate; imports `read_record` through `substrate_boundary` (51-57), which O-16 deletes |
| `substrate-ui/vite.config.ts` | `vite.config.ts` | rewrite (F15) | the build's one entry, `web/reveal.html` (25); its comments (6-15) are history of the classic shell and the UMD copies; principle 7 states what the configuration does; the dev proxy to 8765 (31-33) still matches `server.py:20, 53` |

## 4. The checks that hold the target

Each runs from `substrate-ui/`. Counts are today's; each must reach the stated value at its card and never rise.

1. **Every row mapped.** `python3 -c "import sys; p=open('process/planning/2026-12-10-master-refactor/coverage/reading/part-test-harness-2f.txt').read().split(); t=open('process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2f.md').read(); m=[x for x in p if '| \`'+x+'\` |' not in t]; print(len(p),'files',len(m),'unmapped',m); sys.exit(bool(m))"` prints `32 files 0 unmapped`.
2. **Size.** Part 1's check 2 over `harness scripts`: today it prints from this part `window_host_isolation.ts` 721, `window_host_requests.ts` 558, `write_rate.ts` 555; after F4 to F6, none.
3. **No boundary module.** `grep -rln "substrate_boundary" scripts harness` prints `harness/shakeout/topologies_live.ts`, `scripts/gen_kinds.py`, `scripts/read_trace.py` today (plus `check_complexity.py` and `check_dead_code.py` by name), and nothing after F9 and F11.
4. **Names.** `ls harness/shakeout scripts | grep -E '^(ws|vm|gen)_'` prints `ws_column_opens_down.ts`, `ws_input_caret.ts`, `gen_kinds.py`, `gen_signals.py` today (and `vm_smoke.ts` one folder up); nothing after T14 and F14.
5. **Helpers once.** Part 1's check 4 counts include these files: after T4, `grep -rlE '"init", "-q"' harness --include=*.ts | grep -v library/` and `grep -rlE "function (breaksOf|judgeBreaks)" harness | grep -v library/` print nothing; `grep -rln "function installRecords" harness | grep -v library/committed_records.ts` prints nothing after F1 (2 today).
6. **Contracts.** Part 1's rule `node-test-imports-named-product` takes three more files in `from` (`gates/hosts/window_host_connection_reuse`, `gates/controller/session_controller_smoke`, `gates/tooling/harness_server_keeps_own_trace`) and one more product module in `pathNot`: `web/vm/session_controller` (imported by `vm_smoke.ts:14`, `trace_inherit.ts:16`, `two_installs.ts:27`). `npm run cycles` passes.
7. **Moves are moves.** `check_code_unchanged.py` on each move card with part 1's exclusions.
8. **Sets hold their count.** `npx tsx harness/run_gates.ts --set electron` passes this part's 13 `gates:electron` gates plus `transcript_spacing`; `--set load` adds `write_rate` and `window_host_isolation`; `--set live` adds `applications_live`; `--set node` adds `window_host_requests`, `window_host_connection_reuse`, `session_controller_smoke`, `harness_server_keeps_own_trace`; `--set installed` holds `two_installs`. Plants still fail: `HOST_PLANT=restart-all` exits 1 from `window_host_isolation`; `TRACE_PLANT=cap` and `TRACE_PLANT=server-cap` pass `trace_files` in their planted form; `window_trace_characterization` still exits 2 when the checker passes a dropped `STREAM_ATTACHED` (lines 288-293).

## 5. The cards, in order

Before stage 10 a card here edits each gate at today's path and under today's name, and a file it splits off sits beside its source (part 1, section 1.4, "Where a gate stands before stage 10"); a `harness/gates/<layer>/` path below is where the stage-10 move puts the file. Gates that pin today's behaviour and must assert the fixed one land red in `gate_index.ts`'s `known_failing` set with their expiry card (part 1, T21).

Owners of data first, then the functions that use them. Each card runs alone against the checks it names. Part 1's T4 (helpers), T5 (pixel), T7 (measurements), T8 (skeleton onto the runner) and T14 (names) carry this part's files as well; the cards below are the work those cards do not already state.

**F1. `committed_records` (move).** Move `window_host_requests.ts:49-63` to `harness/library/committed_records.ts`; `golden_master.ts`'s `installRecords` calls it. Owner of data: the installed session folders. Specs: both copies. Gates: `npm run test:window-host`, `npm run golden-master -- --compare`. Check 5's last line reaches 0.

**F2. The move check takes renames.** `check_code_unchanged.py` fails every rename (`STATUS_REASONS`, line 32), and every move card of this refactor renames. Rewrite: a rename whose two texts emit the same code passes; an add or a delete still fails. Spec: its docstring (lines 3-22). Gate: a scratch commit that `git mv`s one gate passes; one that also changes a line fails. Lands in stage 1, before any move card.

**F3. Pixel additions (move).** `transcript_spacing.ts:40-54, 64-79` to `pixel/screenshot_colours.ts` as `textLightness` and `linePitch`; L* from `colour_difference`. After part 1's T5. Gate: `transcript_spacing` passes, printing the same pitches and lightness to 0.1.

**F4. `window_host_requests` under 500 (rewrite).** Split per its row; `window_host_connection_reuse.ts` starts its own daemon through `daemon_requests_rig`, since check 5 today runs inside `checkDaemon` (line 301). Exit codes 0, 1, 2 kept in both. Spec: its header checks 1-5 (lines 8-16). Gates: `npm run test:window-host`, and the new test alone; each prints the same PASS lines as before, 0 FAIL.

**F5. `window_host_isolation` under 500 (rewrite).** Split per its row, after T13 has made `planted_host`. Spec: its header (lines 3-45). Gates: `npm run gate:host-isolation` in `node` and `window` turn modes; with `HOST_PLANT=restart-all` it exits 1.

**F6. `write_rate` under 500 (rewrite).** Split per its row, after T4. Spec: its header (lines 3-37, line 37 removed). Gate: `npm run gate:write-rate` with the default 100 writes and 3 panes, verdicts as before; `PANES=6` still fails with requests pending, exit 1.

**F7. The follow route, in the window trace and the window host's test (rewrite).** `window_trace_characterization.ts` stands in for a stream error by opening the ended record by its path, whose route "sends no `end` event" (lines 218-220); its fixture holds that `STREAM_RECONNECTING`. `window_host_requests.ts` compares `by_path` streams with 651's captures (99-105). When the daemon's one follow route by record root ends with `end` (master defects 1-2; daemon DM19; controller card 15), the detach step needs another way to make an error (closing the daemon's socket under the window host), the fixture is taken again with `--capture`, and the `by_path` jobs read the follow route against captures taken again by part 1's T15. Lands with T15; needs daemon DM19 and controller card 15. Gates: `npm run gate:window-trace` against the new fixture, with the planted drop still exit 2; `npm run test:window-host`.

**F8. Workspace file operations keyed by Workspace (rewrite, with ruling 7's card).** `workspace_files_signals.ts` calls `/api/session/<id>/files`, `/file` and `/files/watch` (37-52) and expects `FILES_WATCH_OPENED` and `FILES_WATCH_CLOSED` keyed by `session_id` (70-71); `turn_attachments_signals.ts:46` writes its fixture file through the same route. When the service host is the one home of these operations and the twelve file signals carry `workspace`, both gates call the service host's operations and `want` names `workspace`. The trace's E1 check (78) stays. Gates: both, alone.

~~**F9. Off `substrate_boundary` (rewrite, before O-16).** `topologies_live.ts:130`, `read_trace.py:57` and `gen_kinds.py` (seventeen names) import through `substrate_boundary`. Each takes the public name: `read_record` from `substrate`; the session topology, responders and vocabulary from `substrate`, `substrate.agents` and `orchestration`; the language catalog's program parts from `orchestration.language` (ruling 3). Gates: `generate_kinds.py --check` exits 0 with the four `.gen.ts` files unchanged; `trace_reader`; `applications_live` on the live roster. Check 3 prints nothing for these three files. O-16 cannot land before this card. Amended 2026-12-13: it needs building blocks B16 (public `read_record`) and orchestration O-14 (`orchestration.language` settings). F14 renames `gen_kinds.py` in stage 10, so this card edits `scripts/gen_kinds.py` and its gate is `gen_kinds.py --check`; the four `.gen.ts` files stay unchanged.~~ **Merged into 2a T2A-3 (sprint 234).**

**F10. The index.** Each gate, measurement and tool of this part is entered in `gate_index.ts` (part 1, T21) with its set (check 8); `transcript_spacing` joins `electron`. `package.json`'s `gates:electron`, `gates:scroll`, `gate:host-isolation`, `gate:window-trace`, `gate:write-rate`, `smoke:vm`, `test:window-host` read from the index. Gate: `scripts/check_gate_index.py` (part 1, T21).

**F11. The Python checks scan the packages (rewrite).** `check_complexity.py`'s `MODULES` (45-53) and `check_dead_code.py`'s `VULTURE` (54-67) name files by hand, so `orchestration/` is unscanned and a deleted module fails ruff. Each reads the repository's Python packages and top-level modules from the tree, less `signals_gen.py` (generated, `check_dead_code.py:39-40`) and `harness/fixtures/` (ruling 15). Baselines carry their entries to the new paths in the same commit. Gates: both exit 0 after `--prune` on today's tree, with no entry added. The baselines are `scripts/complexity_baseline.json` and `scripts/dead_code_baseline.json`. Amended 2026-12-13: nothing precedes this card; the lists name `substrate_boundary.py` until O-16 deletes the file, and a scan from the tree needs no entry for it.

### The defects, each its own card

**F12. The startup measurement waits on a placeholder no longer drawn.** `startup_timing.ts:27` waits for `[placeholder^="type to talk"]` or `input[data-ws-input]`; the input hint is now "type to input" (`web/app/derive/control_notes.ts:11`), so `prompt_visible` times the picker's box only, by the fallback. Fix: wait on the input bar's data attribute, not its text. Gate: one run prints `prompt_visible` for a bound pane and an unbound one.

**F13. The icon's source lies outside the repository.** `make_icon.py:26` reads `../substrate-art/MASCOT-canonical-oref.png`. The output is committed (lines 10-11), so builds do not break, but the tool fails on a machine without the sibling folder. Fix as part 1's T17: the source from an argument, the usage line saying so. Gate: run without the argument exits 1 with the usage line.

**F14. Names.** `gen_kinds.py` to `generate_kinds.py`, `gen_signals.py` to `generate_signals.py`, `vm_smoke.ts` to `session_controller_smoke.ts`, `ws_*` to `workspace_*`, `topologies_live.ts` to `applications_live.ts`, `trace_inherit.ts` to `harness_server_keeps_own_trace.ts`. Each lands in its move card; the generated files' notes (`gen_signals.py:31-34`, `gen_kinds.py:113-115`) and the tests and pre-commit hooks that name a script change in the same commit, among them `tests/tooling/test_signals_generated.py` (moved there by daemon DM0), which names `gen_signals.py`. The `.gen.ts` suffix of the generated files is a file kind, not a word in a name, and stays. Gate: `scripts/check_names.py` (part 1, T22) names no file of this part.

**F15. Comments state what the code does.** `vite.config.ts:6-15` and the sprint histories in `vm_smoke.ts:70-71` and `transcript_follow.ts:14-15, 40-43` become statements or go. Gate: `check_code_unchanged.py` passes the commit.

**F16. The daemon's quit draws a reconnect in every pane.** `window_host_isolation.ts:443-447` records that at quit "a stream whose thread had not yet polled the record's RunFinalised ends without its `end` event, so every pane of every window draws STREAM_RECONNECTING", and the gate counts it without judging. That is the stream-end defect the follow route fixes. Lands red with F7: after daemon DM19, `host_isolation_trace` judges window 1 and window 2 to the quit, and zero reconnects at quit are required.

**F17. Files over 500 lines (move; stage 6, first wave; added 2026-12-13, sprint 234).** `scripts/baselines/file_size.json` allows eight files of this part's layer at 522 to 686 lines that no card split or deleted: `harness/request_deadlines.ts` (648) and in `harness/shakeout/` `editor_inspector` (522), `editor_search` (686), `fanout_and_polls` (680), `four_windows_load` (531), `language_load` (590), `signin_load` (603) and `write_rate` (539). Master section 1 says every file, and ruling 20 exempts only generated files. Each file splits along the phases it drives (the rig, the scene, the assertions) into modules under 500 lines at 100 columns, in place; the cards that move gates to their folders carry the pieces. `harness/file_service_parity.ts` (5,370 lines) is deleted whole by DM20 and is not split. Gate that fails before: `python3 scripts/check_file_size.py` lists the eight; after, none, and each gate runs as the gate index lists it. The entries go to `scripts/baselines/entries/harness-F17.json`.

**F18. `check_names.py` reads every binding (rewrite; stage 6, first wave; added 2026-12-13, sprint 234).** `python_declarations` (`scripts/check_names.py:52-69`) reads function, class and argument names, assignments, `ast.alias` and walrus targets. It does not read `for` targets, comprehension targets, `with ... as`, or `except ... as`; `typescript_declarations` reads `const`, `let`, `var`, `function`, `class`, `interface`, `type` and `enum` and no parameter, destructuring or `catch (e)`. `exc`, `e`, `i`, `k` and `t` stand in the product code unseen, so "every name is a full word" would read green while false. The card makes the checker see every binding of both languages, adds `--count <folder>` (the names the baseline holds under a folder, which the name cards cite in place of a number), and rewrites `scripts/baselines/names.json` to what is there. `tests/test_check_names.py` plants one abbreviation of each binding kind and expects each named; every one fails before. The abbreviation list (`scripts/abbreviations.json`) gains the names the new bindings show. Every name card follows this one.

**F19. Every name in `harness/` and `scripts/` is a full word (rename; stage 10, after F14, F17, F18, 2d D3 to D5; added 2026-12-13, sprint 234).** `python3 scripts/check_names.py --count harness/` and `--count scripts/` print the names; no card carried them, and master T14 demands that `names.json` be `{}` with every layer's names landing in its layer's card. Each becomes a full word with its callers in the same commit, after the gates have moved, so no name is corrected in a file a later card moves. The entries leave `scripts/baselines/entries/harness-F19.json`. Gate: `check_names.py` names no file under `harness/` or `scripts/`.

## 6. Needs from other layers, and contradictions

**Needs.**
- **Part 2 of this layer:** `gate_runner` with a Node-test form, `gate_index.ts`, `run_gates.ts` with an `installed` set, `check_names.py`, and the library homes of `lib/window_load.ts` (used by `window_host_isolation.ts:56-59`, `window_trace_characterization.ts:46`, `write_rate.ts:46-49`), `lib/server.ts`, `lib/client.ts`, `lib/procs.ts` and `lib/multipane.ts` (`write_rate.ts:45`). This part does not name them, since part 1 does not.
- **Part 1:** T13's `planted_host` must take the folder copy of `window_host_isolation.ts:150-167` (subfolders of `dist-main/` copied with `cpSync`, the repository symlinked), which is the newer form of the same plant.
- **Daemon:** one follow route by record root ending with `end` (F7, F16).
- **Hosts and workspace:** ruling 7's Workspace key and the service host's file operations (F8).
- **Orchestration:** the program's public names for `generate_kinds.py` (F9), including `orchestration.language` under ruling 3; O-16 waits for F9.
- **Controller:** card 15's one attach changes which signals `vm_smoke.ts:103-117` expects; the controller's rename of `SessionController` or `__vm` updates `session_controller_smoke`, `harness_server_keeps_own_trace` and `two_installs` in the same card.
- **Window:** `write_rate.ts:30-32` counts a `T4` invariant break for every pane behind the editor as expected. Either the rule is wrong for a hidden pane or the window breaks it. The window plan decides, and the gate's `judgeBreaks` follows.

**Contradictions with the master plan, from the full read.**
1. **Master section 9.2 ("A move passes the moved-lines diff ... and the comment check") against `check_code_unchanged.py:32`.** The comment check fails any rename by design ("a comment-only change creates, removes and renames no file", lines 14-15), so every move card fails it as written. F2 lands in stage 1, before the first move.
2. **Master section 7 ("Gates import only their own folder, their library and a named list of product modules") against the controller's Node tests.** `vm_smoke.ts:14`, `trace_inherit.ts:16` and `two_installs.ts:27` import `web/vm/session_controller` to drive the controller in Node; the named list must hold it (check 6).
3. **Master section 8, stage 1 ("the size, width, name and coverage checks ... by `check_code_unchanged.py`") against `check_complexity.py:45-53` and `check_dead_code.py:54-67`.** Both scan a hand list that names `substrate_boundary.py`, which section 7 says "does not exist" at the end, and neither scans `orchestration/`. Without F11, stage 5's packages go unchecked and O-16 breaks both checks.
4. **Master ruling 2 ("`demo_topologies.py` is a substrate-ui test fixture") against the same two lists.** Both scan `demo_topologies.py` as product code (`check_complexity.py:49`, `check_dead_code.py:62`); after ruling 2 it falls under the test exclusions.
5. **Part 1's gate folders against this part's files.** Part 1 names six folders. `trace_reader.ts` tests a script and `trace_inherit.ts` the harness's own server; neither is a product layer's claim, so this part adds `gates/tooling/`.
