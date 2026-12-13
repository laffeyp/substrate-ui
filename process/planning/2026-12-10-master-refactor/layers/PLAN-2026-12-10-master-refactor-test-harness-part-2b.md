# PLAN: the master refactor, test harness and tooling, part 2b

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md`, bound by its goal, principles, nouns and section 6 rulings. Scope: the 23 files of `../coverage/reading/part-test-harness-2b.txt`: seven gates (`language_load.ts` to `lens_signals.ts`) and sixteen files of `harness/shakeout/lib/`. Library and folder names follow `PLAN-2026-12-10-master-refactor-test-harness-part-1.md`, whose section 1.1 names `run_folder`, `statistics`, `language_record_sizing` and the other modules made from its copies; this part defines `launch`, `binding`, `window_reading`, `trace_reading`, `daemon_client`, `scratch_folders`, `long_session_fixture`, `pane_driving` and `step_verdicts` (section 1). Cards here are `H2b-1` onward so they do not collide with part 1's `T` cards or the master plan's `H1`–`H8`.*

## 1. Read in full: 23 of 23 files

Every listed file was read with `Read`, start to end, with no range skipped; the largest, `language_load.ts`, is 480 lines and fit in one read. Also read in full: the master plan (164 lines) and part 1 (305 lines). The old draft was not read. Facts outside the 23 files were taken by command only: the line counts at 100 columns below (each line counted as `max(1, ceil(columns / 100))`), and `grep` for the callers of `prompt_after_change` (`controls_mid_session.ts`) and of `focusPane` (`lib/multipane.ts` and `lib/window_load.ts`). `lib/window_load.ts` is in another fork's list; this part names what it needs from it and maps none of it.

What the read found, in short. The library under `shakeout/lib/` is not one thing. It holds five kinds: the launch and the window readers every gate uses (`electron.ts`, 297 lines at 100 columns, four decisions in one file); the daemon's two clients from Node (`daemon_api.ts` for gates, `client.ts` for flows); the flow runner's own parts (`flow.ts`, `report.ts`, `server.ts`, `driver.ts`, `tool_flow.ts`); fixtures (`long_session.ts`, `multipane.ts`'s workspace, `scratch.ts`); and one Python script a single gate runs (`prompt_after_change.py`). Of the seven gates, one is over 500 lines at 100 columns: `language_load.ts`, 659.

## 2. The target modules these files feed

Paths are relative to `substrate-ui/`. Lines are at 100 columns, estimated from the current text; `scripts/check_file_size.py` (part 1, T22) decides.

### 2.1 `harness/library/`

| Path | Noun | Decision hidden | State it alone writes | Imports | Lines |
|---|---|---|---|---|---|
| `harness/library/scratch_folders.ts` | Scratch folder | that every temporary folder is made under the OS temp folder, removed at exit, and kept on `SHAKEOUT_KEEP_SCRATCH=1` or on request | the list of folders made, and the folders | node | 36 |
| `harness/library/launch.ts` | Launch | the Electron launch options: its own profile and state root, the offline roster, the shipped policy enforced, the packaged bundle on `SHAKEOUT_APP`; cleanup that keeps a failed launch and fails one whose main broke a rule | the launch's profile and state folders | `scratch_folders`, `trace_reading`, node | 75 |
| `harness/library/trace_reading.ts` | Trace (on disk) | how a launch's JSONL traces are read: line by line from a buffer, `INVARIANT_BROKEN` rules from `main.jsonl` (`invariantBreaks`, today `brokenRules` and `late_answer.ts`'s `breaksOf`), a window's records from the latest boot | none | node | 70 |
| `harness/library/window_reading.ts` | View (the window's, read from outside) | how a gate waits on the page without `eval`: `waitForExpression`, `waitForApp`, `waitForReattached`, `settled`, the controller signals in `__vmSignals` | none | playwright types | 75 |
| `harness/library/binding.ts` | Binding | the steps a person takes to bind an unbound pane: path, model, guidance, length, tone; and what it prints when the model click misses | the page's `__bindMark` and `__bindLog` | `window_reading`, playwright types | 80 |
| `harness/library/pane_driving.ts` | Pane | the steps a person takes in a pane: focus it, the first turn, open and leave the editor, open a file through the tree, choose the editor's key layout in settings | none | `window_reading`, playwright types, node | 75 |
| `harness/library/daemon_client.ts` | Daemon (from the gate's process) | one request over `node:http` with the `Origin` header, no own timeout unless asked; JSON reads; wait for a named event; poll until | none | node, playwright types | 150 |
| `harness/library/process_lookup.ts` | Process | which processes a gate run started: backends by `SUBSTRATE_HOME` in their environment, their children by parent chain; never by name machine-wide | none | node | 42 |
| `harness/library/long_session_fixture.ts` | Fixture (long session) | the Claude Code session file and the deterministic tool script that make a record of 20,000+ envelopes | the fixture workspace it writes | node | 103 |
| `harness/library/code_fixture_workspace.ts` | Fixture (code workspace) | the corpus of `harness/fixtures/code` spread over folders three to five deep, and two long files made of it | the workspace folder | `scratch_folders`, node | 40 |
| `harness/library/long_pane_views.ts` | View (the ones that read a whole record) | which five Views read a focused pane's whole record and how each is opened and closed | none | `window_reading`, `window_load`'s `setEditor` and `until` (part 2a's target), playwright types | 62 |
| `harness/library/transcript_reveal.ts` | Reveal | bringing an element into a transcript's view by wheel input, as a person scrolls, so the follow rule does not undo it | the page's `data-reveal-target` mark, removed after | playwright types | 171 |
| `harness/library/language_record_sizing.ts` | Fixture (sized record) | seeded prose, the calibration and the large session that make `/language` take a target time (part 1 names it; this part supplies the original) | the calibration and large sessions | `daemon_client`, node | 110 |
| `harness/library/run_folder.ts` | Run folder | (part 1's module) gains `shakeoutOutDir`: where one flow run writes its report and server log | the run folder | node | +8 |

### 2.2 `harness/pixel/`

| Path | Noun | Decision hidden | State | Imports | Lines |
|---|---|---|---|---|---|
| `harness/pixel/editor_anchor_reading.ts` | Pixel anchor | reading the editor's three anchor rows and the files tree's row bands (ink, accent dot) from a screenshot whose layout held still across the shot | the screenshot file it takes | `pixel/png`, `web/app/derive/anchor`, playwright types, node | 100 |

### 2.3 `harness/flows/` (part 1's folder)

| Path | Noun | Decision hidden | State | Imports | Lines |
|---|---|---|---|---|---|
| `harness/flows/flow.ts` | Flow | what a flow declares (tags) and returns (emitted records, defects) | none | `flow_report`, `test_server` | 26 |
| `harness/flows/flow_report.ts` | Coverage report | the 5-of-5 rule: a tag is green, warning, blocker or dead by the runs it fired in; the exit code over defects | `report.json` in the run folder | `run_folder`, node | 150 |
| `harness/flows/test_server.ts` | Test server | the daemon a flow drives as a child process group: its port, its store, start, stop, freeze, thaw, kill | the server process and its log | `scratch_folders`, `run_folder`, node | 203 |
| `harness/flows/driver_choice.ts` | Driver choice | which driver a flow opens its session on: deterministic unless `SHAKEOUT_DRIVER` names one; Axis B the server's real default | none | `daemon_client` | 31 |
| `harness/flows/tool_coverage_flow.ts` | Flow (one tool) | the Axis B flow: one real-model turn that must call one named tool, with its paired result | none | `web/vm/session_controller`, `node_substrate_client`, `test_server`, `driver_choice`, `flow` | 123 |

`client.ts`, `driver.ts`, `server.ts`, `report.ts` and `tool_flow.ts` are used only by flows and `run.ts` (each file's header, and `tool_flow.ts:11-15`), so they sit with the flows, not in the library every gate may import.

### 2.4 Gate folders (part 1's `harness/gates/<layer>/`)

| Path | Noun | Lines |
|---|---|---|
| `harness/gates/hosts/language_load.ts` | Gate: `/language` under the window's connection load | ~430 after `language_record_sizing` and `language_request_reading` leave |
| `harness/gates/hosts/language_request_reading.ts` | Helper: the large pane's `/language` requests as the tracker and the daemon relay saw them (`peakHeld`, `waitedBehind`, `daemonLanguage`, the two printers) | ~90 |
| `harness/gates/controller/late_answer.ts` | Gate: a late answer lands in the pane that asked | ~200 |
| `harness/gates/orchestration/length_tone_rows.ts` | Gate: length and tone reach the manifest, `SessionStarted` and two `control` fragments | 106 |
| `harness/gates/orchestration/prompt_after_change.py` | Helper of `controls_mid_session` (part 1): per `SessionChanged`, whether the next prompt carries the change's text | 70 |
| `harness/gates/window/language_rule_ellipsis.ts` | Gate: the language View's setting-change rule stays inside it | 79 |
| `harness/gates/window/left_arrow_folds_parent.ts` | Gate: ← folds an open model group, then returns to the workspace column | 71 |
| `harness/gates/window/left_arrow_folds_workspace.ts` | Gate: ← on a session folds its workspace row | 83 |
| `harness/gates/window/lens_signals.ts` | Gate: `LENS_CHANGED` written in order (renamed with the vocabulary, section 6) | 69 |
| `harness/gates/editor/multiple_pane_steps.ts` | Helper: one multi-pane step read three ways (DOM, anchor pixels, `EDITOR_DRAWN`) and the step table | ~60 |

## 3. The mapping

One row per listed file, 23 rows, paths exactly as listed. "Move" is checked as a move (body unchanged but for imports, part 1's T8 skeleton and the call sites T4 rewrites). "Split" is a move of named line ranges into several files, checked per range.

| Path | Goes to | Action | Reason |
|---|---|---|---|
| `substrate-ui/harness/shakeout/language_load.ts` | `harness/gates/hosts/language_load.ts` (1-98, 184-227, 272-480 less what leaves); `library/language_record_sizing.ts` (99-182: `WORDS`, `prose`, `dirBytes`, `call`, `takeTurns`, `recordBytes`, `calibrate`, `generate`, `grow`); `harness/gates/hosts/language_request_reading.ts` (229-270, 400-401); `library/step_verdicts.ts` (395-398, `printVerdicts`) | rewrite (H2b-6) | 659 lines at 100 columns; the gate is the window's connection pool under one held `/language` (lines 27-36, 46-52), a hosts claim; its record sizing is the original that `close_and_cancel.ts:19-20` copied (part 1, T13); its `call` (131-138) is a raw `fetch` that goes to `daemon_client` |
| `substrate-ui/harness/shakeout/language_rule_ellipsis.ts` | `harness/gates/window/language_rule_ellipsis.ts` | move (part 1 T8) | the language View's rule is cut inside its body (lines 3-9); its `type` and `turn` (17-29) are `pane_driving` steps |
| `substrate-ui/harness/shakeout/late_answer.ts` | `harness/gates/controller/late_answer.ts`; `breaksOf` (150-161) to `library/trace_reading.ts` `invariantBreaks` | move (part 1 T8), the copy replaced (part 1 T4) | the claim is the controller's: an answer binds the pane that sent it, not the focused one (lines 3-5, 14-15); `breaksOf` is a fifth copy of the helper part 1 counts in four |
| `substrate-ui/harness/shakeout/left_folds_parent.ts` | `harness/gates/window/left_arrow_folds_parent.ts` | move (part 1 T8) | the picker's ← keys (lines 3-7); "folds" names no key, the arrow does |
| `substrate-ui/harness/shakeout/left_folds_workspace.ts` | `harness/gates/window/left_arrow_folds_workspace.ts` | move (part 1 T8), then defect H2b-9 | the picker's ← on a session (lines 3-7); its folder is made under `harness/shakeout/.scratch` (line 34), inside the repository |
| `substrate-ui/harness/shakeout/length_tone_rows.ts` | `harness/gates/orchestration/length_tone_rows.ts` | move (part 1 T8) | the claim is what the session records: manifest, `SessionStarted`, two `control` fragments (lines 3-9, 58-61); `pickThrough` (19-32) duplicates `binding.ts`'s steps with chosen length and tone, so `bindPaneAsUser` takes `length` and `tone` options (H2b-3) |
| `substrate-ui/harness/shakeout/lens_signals.ts` | `harness/gates/window/lens_signals.ts` | move (part 1 T8); rename with the vocabulary | the meta view's `LENS_CHANGED` order (lines 3-8); "lens" is a retired word for a View (master section 4), but the tag is vocabulary, so the gate's name follows the tag's rename (section 6, contradiction 2) |
| `substrate-ui/harness/shakeout/lib/client.ts` | nothing | delete (H2b-12) | a third copy of the page's `SubstrateClient`, written over Node's `fetch` for the flows (lines 3-5). The flows run the page's real client over a `MessageChannel` to the window host's own handler in Node, as the deleted parity harnesses did |
| `substrate-ui/harness/shakeout/lib/daemon_api.ts` | `harness/library/daemon_client.ts` | move (H2b-2) | the gate's one door to the daemon (lines 3-13); part 1 names it `daemon_client` and sends its 14 raw `fetch` callers here |
| `substrate-ui/harness/shakeout/lib/driver.ts` | `harness/flows/driver_choice.ts` | move (H2b-4); its `fetch` (line 8) to `daemon_client` | which driver a flow opens on (lines 22-30); flows only |
| `substrate-ui/harness/shakeout/lib/editor_pixels.ts` | `harness/pixel/editor_anchor_reading.ts` | move (H2b-5) | reads the anchor and tree bands from a screenshot (lines 3-5); pixel reading sits with `pixel/`; abbreviated names (`px`, `geo`, `img`, `yy`, `xx`, `v`, `t`) renamed in H2b-10 |
| `substrate-ui/harness/shakeout/lib/electron.ts` | `library/launch.ts` (6-68); `library/trace_reading.ts` (70-111); `library/window_reading.ts` (114-132, 204-231); `library/binding.ts` (134-202); `library/pane_driving.ts` (233-240) | split (H2b-3) | four decisions in one file: launch (14-68), trace (70-111), waiting on the page (114-132, 204-231), a person's binding steps (134-202); `chooseBinding` is a key layout, not a `Binding`, so it is named `chooseKeyLayout` in `pane_driving` |
| `substrate-ui/harness/shakeout/lib/flow.ts` | `harness/flows/flow.ts` | move (H2b-4) | the interface every flow implements (lines 3-4) |
| `substrate-ui/harness/shakeout/lib/long_pane_views.ts` | `harness/library/long_pane_views.ts` | move (H2b-2) | shared by a window gate and a measurement (lines 3-4), so it is library, not a gate folder's |
| `substrate-ui/harness/shakeout/lib/long_session.ts` | `harness/library/long_session_fixture.ts` | move (H2b-2) | a fixture builder (lines 3-5); part 1's `long_record_build` imports it by this name |
| `substrate-ui/harness/shakeout/lib/multipane.ts` | `library/code_fixture_workspace.ts` (17-39); `library/pane_driving.ts` (43-84); `harness/gates/editor/multiple_pane_steps.ts` (86-124) | split (H2b-3) | a fixture, a person's steps, and the editor gates' three-way step read are three things; its `focusPane` (61-65) is one of two (the other in `window_load.ts`), kept once in `pane_driving` |
| `substrate-ui/harness/shakeout/lib/procs.ts` | `harness/library/process_lookup.ts` | move (H2b-2) | "procs" is not a word (lines 3-5) |
| `substrate-ui/harness/shakeout/lib/prompt_after_change.py` | `harness/gates/orchestration/prompt_after_change.py` | move to `harness/shakeout/prompt_after_change.py` (H2b-4, stage 2), rewrite of its import there (H2b-8), then move with `controls_mid_session` (T8, stage 10) | run by one gate, `controls_mid_session` (part 1: `gates/orchestration/`); it imports `substrate_boundary` (line 24), which O-16 deletes, through a `parents[3]` path hack (line 22) |
| `substrate-ui/harness/shakeout/lib/report.ts` | `harness/flows/flow_report.ts` (1-105, 115-156); `library/run_folder.ts` (107-113, `shakeoutOutDir`) | split (H2b-4) | the flows' coverage grader (lines 3-8); the out folder is a run folder, and `server.ts:12` imports it from here only for that |
| `substrate-ui/harness/shakeout/lib/scratch.ts` | `harness/library/scratch_folders.ts` | move (H2b-2) | one fixture for every temporary folder (lines 3-6); part 1's modules import it by this name |
| `substrate-ui/harness/shakeout/lib/server.ts` | `harness/flows/test_server.ts` | move (H2b-4) | the flows' daemon child (lines 3-6); no gate imports it, the gates launch Electron |
| `substrate-ui/harness/shakeout/lib/tool_flow.ts` | `harness/flows/tool_coverage_flow.ts` | move (H2b-4) | a flow factory (lines 3-9), so it sits with the flows |
| `substrate-ui/harness/shakeout/lib/transcript_reveal.ts` | `harness/library/transcript_reveal.ts` | move (H2b-2) | revealing by wheel input (lines 3-15), used across gate folders |

`harness/shakeout/lib/` is empty after H2b-4, and the folder goes.

## 4. Runnable checks

Each runs from `substrate-ui/`.

1. **Every row mapped.** `python3 -c "import sys; p=open('process/planning/2026-12-10-master-refactor/coverage/reading/part-test-harness-2b.txt').read().split(); t=open('process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2b.md').read(); m=[x for x in p if '| \`'+x+'\` |' not in t]; print(len(p),'files',len(m),'unmapped',m); sys.exit(bool(m))"` prints `23 files 0 unmapped`.
2. **Size.** `for f in $(git ls-files harness | grep -v '^harness/fixtures/'); do awk -v F="$f" '{n+=(length($0)<=100)?1:int((length($0)+99)/100)} END{if(n>=500)print n,F}' "$f"; done` names `harness/shakeout/language_load.ts` (659) today, nothing of this part after H2b-6.
3. **The old library is gone.** `test ! -d harness/shakeout/lib` after H2b-4; `grep -rlE "shakeout/lib/|from \"\./lib/" harness scripts package.json` prints nothing.
4. **One copy each.** After H2b-3 and part 1's T4, each prints `0`:
   - `grep -rlE "function (breaksOf|brokenRules|invariantBreaks)" harness | grep -v library/trace_reading.ts | wc -l` (2 in this part today: `electron.ts:87`, `late_answer.ts:151`)
   - `grep -rlE "(async function|const) focusPane\b" harness | grep -v library/pane_driving.ts | wc -l` (2 today: `multipane.ts:61`, `window_load.ts`)
   - `grep -rlE "function prose\(" harness | grep -v library/language_record_sizing.ts | wc -l` (2 today: `language_load.ts:106`, `close_and_cancel.ts`)
   - `grep -rlE "\bfetch\(" harness/flows harness/library | grep -v library/daemon_client.ts | wc -l` (in this part: `driver.ts:8`, `language_load.ts:133`; `client.ts:34` is the product client's own transport and is excluded by name; `test_server.ts`'s health poll moves to `daemon_client`)
5. **Flows apart from gates.** `grep -rlE "flows/(test_server|node_substrate_client|driver_choice|flow_report)" harness/gates harness/measurements` prints nothing: the flow runner's parts are imported by flows and `run_flows.ts` only.
6. **Names.** `scripts/check_names.py` (part 1, T22) over `harness/library harness/flows harness/pixel/editor_anchor_reading.ts` names nothing (today `procs`, `px`, `geo`, `img`, `yy`, `xx`, `buf`, `ac`, `idx`, `env`, `s`, `e`, `r`, `m`, `p` among them).
7. **The prompt script runs without the boundary module.** `grep -n substrate_boundary harness/gates/orchestration/prompt_after_change.py` prints nothing after H2b-8, and `npx tsx harness/gates/orchestration/controls_mid_session.ts` passes.
8. **The gates.** Each gate of this part, run alone: `language_load` with `LANGUAGE_LOAD_SWITCH=on` and `=off` (exit 0 each, `language_load.ts:54`), `late_answer` (`npm run gate:late-answer`), and the five `gates:electron` members; `SHAKEOUT_RUNS=1 npm run shakeout` with the same flows and tags after H2b-4.

## 5. The cards, in order

Before stage 10 a card here edits each gate at today's path and under today's name, and a file it splits off sits beside its source (part 1, section 1.4, "Where a gate stands before stage 10"); a `harness/gates/<layer>/` path below is where the stage-10 move puts the file. Gates that pin today's behaviour and must assert the fixed one land red in `gate_index.ts`'s `known_failing` set with their expiry card (part 1, T21).

Owners of data first, then the functions over them; each runs alone. Each move card updates every importer, `package.json` script and home-registry row in the same commit.

**H2b-1. The checks.** Checks 1-6 written as report mode in part 1's `scripts/check_harness_shape.py`, printing today's counts. Gate: the counts in section 4.

**H2b-2. Library moves that own data or nothing (move).** `git mv` `scratch.ts` → `library/scratch_folders.ts` (owns the folder list), `procs.ts` → `process_lookup.ts`, `daemon_api.ts` → `daemon_client.ts` (`sessionApi` in `window_load.ts` becomes a call of it, as its header already says, lines 9-10), `long_session.ts` → `long_session_fixture.ts`, `long_pane_views.ts`, `transcript_reveal.ts`. Gates: `npx tsc -p harness`; one gate per moved module, each alone (`late_answer` for `process_lookup`; `left_arrow_folds_workspace` for `daemon_client`; `drawing_thread_free` for `long_pane_views` and `long_session_fixture`). Needs the master plan's H4 (`harness/library/` exists).

**H2b-3. Split `electron.ts` and `multipane.ts` (split, moves by range).** Per their rows. `bindPaneAsUser` gains `{ length, tone }` options in a separate commit, which is a rewrite: `length_tone_rows.ts:19-32` then calls it (spec: `length_tone_rows.ts:3-9` and `electron.ts:195-201`). Gates: `lens_signals`, `language_rule_ellipsis`, `length_tone_rows`, and part 1's editor multi-pane gates (`editor_two_panes`, `editor_focus_switches`, `editor_unsaved_per_pane`), each alone.

**H2b-4. The flow runner's parts to `harness/flows/` (move and split).** Per the rows of `client.ts`, `driver.ts`, `flow.ts`, `report.ts`, `server.ts`, `tool_flow.ts`, `prompt_after_change.py`, which goes to `harness/shakeout/prompt_after_change.py` beside the one gate that runs it, since `gates/orchestration/` is made in stage 10 (T8 moves it there with `controls_mid_session`); delete the empty `harness/shakeout/lib/`. Lands with part 1's T6 (flows to `harness/flows/`). Gate: `SHAKEOUT_RUNS=1 npm run shakeout`, same flows, same tags; `controls_mid_session` alone.

**H2b-5. Pixel anchor reading (move).** `editor_pixels.ts` → `pixel/editor_anchor_reading.ts`, with part 1's T5. Gates: `editor_two_panes`, `editor_tree`, `editor_folds`, each alone.

**H2b-6. `language_load` under 500 (rewrite).** Split per its row, after part 1's T13 has made `language_record_sizing.ts`: this card makes the module from `language_load.ts:99-182` (the original), and T13 points `close_and_cancel` at it; whichever lands first makes it, the second replaces its copy. `call` becomes `daemon_client.call` with the elapsed time measured around it. Spec: the header (lines 3-58), its exit codes 0/1/2 (46-52) and the two switches. Gates: `LANGUAGE_LOAD_SWITCH=on` and `=off`, each exit 0; with `LOAD_PLANT_HANG=1` (`language_load.ts:462`) the run still names the held request.

**H2b-7. Gates onto the runner (rewrite of the skeleton).** The seven gates take part 2's `runGate(name, body)` in part 1's T8, in its folder order: `orchestration` (`length_tone_rows`), `controller` (`late_answer`), `hosts` (`language_load`), `window` (four). `late_answer`'s `finally` (172-176) keeps its `SIGCONT` before close inside the body's own cleanup. Gate: each alone, and the `gates:electron` pass count unchanged.

### Defects, each its own card

~~**H2b-8. The prompt script imports a module the master plan deletes.** `prompt_after_change.py:22-24` puts the repository root on `sys.path` by `parents[3]` and imports `substrate_boundary`, deleted last by O-16 (master section 7: "`substrate_boundary.py` does not exist"); the move in H2b-4 also changes the depth `parents[3]` assumes. Fix: import `read_record` from substrate's public API (building blocks' `docs/api.md`, stage 3) and run the script with `uv run --project ../substrate`, so no path hack is needed. Gate: check 7. Lands before O-16. Amended 2026-12-13: it needs H2b-4 (done: the script is at `harness/shakeout/prompt_after_change.py`, and its `sys.path` insert uses `parents[2]`) and building blocks B16, the public names `read_record` and the rest.~~ **Merged into 2a T2A-3 (sprint 234).**

**H2b-9. A gate writes its scratch folder inside the repository.** `left_folds_workspace.ts:34` makes `harness/shakeout/.scratch/ws-left-<pid>` because the picker leaves out `$TMPDIR` paths (line 5); it is removed in `finally` (69), but a killed run leaves it in the worktree, and after the move `__dirname` points into `harness/gates/window/`. Fix: `scratch_folders` gains `repositoryScratchDir(prefix)` under one ignored folder (`harness/.scratch/`, in `.gitignore`), removed at exit like the rest. Gate: the gate passes; a run killed with SIGKILL leaves nothing that `git status --porcelain` shows.

**H2b-10. `windowRecords` reads a trace whole.** `electron.ts:110` reads `window-N.jsonl` with `readFileSync(...).split("\n")`, the pattern `forEachJsonlLine` (70-84) exists to avoid: a streaming window's trace passes V8's ~512 MB string limit and throws `ERR_STRING_TOO_LONG` (lines 70-73). Fix: `windowRecords` reads through `forEachJsonlLine`; also, `windowRecords` takes `readdirSync(traces).sort().pop()!` with no check that a boot exists. Gate: a Node test in `harness/library/` writing a 600 MB trace of short lines reads it without throwing; `lens_signals` and the multi-pane editor gates pass. Abbreviated names of `editor_pixels.ts` and `electron.ts` are renamed in this card's sibling, part 1's T14, not here.

**H2b-11. The test server's port is a mutable export.** `server.ts:22-23` exports `let BASE_URL`, rebound inside `start()` (70-71); `tool_flow.ts:37, 42` read it at call time, and a flow that copied it before `start()` would hold port 0. Fix: `TestServer` exposes `baseUrl` as a getter on the instance and the module exports no `let`. This is a rewrite (spec: `server.ts:18-23`). Gate: `SHAKEOUT_RUNS=1 npm run shakeout` unchanged.

## 6. Needs from other layers, and contradictions

**Needs.**
- **Part 2's other forks (2a and the rest):** `harness/library/` by move (this part's H2b-2 and H2b-3); `window_load.ts`'s target, which this part's `long_pane_views`, `language_load` and `late_answer` import (`Network`, `Steps`, `until`, `setEditor`, `paneState`, `startAttach`, `plantHang`, `heldRequests`, `watchDaemon`, `reportTracker`, `quit`); `step_verdicts.ts` to take `printVerdicts` (`language_load.ts:395-398`); `run_flows.ts`, `gate_runner.ts`, `gate_index.ts`, `check_names.py`, `check_code_unchanged.py`.
- **Part 1:** T4's `trace_reading.invariantBreaks` takes `late_answer.ts:151-161` and `electron.ts:87-102` as its fifth and sixth copies; T13 and H2b-6 make `language_record_sizing` once (H2b-6).
- **Building blocks:** a public `read_record(root, resolve_blobs=True)` for `prompt_after_change.py` (H2b-8).
- **Orchestration:** O-16 waits for 2a T2A-3, which holds H2b-8.
- **Controller:** the rename of `__vm` and `__vmSignals` reaches `window_reading.ts` and `binding.ts` (`electron.ts:131, 151-153, 210, 221`) and the page strings of the seven gates, by replace in that card, as part 1 check 6 says.
- **Window and vocabulary:** `LENS_CHANGED`, `data-lens-chip`, `data-lang-*` are that layer's names; the gates follow their rename.

**Contradictions with the master plan, with line evidence.**
1. **Master stage 7 against `language_load.ts`'s home.** The master plan's stage 7 is "Hosts and workspace" (master line 138), and `language_load.ts:57-58` says "at stage 7 it joins [gates:electron], with the window sending no `/language` after frames"; that is the controller's change (`session_controller.ts refreshLanguage`, `language_load.ts:4`), stage 8 in the master plan (line 139), and its own stage numbers belong to the connection-architecture refactor, a different plan. The gate's claim, a held request and the requests behind it in the window host's pool (lines 38-52), is the hosts layer's, so it sits in `gates/hosts/`; the card that removes `/language` after frames is the controller's, and it must add the gate to `gates:electron`.
2. **Master section 4 ("View replaces fold, index, derive, lens and snapshot") against vocabulary names the gates assert.** `lens_signals.ts:43` asserts `LENS_CHANGED`, `language_load.ts:296` clicks `data-lens-chip`, and `long_pane_views.ts:7-8` names "the meta view's stream lens". A gate cannot rename what the product writes; the names change with the vocabulary bump that renames them, and the master plan schedules no such bump. The vocabulary's rename needs a card, and it carries these gates.
3. **Master section 7 ("Gates import only their own folder, their library and a named list of product modules") against the flows' runner.** `tool_flow.ts:11` imports `web/vm/session_controller` and `client.ts:8-10` the controller's client types. Part 1 (section 1.3) allows flows to import them; the master plan's contract names gates only. The named list must say flows and `harness/flows/` may import `web/vm/session_controller.ts` and `web/vm/client.ts`.
4. **Master section 7 ("`substrate_boundary.py` does not exist") against `prompt_after_change.py:24`.** A harness script imports it, and the master plan's coverage of that deletion lists only product code; O-16 as written breaks `controls_mid_session`. H2b-8 lands first.
5. **Ruling 15 excludes `harness/fixtures/` only.** `long_session_fixture.ts` and `code_fixture_workspace.ts` write fixtures but are code, so they stay under the size and name checks; no exclusion is needed. Recorded so the check is not widened to them.


**H2b-12. Delete: the flows' own copy of the client.** `shakeout/lib/client.ts` is the page's `SubstrateClient` written again over Node's `fetch` (lines 3-5, 79-117). The flows run the page's one client, `web/transport/pane_port_client.ts`, over a `MessageChannel` whose other end is the window host's handler (`attachPane`, `electron/window_host`) on a real daemon socket, in Node, with no Electron. That is how the parity harnesses ran it (`fetch_json_parity.ts:5-8`). Stage 8, after controller card 10. Amended 2026-12-13: the flows' client is `harness/flows/node_substrate_client.ts` since `d8930d7d` moved the flow runner out of `shakeout/lib/` (the path `shakeout/lib/client.ts` no longer exists). Gates: every flow under `harness/flows/`, each alone, with its pass line unchanged.
