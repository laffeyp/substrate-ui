# PLAN: the master refactor, test harness and tooling, part 2c

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md`, bound by its goal, principles, nouns and the rulings of its section 6. Scope: the 13 files of `../coverage/reading/part-test-harness-2c.txt`. Library modules, folders and card numbers of part 1 (`PLAN-2026-12-10-master-refactor-test-harness-part-1.md`) are reused by name; this part's cards are numbered T2c.1 on, after part 1's T1 to T20.*

## 1. Read in full: 13 of 13 files

Every listed file was read with `Read`, start to end; `harness/shakeout/lib/window_load.ts` (1,551 lines, 99 KB) in three consecutive ranges, 1-520, 521-1040, 1041-1551, no line skipped. Also read in full: the master plan (164 lines) and part 1 (305 lines). Facts outside the 13 files were taken by command only: `package.json`'s scripts naming each file, `grep -rl lib/window_load harness` (43 importers), and line counts at 100 columns, each line counted as `max(1, ceil(columns / 100))`.

What the 13 files are, read whole:

- **One library file far over size.** `lib/window_load.ts` is 1,972 lines at 100 columns. It holds eight decisions: the request tracker on the Node side (`Network`, lines 70-265) and in the page (`TRACKER_SCRIPT`, 267-405), Chromium's sockets read by `lsof` (407-418), steps and verdicts (420-456), pane driving (458-517, 886-905), what a person does in an editor under load (519-841, 843-860), streaming sessions and the quit (862-959), the daemon relay with its HTTP framing (961-1460), the held-request report (1462-1503), the service host's route checks (1505-1535) and a trace read (1537-1551).
- **Eleven gates.** Each exits 0 or 1 (`lifecycle_gates.ts:241`, `main_signals.ts:107`, `naming_sessions.ts:68`). Nine are in `gates:electron`; `main_free.ts` has `gate:main-free`; `long_session_open.ts` and `message_refused_order.ts` are in no script.
- **One gate over size.** `main_free.ts` is 613 lines at 100 columns: a gate (bounds, lines 27-39, 479-491) wrapped round four probes and a flood child process (74-268).

Helpers written again here that part 1's library already names: `until` polling on `settled` (`message_refused_order.ts:25-31`); the `APP_BOOTED` packaged read (`message_refused_order.ts:85-86`); a session record read from disk (`menu_commands.ts:17-30`, `long_session_open.ts:117-121`); a trace read from `main.jsonl` (`lifecycle_gates.ts:57-64`, `long_session_open.ts:34-51`, `main_signals.ts:68-71`, `main_free.ts:229-232`); menu items clicked in main (`menu_commands.ts:38-44`, `main_signals.ts:50, 55`, `main_free.ts:289`); nearest-rank percentiles (`main_free.ts:130-139`); raw `fetch` to the daemon (`lifecycle_gates.ts:67, 96, 120`, `long_session_open.ts:75, 104`).

## 2. The target these files feed

All paths are relative to `substrate-ui/`. Lines are estimates at 100 columns from the current text; `scripts/check_file_size.py` (part 1, T22) decides.

### 2.1 Library modules made from `window_load.ts`

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `harness/library/request_tracker.ts` | Request (as the window sent it) | how a window's requests are read at Chromium's network and at the client boundary into one list, when one counts as held or timed out, and the held-request report (`reportTracker`, `heldRequests`) | the tracked list, peaks, the boundary's wrapped and hooked flags | `request_tracker_page_script`, `step_verdicts`, playwright types | 330 |
| `harness/library/request_tracker_page_script.ts` | Request (as the page hands it over) | the page-side observer: which prototype methods and which port messages are wrapped, and the record each reports | the page's `__loadTracker` | none | 185 |
| `harness/library/pane_driving.ts` | Pane | a pane's state read, attach, split (by focus and by largest), focus, the editor toggled, a message sent from the bar with the bar's geometry on a miss; part 1's `firstTurn`, `openEditor`, `leaveEditor` (part 1, line 201) | none | `window_reading`, `step_verdicts`, playwright types, `web/vm/signals.gen` | 140 |
| `harness/library/editor_load_exercise.ts` | Editor session (under load) | what a person does in one pane's editor under load: the workspace's files, open, type and save, scroll, slice reads, the watch, search, save before send | the workspace files it writes | `editor_reading`, `pane_driving`, `request_tracker`, `daemon_client`, `scratch_folders` | 230 |
| `harness/library/editor_load_families.ts` | Editor session (under load) | the families round 1 does not drive: replace and undo, tree find and quick open, a grammar chunk, links from code and Markdown, the bytes view | none | `editor_load_exercise`, `editor_reading`, `request_tracker` | 260 |
| `harness/library/streaming_sessions.ts` | Session (streaming) | the scripted five-minute turn, a session made over the API, streams started per pane from the gate or the bar, the extra session's reply | none | `daemon_client`, `pane_driving`, `step_verdicts` | 110 |
| `harness/library/daemon_relay.ts` | Relay | taking the daemon's socket, forwarding, holding a planted route, stubs and waits, peaks | the relay socket and `daemon.sock.real`, the request list, stubs, waiters | `http_framing`, node | 330 |
| `harness/library/http_framing.ts` | HTTP message | cutting HTTP/1.1 bytes into heads and bodies, encoding a stub's reply, one request to the daemon on its own connection | none | node | 220 |
| `harness/library/service_host_route_checks.ts` | Route (the service host's) | which routes a relay must not see at the daemon, and the control that proves the relay saw any | none | `daemon_relay` | 60 |

Added to part 1's modules: `step_verdicts.ts` gains `Verdict`, `Steps`, `READ_BOUND`, `POLL_MS`, `sleep` and `pollUntil` (window_load's `until`, lines 446-456, merged with `lib/daemon_api.ts`'s `pollUntil` that `naming_sessions.ts:13` imports); `trace_reading.ts` gains `fileServiceRecords` (1537-1551) and the four `main.jsonl` readers of section 1; `main_process_driving.ts` gains `quit` (949-959) and the menu clicks; `statistics.ts` gains `nearest` and `dist` (`main_free.ts:130-139`); `record_reading.ts` gains `endSource` (`menu_commands.ts:17-30`); `window_reading.ts` gains the reader of `__substrateInputBar` (`message_refused_order.ts:49-50`), a page global part 1 does not list. `chromiumConnections` (407-418) and `lifecycle_gates.ts`'s `backendsFor` (48-54) go to part 2's process module, today `lib/procs.ts`. `sessionApi` (869-872) is an alias of `daemonAt` and is deleted; its callers call `daemon_client`.

### 2.2 Gates

| Folder | Gates from this part | Helpers kept in the folder |
|---|---|---|
| `harness/gates/electron_main/` | `lifecycle.ts`, `main_signals.ts`, `main_free.ts` | `main_free_probes.ts` (~200: the loop, histogram and frame probes, the trace counter, the flood child) |
| `harness/gates/window/` | `long_session_open.ts`, `menu_commands.ts`, `meta_inspector_inputs_outputs_scene.ts`, `model_chip_indicator.ts`, `model_down_drills.ts`, `model_half_starts_session.ts`, `naming_sessions.ts` | none |
| `harness/gates/controller/` | `message_refused_order.ts` | none |
| `harness/gates/orchestration/` | `missing_workspace_named.ts` | none |

`main_free.ts` keeps the header, the rig, the stages, the report and the verdict (~390). Every gate here goes onto part 2's `runGate(name, body)` in part 1's T8.

## 3. The mapping

One row per file of `../coverage/reading/part-test-harness-2c.txt`, paths as listed. "Move" is checked as a move, with part 1's exclusions: import lines, the gate skeleton T8 replaces and the call sites T4 rewrites.

| Path | Goes to | Action | Reason |
|---|---|---|---|
| `substrate-ui/harness/shakeout/lib/window_load.ts` | `harness/library/request_tracker.ts` (70-265, 1462-1503); `harness/library/request_tracker_page_script.ts` (267-405); `harness/library/step_verdicts.ts` (55, 60, 68, 420-456); `harness/library/pane_driving.ts` (458-517, 886-905); `harness/library/editor_load_exercise.ts` (61-66, 519-623, 808-860); `harness/library/editor_load_families.ts` (625-806); `harness/library/streaming_sessions.ts` (56-59, 61-63, 862-947); `harness/library/main_process_driving.ts` (949-959); `harness/library/daemon_relay.ts` (1025-1047, 1080-1125, 1223-1460, `HangPlant` 972-976); `harness/library/http_framing.ts` (1049-1079, 1127-1221); `harness/library/service_host_route_checks.ts` (1505-1535); `harness/library/trace_reading.ts` (1537-1551); part 2's process module (407-418); header (1-40) split to each module's own; `plantHang` (978-1023) and `sessionApi` (869-872) deleted | rewrite (T2c.2, T2c.3) | 1,972 lines at 100 columns and eight decisions; `plantHang` holds a route the way `watchDaemon` does (1225-1227, 1327), a second relay for one job; the editor helpers `treeRows`, `codeText`, `activeTab` (519-521) are `editor_reading`'s |
| `substrate-ui/harness/shakeout/lifecycle_gates.ts` | `harness/gates/electron_main/lifecycle.ts` | move (T8), then rewrite (T2c.6) | the app's lifecycle in main: windows closed and `activate`, a backend that cannot start, deep links, the backend's death (lines 3-18); it launches Electron itself (40-46) and calls `fetch` three times (67, 96, 120), so it takes `launch` and `daemon_client`; `mainTrace` (57-64) to `trace_reading` |
| `substrate-ui/harness/shakeout/long_session_open.ts` | `harness/gates/window/long_session_open.ts` | move (T8), then rewrite (T2c.8) | the window opening a long record survives it (lines 3-11); its build phase (61-157) is part 1's `long_record_build` (T12); its `fetch` (75, 104) to `daemon_client`; `traceSignals` (34-51) to `trace_reading` |
| `substrate-ui/harness/shakeout/main_free.ts` | `harness/gates/electron_main/main_free.ts` (1-72, 272-451, 453-499); `harness/gates/electron_main/main_free_probes.ts` (74-126, 141-270); `harness/library/statistics.ts` (128-139) | rewrite (T2c.4) | 613 lines at 100 columns; the claim is main's event loop under load (3-6, 27-32), so the gate is Electron main's; the probes are its rig |
| `substrate-ui/harness/shakeout/main_signals.ts` | `harness/gates/electron_main/main_signals.ts` | move (T8) | main's own records in order (lines 3-17); its menu clicks (50, 55) to `main_process_driving`, its trace read (68-71) to `trace_reading` |
| `substrate-ui/harness/shakeout/menu_commands.ts` | `harness/gates/window/menu_commands.ts` | move (T8) | Settings and Close Pane as the window handles them (lines 3-8); `clickMenu` (38-44) to `main_process_driving`, `endSource` (17-30) to `record_reading` |
| `substrate-ui/harness/shakeout/message_refused_order.ts` | `harness/gates/controller/message_refused_order.ts` | move (T8) | the controller restores a refused draft and does not count the turn (lines 3-12); `until` (25-31) to `window_reading.untilSettled`, the `APP_BOOTED` read (85-86) to `trace_reading`; in no script, entered in the `electron` set (T2c.7) |
| `substrate-ui/harness/shakeout/meta_inspector_io_scene.ts` | `harness/gates/window/meta_inspector_inputs_outputs_scene.ts` | move (T8) | the meta pane's inspector, inputs-and-outputs and scene Views (lines 3-9); "io" is not a word |
| `substrate-ui/harness/shakeout/missing_workspace_named.ts` | `harness/gates/orchestration/missing_workspace_named.ts` | move (T8) | the CLI driver refuses before it spawns and names the folder (lines 3-9); a driver's choice is orchestration's (ruling 4); live roster |
| `substrate-ui/harness/shakeout/model_chip_indicator.ts` | `harness/gates/window/model_chip_indicator.ts` | move (T8) | the top bar's chip is an indicator (lines 3-11) |
| `substrate-ui/harness/shakeout/model_down_drills.ts` | `harness/gates/window/model_down_drills.ts` | move (T8) | ↓ in the model column (lines 3-9); live roster |
| `substrate-ui/harness/shakeout/model_half_starts_session.ts` | `harness/gates/window/model_half_starts_session.ts` | move (T8) | the workspace bar left to right (lines 3-16) |
| `substrate-ui/harness/shakeout/naming_sessions.ts` | `harness/gates/window/naming_sessions.ts` | move (T8) | the top bar's name reaches the daemon and holds (lines 3-8); `pollUntil` from `step_verdicts` |

## 4. The checks

Each runs from `substrate-ui/`. Counts are today's; each reaches the stated value at its card and never rises.

1. **Every row mapped.** `python3 -c "import sys; p=open('process/planning/2026-12-10-master-refactor/coverage/reading/part-test-harness-2c.txt').read().split(); t=open('process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2c.md').read(); m=[x for x in p if '| \`'+x+'\` |' not in t]; print(len(p),'files',len(m),'unmapped',m); sys.exit(bool(m))"` prints `13 files 0 unmapped`.
2. **Size.** Part 1's check 2 names `window_load.ts` 1,972 and `main_free.ts` 613 today; none after T2c.2 and T2c.4.
3. **The library file is gone.** `grep -rl "lib/window_load" harness | wc -l` prints 43 today, 0 after T2c.3.
4. **One relay.** `grep -rn "function plantHang" harness | wc -l` prints 1 today, 0 after T2c.5.
5. **One copy of each helper.** Part 1's check 4 lines include this part's files: `nearest` (`main_free.ts:130`), `until` (`message_refused_order.ts:25`), `APP_BOOTED packaged` (`message_refused_order.ts:86`), and `fetch(` in `lifecycle_gates.ts` and `long_session_open.ts` (5 calls); all 0 after T4.
6. **Page globals.** Part 1's check 6, amended: the pattern gains `__substrateInputBar`, and the excluded files are `library/window_reading.ts` and `library/request_tracker_page_script.ts` (section 6, contradiction 1).
7. **Contracts.** `npm run cycles` with part 1's harness rules; `request_tracker_page_script.ts` names product methods only as strings, so it imports nothing from `web/`.
8. **Sets.** `npx tsx harness/run_gates.ts --set electron` passes the 9 gates of this part in `gates:electron` today plus `message_refused_order`; `--set load` adds `main_free`; `long_session_open` is entered in a `known_failing` set until T2c.8 closes.

## 5. The cards, in order

Before stage 10 a card here edits each gate at today's path and under today's name, and a file it splits off sits beside its source (part 1, section 1.4, "Where a gate stands before stage 10"); a `harness/gates/<layer>/` path below is where the stage-10 move puts the file. Gates that pin today's behaviour and must assert the fixed one land red in `gate_index.ts`'s `known_failing` set with their expiry card (part 1, T21).

**T2c.1 The checks.** Add check 1 to `scripts/check_layer_plan_rows.py`'s list and checks 3 and 4 to `scripts/check_harness_shape.py` in report mode. Graded by the counts of section 4.

**T2c.2 `window_load.ts` split (rewrite of placement, bodies moved).** Owners of state first: `daemon_relay.ts` and `http_framing.ts`, then `request_tracker.ts` and its page script, then `step_verdicts.ts`'s additions, `pane_driving.ts`, `streaming_sessions.ts`, `editor_load_exercise.ts`, `editor_load_families.ts`, `service_host_route_checks.ts`; one module per commit, each a moved-lines diff with `window_load.ts` re-exporting the moved names until T2c.3. Needs part 2's H4 (`harness/library/` by move). Spec: each block's own comment (the header's paragraphs, 3-39). Gates: `connection_budget`, `four_windows_load`, `close_and_cancel_pane`, `editor_save_on_send`, `main_free`, each alone; with `GATE_PLANT_NO_STUB=<gate>` each of the five stub gates fails (header, 38-39); with `LOAD_PLANT_HANG=1` `connection_budget` fails naming the held route.

**T2c.3 The 43 importers call the library.** Each importer's `./lib/window_load` import becomes the library modules it uses; `window_load.ts` is deleted. Gate: check 3 prints 0; `npx tsc -p harness`; the `electron` and `load` sets pass at the same count.

**T2c.4 `main_free.ts` under 500 (rewrite).** Split per its row; `nearest`, `dist` to `statistics.ts`. The flood child re-runs `__filename` with `--flood` (102, 495): after the split it runs `main_free_probes.ts`, which then owns the `--flood` entry. Spec: the header's bounds (27-39) and exit codes (36-39). Gates: `npm run gate:main-free` exits 0; `RAMP=1` reports each stage and exits 0; `LOAD_PLANT_HANG=1` exits 1.

**T2c.5 One relay (defect).** `plantHang` (978-1023) holds `LOAD_PLANT_HANG`'s route by a relay of its own, and `watchDaemon` (1225-1227, 1327) holds the same route; with `SUBSTRATE_POOL_STATS_DIR` set `plantHang` returns `watchDaemon` instead (982). Two relays take the same socket by the same rename (1005-1013, 1409-1417). Fix: `plantHang`'s callers call `watchDaemon(launch)`; `plantHang` is deleted. Gate first, red: a gate run with `LOAD_PLANT_HANG=1` and the relay's `describe()` names the held request in both paths. Then check 4 prints 0.

**T2c.6 `lifecycle` onto the launcher (rewrite).** `lifecycle_gates.ts` launches Electron itself with `LIFECYCLE_APP` (33, 40-46) and four claims in one exit (235-241). It takes part 2's `launch` with a home override for F7's file-as-home (148-151) and F9's `PYTHONPATH` (210-214); its `fetch` calls go to `daemon_client`. Spec: F5-F9 (3-18). Gate: `npm run gates:lifecycle` passes, source and with `SHAKEOUT_APP`.

**T2c.7 Gates in no set (defect).** `message_refused_order.ts` and `long_session_open.ts` are named by no script; nothing runs them. `message_refused_order` enters the `electron` set; `long_session_open` the `known_failing` set (T2c.8). Gate: `scripts/check_gate_index.py` (part 1, T21) lists every gate file in a set.

**T2c.8 `long_session_open` asserts what it says (defect).** The header says "On today's tree the gate FAILS" (line 11), and the gate is in no script, so a passing or failing window goes unseen. Its comment says the last row is accepted "within 100" of the total (236); the code accepts 500 (237). Fix: the comment states 500 and why (hidden kinds), and the gate runs once on today's tree; it enters `electron` when it passes, and stays in `known_failing` with its failing verdict recorded otherwise. Its build phase calls part 1's `long_record_build` (T12). Gate: `npx tsx harness/gates/window/long_session_open.ts` and its verdict line.

**T2c.9 Names.** `lifecycle_gates` to `lifecycle`, `meta_inspector_io_scene` to `meta_inspector_inputs_outputs_scene`, the `lens` words in `meta_inspector_io_scene.ts`'s comments (3, 8) to View; they land in their move cards and this card checks them. Gate: `scripts/check_names.py` (part 1, T22) names no file of this part.

## 6. Needs from other layers, and contradictions

**Needs.**
- **Part 2 of this layer:** `harness/library/` by move (part 2b's H2b-2 and H2b-3), `launch` with home and environment overrides (T2c.6), the process module that holds `lib/procs.ts`, `check_gate_index.py` with a `known_failing` set.
- **Controller:** card 15's one attach changes what the tracker wraps: `streamRecord` and `streamRecordByPath` on `ElectronSubstrateClient`'s prototype (`window_load.ts:331-332`), reached through `window.__vm.get(1).client` (300-303). The page script changes in the same commit as that card, or every load gate reads no stream. The rename of `__vm` reaches the tracker's setter (335-346).
- **Window and editor:** `window_link.ts`'s `windowLinkObserver` on `window.__windowLinkObserver`, its `w`/`e` id prefixes and its `{ op, id }` messages (276-284, 376) are a contract this tracker reads; a change to them changes the page script in the same commit. The meta pane's chips read "i/o" and "scene" by text (`meta_inspector_io_scene.ts:66, 87`); the rename of the lens words carries the gate's strings.
- **Hosts and workspace (ruling 7):** session-keyed routes this part's code names: `window_load.ts:579-581` (`/lines`, `/bytes`), 586 (`/files/watch`), 700 (`/files/find`), 834 (`PUT /file`), the route patterns of `readsNotAtDaemon` and `writesNotAtDaemon` (1513-1514, 1529-1530), and `main_free.ts:81`'s flood. That card rewrites them in its commit.
- **Daemon:** `lifecycle_gates.ts:96` runs `best_of_n_verified` by `POST /api/topology/<name>/run`; ruling 2 keeps the wire name, so the route must keep answering it.

**Contradictions, with line evidence.**
1. **Part 1, section 1.1 and check 6 ("`window_reading.ts` ... is the one reader of ... `__windowLinkObserver`") against the tracker.** `TRACKER_SCRIPT` installs a setter on `window.__windowLinkObserver` and wraps its methods (`window_load.ts:348-374`), and a setter on `window.__vm` (335-346); it must run as an init script before the page's own (`186`), which a read helper in `window_reading` does not do. This part names `request_tracker_page_script.ts` as a second, separate owner, and check 6 excludes both files.
2. **Master section 7 ("Gates import only their own folder, their library and a named list of product modules").** `window_load.ts` imports `POOL_STATS_DIR_ENV` from `electron/window_host/requests` (48) and `PaneDrawnConnection` from `web/vm/signals.gen` (47), and `long_session_open.ts` imports `SessionStatus` from `web/vm/statuses.gen` (18); these join part 1's named list. `web/vm/statuses.gen` is not on it.
3. **Master section 7 ("Only `RecordView` writes per-record state") read with the tracker.** The tracker replaces methods on the pane client's prototype in the running page (`window_load.ts:303-333`) and `MessagePort.prototype.postMessage` (399-403). It writes no record state, but it does write product code's methods at run time; the contract's check must not read a harness init script as product code.
4. **Master section 8, stage 10 ("each layer's gate folder after its product moves") against T2c.2.** Forty-three gates in every folder import `window_load.ts`; its split cannot wait for stage 10's per-layer moves, so T2c.2 and T2c.3 belong in stage 2 with part 1's T4.
5. **Master section 6, ruling 4 placement of `missing_workspace_named`.** The refusal is `CliResponder`'s (`missing_workspace_named.ts:8-9`); ruling 4 puts responders in the agent library and the driver choice in orchestration. The gate drives the program end to end, so it sits in `gates/orchestration/`; if the refusal moves to the agent library, the gate's folder does not change, since a gate is placed by the program behaviour it checks.
