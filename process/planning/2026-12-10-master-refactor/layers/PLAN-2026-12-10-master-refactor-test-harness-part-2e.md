# PLAN: the master refactor, test harness and tooling, part 2e

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md`, bound by its goal, principles, nouns and section 6 rulings. Scope: the 23 files of `../coverage/reading/part-test-harness-2e.txt`, `signin_load.ts` to `tools_index.ts`. Library modules, gate folders, card names T4-T14 and checks are part 1's (`PLAN-2026-12-10-master-refactor-test-harness-part-1.md`); this part adds rows and cards numbered E1 onward. The old test-harness draft was not read.*

## 1. Read in full: 23 of 23 files

Every file was read with `Read`, start to end, none over the cap. Also read in full: the master plan (164 lines) and part 1 (305 lines). Facts outside the 23 files were taken by command only: line counts at 100 columns (`max(1, ceil(columns / 100))` per line) and which `package.json` script names each file. Sixteen of the 23 appear in the `gates:electron` chain (line 42); `signin_load.ts` has `gate:signin-load` (line 52); `tasks_gate.ts` has `gates:tasks` (line 40); the four flow files and `tool_output_claude.ts` are in no script by name (the flows run through `run.ts`).

**What the 23 files are, read whole.**

- **Flows, 4 files.** `slash_router.ts:17-80`, `stream_reconnect.ts:32-97` and `tool_delegate_many.ts:19-133` each `export const flow: Flow`; `tools_index.ts:13-37` is the list of 22 tool flows (21 made by `makeToolFlow`, plus `tool_delegate_many`). `stream_reconnect` kills and restarts the flow context's server (`ctx.server.kill()`, 58-61).
- **Electron gates, 17 files**, each on the skeleton T8 replaces (`launchArgs`, `electron.launch`, `firstWindow`, `waitForApp`, try, close, cleanup, `process.exit`), except `tasks_gate.ts`, which builds its own launch (33-39) and never cleans its scratch folders.
- **A Node gate, 1 file.** `stream_resume.ts` starts its own `server.py` (`ServerHandle`, 86-87), drives `SessionController` in process, and checks two claims: Part A, the daemon's SSE contract (`id:` per frame, `Last-Event-ID` over `since_seq`, 163-178), and Part B, the controller's reconnect and resume (131-161).
- **One load gate over 500 lines.** `signin_load.ts`, 752 lines at 100 columns, carries its own copies of part 1's helpers: `breaksOf`/`judgeBreaks` (458-481), `runAt`/`smallestFailing` (486-500), `printVerdicts`/`countByRoute`/`printFailure` (417-442), and the peak-overlap count `mostAtOnce` (166-173).

**Copies in this part of helpers part 1 already homes.**

| Helper | Files here | Lines |
|---|---|---|
| scratch git repository (`"init", "-q", "-b", "main"`) | 2 | `tool_output_claude.ts:51-53`, `tool_output_formatted.ts:61-63` |
| token ink by median of pixels far from a ground, `rgb(hex)` | 4 | `tool_output_claude.ts:33-47`, `tool_output_formatted.ts:35-50`, `tool_output_text.ts:34-48`, `tool_summary_lines.ts:33-47` |
| box average at an element's corner | 1 | `tool_output_text.ts:51-62` |
| CSS `rgb()` parse | 1 | `tool_output_raw.ts:34-37` |
| raw `fetch` to the daemon from the gate | 5 | `terminal_type.ts:80-82`, `tool_output_formatted.ts:90-92`, `tool_output_raw.ts:62-64`, `tool_output_text.ts:88-90`, `tool_summary_lines.ts:66-68` |
| session made by POST then `attachExisting` in pane 1 | 5 | same five files, the next two lines each |
| `__noTranscriptWindowing` and the tool-view chip picked in Settings | 5 | `tool_output_claude.ts:83-86`, `tool_output_formatted.ts:99-104`, `tool_output_raw.ts:70`, `tool_output_text.ts:96-102`, `tool_summary_lines.ts:74-79` |
| `window.__substrateToolOutputMode` written from the page | 2 | `tool_output_raw.ts:86`, `tool_output_text.ts:160` |
| `__substrateSettings` written from the page | 1 | `tool_output_formatted.ts:206` |
| a private `until` | 3 | `stream_reconnect.ts:26-29`, `stream_resume.ts:32-39`, and `signin_load.ts` imports `window_load`'s |
| run folder `runs/packaged/sprint-N-...` | 6 | `signin_load.ts:549-551`, `tool_output_claude.ts:70`, `tool_output_formatted.ts:80`, `tool_output_raw.ts:52`, `tool_output_text.ts:78`, `tool_summary_lines.ts:57` |
| content size 1512 x 945 set in main | 7 | `signin_load.ts:232`, `stream_follows_bottom.ts:59` (`setSize`), `terminal_type.ts:79`, the four tool-output gates |
| `breaksOf`, `judgeBreaks` | 1 | `signin_load.ts:456-481` |

## 2. The target this part feeds

No new library module. This part's files put code into part 1's modules and folders.

| Path | Noun | Decision hidden | State it alone writes | May import | Lines at 100 columns |
|---|---|---|---|---|---|
| `harness/library/scratch_repository.ts` (part 1) | Scratch repository | as part 1 | as part 1 | as part 1 | unchanged; two more callers |
| `harness/library/daemon_client.ts` (part 2) | Daemon client | the gate's requests to the daemon: POST a session with a script, POST a turn, GET a manifest, read SSE frames by `id:` (`stream_resume.ts:44-83`) | none | node | +45 for the SSE reader |
| `harness/library/window_reading.ts` (part 2) | View (the page's) | adds the one writer of `__substrateToolOutputMode`, `__substrateSettings` and `__noTranscriptWindowing` | the page's three globals | playwright types | +30 |
| `harness/library/main_process_driving.ts` (part 1) | Main process | adds `setContentSize` as part 1 names it | none | playwright types | unchanged |
| `harness/library/trace_reading.ts` (part 2) | Trace | `invariantBreaks` (part 1) takes `signin_load.ts:456-481` as a fifth copy | none | node | unchanged |
| `harness/library/pane_count_sweep.ts` (part 1) | Sweep | takes `signin_load.ts:486-500` as a third copy | none | node | unchanged |
| `harness/library/step_verdicts.ts` (part 2) | Step verdict | `printVerdicts`, `byRoute`, `printFailure` take `signin_load.ts:417-442` | none | none | unchanged |
| `harness/library/statistics.ts` (part 1) | Statistic | gains `mostAtOnce`, the peak count of overlapping intervals (`signin_load.ts:166-173`) | none | none | 60 → 70 |
| `harness/library/run_folder.ts` (part 1) | Run folder | takes the six copies above | the run folder | as part 1 | unchanged |
| `harness/pixel/screenshot_colours.ts` (part 1) | Colour sample | gains `inkOf(png, ground, cut)` from the four `ink` copies, `hexColour`, `cssColour` and the corner sample (`tool_output_text.ts:51-62`) | none | `png`, `colour_difference` | 120 → 170 |
| `harness/gates/window/tool_output_session.ts` (new, folder helper) | Fixture (tool-output session) | how the five tool-output gates make their session: the large workspace, a scripted deterministic session attached to pane 1, windowing off, a tool view picked | none | `library/`, `pixel/` | ~60 |
| `harness/flows/tool_flows.ts` | Flow list | which tool flows run, one per tool | none | part 2's `tool_flow`, `flows/tool_delegate_many` | 65 |

**Placement by what each thing is.**

- `gates/window/` takes 15 gates: the slash menu, hint, keys and Tab (the input bar's drawing); `split_returns_to_panes`; `stream_follows_bottom`; `structure_lists_producers`; `studio_page`; `terminal_type`; the five tool-output gates and `tool_output_toggle`. Each claims what the window draws.
- `gates/controller/` takes `think_level` (the controller's `/think` command writes `reasoningEffort` and the manifest, 67-87) and `stream_resume_controller` (Part B: the controller's reconnect cursor).
- `gates/daemon/` (a new folder; part 1 has none) takes `stream_resume_daemon` (Part A: a route's frame ids). The claim is the daemon's follow route, and ruling 10 and daemon DM19 make that route the daemon's.
- `gates/hosts/` takes `signin_load` (the pool of six under a long stream and per-key stdin, 3-12; the sign-in terminal is the daemon's process by ruling 4, but the claim measured is the pool and the window link).
- `gates/orchestration/` takes `tasks_gate` as `background_task_stop.ts`: the daemon reports the task stopped and no `sleep 301` remains (5-7, 70-74).
- `harness/flows/` takes the four flows.

**Module count.** 1 new gate-folder helper, 1 flow list, 1 new gate folder; 19 gates after the split (17 Electron moved, `stream_resume` split in two); 3 flows moved; `signin_load` brought under 500 by T4-style extraction.

## 3. The mapping

| Path | Goes to | Action | Reason |
|---|---|---|---|
| `substrate-ui/harness/shakeout/signin_load.ts` | `harness/gates/hosts/sign_in_load.ts` (48-415, 502-564 less what moves); `library/trace_reading.ts` (456-481); `library/pane_count_sweep.ts` (483-500); `library/step_verdicts.ts` (417-442); `library/statistics.ts` (166-173) | rewrite (E3) | 752 lines at 100 columns; the sign-in card under a full pool (3-12); "signin" is not a word |
| `substrate-ui/harness/shakeout/slash_choice_keys.ts` | `harness/gates/window/slash_choice_keys.ts` | move (T8) | arrow keys in the slash choice menu (3-7); `daemonOf(...).get` manifest read stays on `daemon_client` |
| `substrate-ui/harness/shakeout/slash_inline_hint.ts` | `harness/gates/window/slash_inline_hint.ts` | move (T8) | the hint's fixed column (3-9) |
| `substrate-ui/harness/shakeout/slash_menu.ts` | `harness/gates/window/slash_menu.ts` | move (T8) | the menu lists `slashCatalog()` and `/help` rows (3-8) |
| `substrate-ui/harness/shakeout/slash_router.ts` | `harness/flows/slash_router.ts` | move (T6) | a flow (17-80) over the controller in process |
| `substrate-ui/harness/shakeout/slash_tab_complete.ts` | `harness/gates/window/slash_tab_complete.ts` | move (T8) | Tab completes command names (3-7) |
| `substrate-ui/harness/shakeout/split_returns_to_panes.ts` | `harness/gates/window/split_returns_to_panes.ts` | move (T8) | a split from meta or a page returns to the panes (3-6) |
| `substrate-ui/harness/shakeout/stream_follows_bottom.ts` | `harness/gates/window/stream_follows_bottom.ts` | move (T8), then E6 | the meta view's stream follows the bottom (3-9); "lens" in its header (3, 21) is a retired word for a View |
| `substrate-ui/harness/shakeout/stream_reconnect.ts` | `harness/flows/stream_reconnect.ts` | move (T6), then T15 | a flow (32-97); it pins `STREAM_RECONNECTING` and a second `STREAM_ATTACHED` (63-84), which the one attach changes |
| `substrate-ui/harness/shakeout/stream_resume.ts` | `harness/shakeout/stream_resume_daemon.ts` (Part A: 1-14, 43-83, 163-178) and `harness/shakeout/stream_resume_controller.ts` (Part B: 15-22, 85-161) in stage 2, moved to `harness/gates/daemon/` and `harness/gates/controller/` by T8 in stage 10; `readSse` (44-83) to `library/daemon_client.ts` | rewrite (E4) | two claims on two layers (10-22); a Node gate with its own server |
| `substrate-ui/harness/shakeout/structure_lists_producers.ts` | `harness/gates/window/structure_lists_producers.ts` | move (T8), then E6 | the structure View against the record's `topology_graph` (3-14, 67-74); "lens" at line 12 |
| `substrate-ui/harness/shakeout/studio_page.ts` | `harness/gates/window/studio_page.ts` | move (T8) | the Studio page (3-10) |
| `substrate-ui/harness/shakeout/tasks_gate.ts` | `harness/gates/orchestration/background_task_stop.ts` | move (T8), then E5 | the stop reaches the daemon and the process ends (5-7); its own launch (33-39) is the defect of E5 |
| `substrate-ui/harness/shakeout/terminal_type.ts` | `harness/gates/window/terminal_type.ts` | move (T8), then E5 | Settings' terminal-type controls write `--term-*` (3-20); `mkdtempSync` (70) is never removed (E5); its `fetch` (80-82) to `daemon_client` (T4) |
| `substrate-ui/harness/shakeout/think_level.ts` | `harness/gates/controller/think_level.ts` | move (T8) | `/think` sets the snapshot's knob and the manifest (3-14) |
| `substrate-ui/harness/shakeout/tool_delegate_many.ts` | `harness/flows/tool_delegate_many.ts` | move (T6) | a flow (19-133) |
| `substrate-ui/harness/shakeout/tool_output_claude.ts` | `harness/gates/window/tool_output_claude.ts` | move (T8) | Claude Code's tool cards formatted (3-17); live roster, in no script (81-82), entered in the `live` set; repository copy (51-53) to `scratch_repository`, `ink` (35-47) to `screenshot_colours` |
| `substrate-ui/harness/shakeout/tool_output_formatted.ts` | `harness/gates/window/tool_output_formatted.ts` | move (T8) | a tool card's text formatted (3-21); `ink` (37-50) to `screenshot_colours`, set-up (87-104) to `tool_output_session` |
| `substrate-ui/harness/shakeout/tool_output_raw.ts` | `harness/gates/window/tool_output_raw.ts` | move (T8), then E7 | the `raw` presentation (3-20); `parseRgb` (34-37) to `screenshot_colours`; header line 14 contradicts line 72 (E7) |
| `substrate-ui/harness/shakeout/tool_output_text.ts` | `harness/gates/window/tool_output_text.ts` | move (T8), then E7 | the `text` presentation (3-20); `ink`, `groundOf` (37-62) to `screenshot_colours`; header line 13 contradicts line 98 (E7) |
| `substrate-ui/harness/shakeout/tool_output_toggle.ts` | `harness/gates/window/tool_output_toggle.ts` | move (T8) | ⌘E, `/fold`, `/unfold` (3-12); runs the `write_session_shapes.py` fixture (26-28) |
| `substrate-ui/harness/shakeout/tool_summary_lines.ts` | `harness/gates/window/tool_summary_lines.ts` | move (T8) | the closed summary's three lines (3-16); `ink` (36-47) to `screenshot_colours` |
| `substrate-ui/harness/shakeout/tools_index.ts` | `harness/flows/tool_flows.ts` | move (T6) | the list of tool flows (13-37), not an index of files; `gate_index.ts` (part 1, T21) reads it |

23 rows for 23 files.

## 4. Runnable checks

From `substrate-ui/`.

1. **Every row mapped.** `python3 -c "import sys; p=open('process/planning/2026-12-10-master-refactor/coverage/reading/part-test-harness-2e.txt').read().split(); t=open('process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2e.md').read(); m=[x for x in p if '| \`'+x+'\` |' not in t]; print(len(p),'files',len(m),'unmapped',m); sys.exit(bool(m))"` prints `23 files 0 unmapped`.
2. **Size.** `awk '{c=int((length($0)+99)/100); if(c<1)c=1; s+=c} END{print s}' harness/gates/hosts/sign_in_load.ts` prints under 500 after E3 (752 today for `signin_load.ts`).
3. **Pixel helpers have one home.** `grep -rlE "async function (ink|groundOf)|const parseRgb" harness | grep -v pixel/screenshot_colours.ts | wc -l` prints 0 after E2 (5 today).
4. **Page globals written once.** `grep -rlE "__substrateToolOutputMode|__substrateSettings|__noTranscriptWindowing" harness/gates | wc -l` prints 0 after E2 (6 today).
5. **Raw fetch.** Part 1's check 4 `fetch` line covers this part's five files; `stream_resume`'s SSE `fetch` (51) moves to `daemon_client`.
6. **Flows.** Part 1's check 3; `grep -l "export const flow\|TOOL_FLOWS" harness/flows/*.ts` lists `slash_router`, `stream_reconnect`, `tool_delegate_many`, `tool_flows`.
7. **Sets.** `npx tsx harness/run_gates.ts --set electron` passes the 16 of this part in `gates:electron` today; `--set load` adds `sign_in_load`; `--set live` adds `tool_output_claude`, `background_task_stop`; `--set node` adds `stream_resume_daemon`, `stream_resume_controller`.
8. **No scratch left.** After a pass of `terminal_type` and `background_task_stop`, `ls $TMPDIR | grep -cE "^(term-type-|tasks-)"` does not rise.

## 5. Cards, in order

Before stage 10 a card here edits each gate at today's path and under today's name, and a file it splits off sits beside its source (part 1, section 1.4, "Where a gate stands before stage 10"); a `harness/gates/<layer>/` path below is where the stage-10 move puts the file. Gates that pin today's behaviour and must assert the fixed one land red in `gate_index.ts`'s `known_failing` set with their expiry card (part 1, T21).

**E1. Rows into part 1's cards.** The moves of section 3 land in T6 (four flows) and T8 (window, controller, orchestration and daemon folders); T9 enters each in `gate_index.ts`; T14 checks the renames (`signin` to `sign_in`, `tasks_gate` to `background_task_stop`, `tools_index` to `tool_flows`). Gate: check 1, check 6, check 7.

**E2. Pixel and tool-output set-up (rewrite of call sites, after T5).** `screenshot_colours.ts` gains `inkOf`, `hexColour`, `cssColour`, `cornerAverage` by moving `tool_output_formatted.ts:35-50` and `tool_output_text.ts:51-62`; the other copies call them. `gates/window/tool_output_session.ts` is made from `tool_output_formatted.ts:87-104`; `window_reading` writes the three page globals. Specs: the five tool-output gates' headers. Gates: those five, each alone; checks 3 and 4.

**E3. `sign_in_load` under 500 (rewrite, after T4 and T11).** Its copies go to `trace_reading`, `pane_count_sweep`, `step_verdicts`, `statistics` per its row. Keeps exit codes 0, 1, 2 and `SIGNIN_SWEEP`, `SIGNIN_TURNS`, `PANES` (35-42). Spec: its header (3-46). Gates: `npm run gate:signin-load` in `node` and `window` turn modes; check 2.

**E4. `stream_resume` split by layer (rewrite).** Part A becomes `harness/shakeout/stream_resume_daemon.ts` and Part B `harness/shakeout/stream_resume_controller.ts`, beside the file they come from; T8 moves them to `gates/daemon/` and `gates/controller/` in stage 10. Each starts its own `ServerHandle`. Spec: its header (5-22). Gates: both pass; Part A against a server that drops `id:` still fails.

### Defects, each its own card

**E5. Gates that leave scratch behind.** `terminal_type.ts:70` makes `term-type-*` with `mkdtempSync` and never removes it; `tasks_gate.ts:31-39` makes `tasks-state-*` and `tasks-userdata-*` outside `launchArgs` and calls no cleanup (78). Fix: the workspace from `scratch_folders`; the launch from part 2's launch with `SUBSTRATE_HOME` set, `TASKS_APP` mapped to `SHAKEOUT_APP`. Gate: check 8.

**E6. Retired words in the gates.** "lens" names a View in `stream_follows_bottom.ts:3, 21` and `structure_lists_producers.ts:12` (master section 4). Comments become "View". Gate: `grep -rn "lens" harness/gates/window` names no line from this part.

**E7. Headers contradict their code.** `tool_output_text.ts:13` says "Settings opens with the `cards` chip lit" while line 98 says raw is the default and picks `text`; `tool_output_raw.ts:14` says the same while line 72-74 asserts `raw` lit. Principle 7: the comment states what the code does. Gate: the comment check.

**E8. The follow route changes four pinned behaviours (with T15).** `stream_reconnect.ts:63-84` and `stream_resume.ts:149-150` require `STREAM_RECONNECTING` then a second `STREAM_ATTACHED`; `stream_resume.ts:167` reads `/api/session/<id>/events?since_seq=`, the session route daemon DM19 replaces. When the daemon's one follow route by record root lands, both rewrite their URL and their tag expectations to the controller's one attach. Needs daemon DM19 and controller card 15. Spec: the daemon's follow route. Gates: `stream_resume_daemon`, `stream_resume_controller`, the `stream_reconnect` flow.

**E9. Defects the read found in the product, for their layers.** Each is held by a gate here.
- Window: `structure_lists_producers.ts:68` reads `/api/records/s_<id>/topology_graph`, building the record root from a session id by string (`s_` prefix); ruling 7 and the `RunRecord` noun give the gate a record id from the controller instead.
- Orchestration: `tool_output_text.ts:139-145` records that a 43,893-byte result trips the 48,000-byte inline guard ("too large to inline"), a caps item deferred on BLACKBOARD 2026-11-21; the gate proves only the window's bound.

## 6. Needs from other layers, and contradictions

**Needs.**
- **Part 2 of this layer:** the library by move (part 2b's H2b-2 and H2b-3), `gate_runner.ts`, `gate_index.ts`, `run_flows.ts`, `tool_flow.ts` (`tools_index.ts:9`), `client.ts`, `server.ts` (`ServerHandle`, `stream_resume.ts:26`), `window_load.ts` (`signin_load.ts:55-58`), `transcript_reveal.ts`, `multipane.ts` (`bigWorkspace`), `procs.ts` (`tasks_gate.ts:18`).
- **Daemon:** one follow route by record root with `id:` per frame and `end` (E4, E8); the pty routes `/api/cli/<cli>/pty/*` (`signin_load.ts:177-183`) keep their shape or the gate's `ROUTES` change in the same card.
- **Controller:** the one attach (E8); the rename of `__vm` covers `structure_lists_producers.ts:44, 50`, `tool_output_toggle.ts:36`, `tasks_gate.ts:50-53`, which read it through typed casts, not page strings, so part 1's mechanical replace must cover `(window as ...).__vm` too.
- **Hosts and workspace:** ruling 7 rekeys `/api/session/<id>` reads in `slash_choice_keys.ts:54`, `slash_menu.ts:58`, `think_level.ts:70`, `slash_router.ts:50, 73` only where they touch files; these read the manifest, so they stay session-keyed.
- **Agent library / fixtures:** `tool_output_claude.ts:8` pins Claude Code 2.1.325's tool list; `tool_output_toggle.ts:26` runs `harness/shakeout/fixtures/write_session_shapes.py` through `uv run --project ../substrate`, a cross-repository path that the substrate tests plan must keep.

**Contradictions with the master plan.**
1. **Master section 7 names gate folders by layer, and part 1 has no `gates/daemon/`.** `stream_resume.ts:10-14` tests a daemon route's contract over plain HTTP; by placement by what a thing is (principle 2) it is a daemon gate. Part 1's section 1.4 table gains `gates/daemon/`.
2. **Master ruling 4 puts the sign-in terminal in the daemon; `signin_load.ts:43-45` measures it through the window link and the pool.** The gate stays in `gates/hosts/`: its claim is the pool (3-12), not the terminal. No change to the ruling.
3. **Master section 8 stage 10 moves gates "once", after their product.** `stream_resume.ts` and `stream_reconnect.ts` must be rewritten when the follow route lands (daemon DM19, stage 6; E8 after controller card 15, stage 8), so they move in stage 2 (T8) and change again at stage 8; a second touch, named here.
4. **Master section 7 "Gates import only their own folder, their library and a named list of product modules."** `slash_router.ts:9`, `stream_reconnect.ts:17`, `stream_resume.ts:24`, `tool_delegate_many.ts:11` import `web/vm/session_controller`; part 1 allows it for flows (section 1.3), and `stream_resume_controller` needs the same entry in the named list.
