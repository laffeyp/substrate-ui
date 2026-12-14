# PLAN — substrate-ui modular refactor, round 5

*2026-12-10, round 5. Supersedes `superseded/PLAN-2026-12-07-modular-refactor-r4.md`, and `../2026-12-10-review-corrections/superseded/PLAN-2026-12-10-review-corrections.md`, whose findings this round carries. Written from `REVIEW-2026-12-10-modular-refactor-so-far.md` and `../2026-12-10-review-corrections/REVIEW-2026-12-10-modular-refactor-midway.md`, which the Architect ruled canon, and from the Architect's directions of 2026-12-10: no abbreviated names, and very long lines are a failure of the size bound. The review's claims were checked against the code at `dcbb96fb` before this round was written; each one held. Round 4's reading of the code (its sections 2 and 3: what each file holds, its callers, the couplings no compiler sees) stays true, and this round refers to it rather than repeating it. Round 4's method does not.*

## 1. What went wrong

Round 4 cut each file by the jobs its code already did. It checked that every commit only moved code, and it measured success in lines. Each of those three choices failed:

- **Cutting by job.** Parnas (1972) showed that cutting a program by the steps it performs spreads its data across modules. Where `session_controller.ts` and `Centre.tsx` held one tangle of mutable state, their new files share that state across file boundaries.
- **Moves only.** A move cannot give a field a new owner. Round 4 moved functions and left their data where it was: `App` still declares the caches of five lower modules, and `Attach` still writes `Turns`' echoes.
- **Lines.** The bound counted lines and not their width. `Centre.tsx` passed at 184 lines with a 506-character line in it. A count that a wide line can satisfy measures nothing (Goodhart's law).

The daemon came out best for a plain reason: HTTP routes share no state, so a cut by job and a cut by hidden decision there give the same cut. Everything the review found right stays: the moves of chains A, D and F, the end of the editor's four import cycles, the layer contracts and the tests. No reviewer found a behaviour change caused by a move.

## 2. The rules

1. **A module hides one decision and writes its own state.** Every table in this plan has two columns beside the module:
   - the decision it hides (what a caller need not know);
   - the state it alone writes.

   A module with no decision to hide merges into its caller, unless more than one module calls it. A module that writes state another module declares is a finding, and its card does not close.
2. **Fields move before functions.** A card moves a piece of data to its owner, then the functions that read and write it. A function moved while its data stays behind is not a finished card.
3. **Moves stay moves; small rewrites are allowed where a move cannot give data one owner.**
   - A move is checked as before: the comment-only check, and the moved-lines diff.
   - A rewrite is its own card. It names the specs and gates that drive the rewritten code, and it writes a spec first where none covers that code.
   - Examples: the editor's three copies of a save become one, and the controller's three record resets become one.
4. **The bound counts readable lines.**
   - Every line is under 100 columns, the width Python already keeps (`ruff.toml`, `line-length = 100`).
     - TypeScript is formatted by Prettier with `printWidth: 100`, checked by `npm run format:check`.
     - Python adds ruff's `E501`.
   - Every source file is under 500 lines at that width, and most are near 200. `scripts/check_file_size.py` fails a file over the bound, with a baseline of the files not yet split, which only shrinks.
5. **One interface per job, not one per caller.** A host interface that lists most of what its caller needs (`SlashHost`, 15 members) puts the boundary in the wrong place.
6. **Names are set before renames start, in full words.**
   - Each package's names (its modules, its owners, its route and function convention) are written into a new section of the canonical home registry, "Code names", before any rename lands.
   - No name is abbreviated: `reference`, not `ref`; `exchange`, not `h`; `snapshot`, not `snap`. `scripts/check_names.py` fails a declared name that is or holds a listed abbreviation, and it holds today's names in a baseline that only shrinks.
7. **Each area names the change it prepares.** A boundary is judged by whether that change touches one module (Beck: "make the change easy, then make the easy change"). The connection refactor plans no further stage: its sequence, round 12 (`process/planning/2026-12-04-connection-architecture-refactor/SEQUENCE-2026-12-06-connection-architecture-refactor-r12.md`), dropped stages 6, 8 and 9 and closed stage 7. So an area names the change its own history shows it needs most often, and its first card confirms that change from `git log` over its files.

## 3. The finished chains, amended

### 3.1 The daemon (chain A)

The change it prepares: a new route, or a route group answered somewhere other than the daemon, as stage 5 moved six groups to the service host (cards 712–717). A route's domain logic must therefore be callable without HTTP, and each domain's state must be one object.

| Module | Decision it hides | State it alone writes |
|---|---|---|
| `daemon/http/exchange.py` | the HTTP request and answer: the Host and Origin checks, the body cap, the error and fault answers, streaming | none: one request's buffers |
| `daemon/http/handler.py` | which route answers a method and path; each method's own 404 and `except` boundary | none |
| `daemon/http/listeners.py` | the two servers and the accept that names a refused descriptor | none; `app.mcp_base` moves out (below) |
| `daemon/http/routes/*.py` | parsing one resource's requests and writing its answers; one module per URL resource, under 500 lines each: `session.py`, `session_turn.py`, `session_end.py`, `session_work.py`, `session_events.py`, `session_language.py`, `session_files.py`, `session_search.py`, `session_file_write.py`, `records.py`, `topology.py`, `cli.py`, `models.py`, `workspaces.py`, `agent.py` | none |
| `daemon/drivers/` | building a model's responder, the CLI catalog, versions and sign-in | `DriverState` (`drivers/state.py`): `cli_pty_lock`, `cli_pty_sessions`, `version_cache`, `version_cache_at`, `responder_cache`, `model_thinking_cache`, `model_reasoning_cache`, `driver_context_cache` |
| `daemon/records/` (from `runs/records.py` and the record routes' domain logic) | naming, finding and summarising run records, and their projections | `RecordState`: `record_summary_cache`, `record_summary_lock`, `assay_cache` |
| `daemon/sessions/` | building, continuing, ending and listing sessions; their attachments and workspaces; the language view's single flight | `LanguageState` (`sessions/language.py`): `language_cache`, `language_flights`, `language_children` |
| `daemon/runs/` | launching a topology run from wire inputs, and the runs still live | the runs `App` holds (`runs`, `applications`, `topology_runs`) move to a `RunState` |
| `daemon/workspace/` | a workspace's files: listing, reading, searching, diffing, writing; never HTTP | none |
| `daemon/app_view.py`, the lowest layer | what the domain modules may read of the daemon's state, as a `Protocol` (`AppView`) | none |
| `daemon/app_state.py` | the daemon's one state object: the session registry, the shutdown flag, the address of its MCP endpoint, and the four domain state objects | `App`, holding `DriverState`, `RecordState`, `LanguageState`, `RunState` without naming their fields |

The amendments, as cards:

1. **The state owners**, a field move each (rule 2): `DriverState`, `RecordState`, `LanguageState`, `RunState`. Each moves its fields out of `App`, then the reads of them. `App.install_registry` keeps its name; 68 test files call it.
2. **The layer loop.**
   - The domain modules annotate `app: AppView`, from `daemon/app_view.py`, and stop importing `App`.
   - `.importlinter`'s `exclude_type_checking_imports` is set false, so a type import counts as an import.
   - mypy checks that `App` satisfies `AppView`.
3. **The `http/` layer.**
   - `exchange`, `handler` and `listeners` move to `daemon/http/`, and the route functions to `daemon/http/routes/`, grouped by URL resource.
   - `workspace/routes_*.py` and `session_workspace_root` leave `workspace/`, which never sees `Exchange` again.
   - `runs/records.py`'s `session_worktree_diff` moves to `sessions/`.
   - `sessions/language.py` keeps the state class and loses its route.
4. **The route names**, in one commit with the tests that pin `API_REFUSED.cause`. The rule is `<resource>_<verb>`, with the verbs `create`, `read`, `list`, `update`, `delete`, `send`, `stop`, `stream`, `resolve` and `clear`. Examples: `session_create`, `session_read`, `turn_send`, `models_list`, `child_name_resolve`, `runs_clear`. The card's table names all 54.
5. **The leftovers.**
   - `listeners.py` stops setting `app.mcp_base`; `main` sets it once the server is built (a rewrite: drivers built before the listener exists are named in its spec).
   - `paths.sessions_dir_root` goes, its callers calling `sessions_base`.
   - `do_PATCH`, `do_PUT` and `do_DELETE` dispatch from route tables.
   - The route tables name functions, with no forwarding lambdas.
   - `record_io.py` merges into its callers if it has one; `waits.py` stays, as three modules in two layers call it.
   - Every abbreviated name in `daemon/` and `server.py` gets its full word, `h` becoming `exchange`.

### 3.2 The controller (chain D)

The change it prepares: a new envelope kind and its row, or a new per-record fact the window draws. Today such a change touches the row table, a row fold and whichever of `Turns`, `SessionWork` or `Attach` holds the fact. With all per-record state in one module, it touches that module and the row table.

| Module | Decision it hides | State it alone writes |
|---|---|---|
| `web/vm/controller/record_fold/` (`StreamFold`, the row folds, `RowState`) | how a record's envelopes become rows: the cursor, dedup, queue, frame budget, dirty flags, in-place writes during a drain | everything about the record being folded: `rowState`, `waitingEchoes`, `saveWarnings`, `rowSeqs`, `ackPending`, `childrenSeen` |
| the transcript port, in `record_fold/` | how a row reaches the transcript | none of its own; `appendTranscript`, `controlRow` and `note` |
| `web/vm/controller/session_lifecycle.ts` (`Attach`, `Turns`, `SessionWork`'s timers) | opening, attaching, sending a turn, ending, and the polls a session runs | the session's timers and the open-and-attach sequence; it calls `fold.reset()`, `fold.expectEcho(seq)` and `fold.expectAck(...)` instead of writing the fold's arrays |
| `web/vm/controller/catalog.ts` (`CatalogReads`, `Picks`, `Studio`, `wire`) | the window's catalog reads and the picks before a session opens | the roster, the session buckets, the picks |
| `web/vm/controller/slash.ts` | the slash command table | none: it calls the facade's public actions and has no host |
| `web/vm/session_controller.ts` | the snapshot store and its listeners; builds the parts in dependency order | `snap`, the listeners |

The amendments, as cards:

1. **The fold's state, moved to the fold** (rule 2):
   - `waitingEchoes`, `saveWarnings` and `ackPending` move from `Turns`;
   - `childrenSeen` moves from `SessionWork`;
   - `rowSeqs` and `rowState` stay inside the fold, no longer handed out.

   `Turns` calls `fold.expectEcho` and `fold.expectAck`. `RowHost` and `FoldHost` shrink to what a row fold and the stream need.
2. **One fresh-record patch** (a rewrite). `Attach`'s three hand-written resets of about 30 snapshot fields (`attach.ts:84–117`, `144–172`, `229–278`) become one `fold.reset()` and one fresh-record patch the fold owns. Each caller keeps the fields only it sets. The spec `attach_clears_tasks.spec.ts` and the attach gates (`resume_ended_session`, `record_open_signals`, `tasks_gate`, `stream_resume`) drive it.
3. **The transcript port.** `controlRow` moves from `Settings` to the port, and `note` joins it. Every part that writes a row takes the port. `host.ts` keeps one interface per job, and `SlashHost` goes.
4. **`SessionLifecycle` with `dispose()`.**
   - `disconnect()` calls `dispose()`, which stops the polls of tasks, runs, children and the language view.
   - Today the polls outlive a closed pane, on `main` as on the branch. Stopping them changes behaviour, so it is its own defect card, with a spec that fails before the change.
5. **The constructor in dependency order.** No closure names a part not yet assigned. A spec builds the controller and calls each host member once.
6. **The leftovers.**
   - `endedEmittedFor` goes; nothing reads it.
   - `turns.ts:15` names `save_for_send.ts`.
   - `rows.ts`'s warning prefix names its module.
   - `rows_*.ts` lose the class's indentation and their trailing bare `return;`.
   - `save_for_send.ts` reaches `setBeforeTurn` through the facade.
   - Every abbreviated name under `web/vm/` gets its full word.

The fold's cost is measured before and after cards 1 and 2: `fold_cost_flat.spec.ts`, `batch_fold.spec.ts`, `envelope_append.spec.ts`, and `gate:drawing-free` at 37,606, 100,106 and 193,605 envelopes, with the same bounds. A reducer and an event bus were considered by the review and rejected: a reducer copies collections on every envelope and loses the flat frame cost, and an event bus hides the order of `TURN_ACK` against the POST.

### 3.3 The editor (chain F)

The change it prepares: two views of one file, and a save from any place (the editor, the workspace search's replace, the save before a turn) that the stale-write guard covers the same way.

| Module | Decision it hides | State it alone writes |
|---|---|---|
| `web/app/editor/documents.ts` | a file's life in the editor: its text on disk, hash, line ends, encoding, base and comparison, kept CodeMirror state and scroll, writes in flight; and the one `save(text, view, overwrite)` with its stale-write guard | the module-wide `Map` of `Document`s, keyed by session and path; it outlives the centre's unmount, as the registry does today |
| `web/app/editor/Centre.tsx` | one CodeMirror view that swaps documents in and out | the view and its shadow root |
| `web/app/editor/centre/use_shown_file.ts` | when a document is read and placed, before the paint | the read in flight; it absorbs `centreExtensions` and takes the parts and one options object |
| `web/app/editor/centre/use_save.ts`, `use_find.ts` | a save command and its conflict; find and replace | the conflict's command; the pending find |
| `web/app/editor/cm/*` | CodeMirror's look, marks, find, follow marks, outline | none; `CONF` leaves `look.ts` for `cm/compartments.ts` |
| `web/app/editor/active_group.ts` | which group's save, undo, find and buffer the keys reach | the four handles |

The amendments, as cards:

1. **`documents.ts`** (a rewrite). It replaces `buffers.ts`'s ten exported maps, and `use_save.ts`, `writeBuffer` and `saveForSend` call its one `save`. It must prove two things again:
   - the guard that stops a stale write landing (`editor_save`, `editor_save_on_send`, `editor_search`'s replace, and a spec of a read answered before a save and landing after it);
   - the timing of `EDITOR_FILE_SHOWN` (invariant S11; `editor_open_speed`, `invariant_signals`).

   The copies differ today: `use_save` does not catch a failed fetch, and the other two do. The one `save` catches it, and its spec names that.
2. **The centre's parts as units.** `CentreContext` goes, and its duplicates with it:
   - `key` duplicates `bufferKey`;
   - `markUnsaved` duplicates `setUnsaved`;
   - `BASES` is computed twice.

   `useShownFile` takes `centreExtensions` in, with one options object. `useSave` no longer hands `reloads` across.
3. **The names.**
   - The component `EditorView` takes a name that is not CodeMirror's.
   - `HOOKS` becomes `BINDING_CALLS`.
   - `cm/look.ts` becomes `cm/code_theme.ts`.
   - `selectionChip` and `addSelection` join `chips.ts`.
   - The four uses of "shown" get four names, set in the registry's "Code names".
   - Every abbreviated name under `web/app/editor/` gets its full word.

## 4. The chains not started

Each section below comes from a full read of its files at `dcbb96fb`. Every claim cites the line it rests on, and the Supervisor checked a sample of the citations against the code. A chain's first card reads its files in full again and checks its owners table cell by cell. A cell the code contradicts is corrected in a new round before any move. Line counts at 100 columns are estimates, and section 5 step 1 counts them.

### 4.1 `web/app/App.tsx` (chain E)

*Read in full:*
- `web/app/App.tsx` (1,383 lines);
- `web/reveal.ts`, `web/app/store.ts`;
- the stores `App` writes: `state/chrome.ts`, `first_run.ts`, `top_bar.ts`, `picker.ts`, `stream.ts`, `panes.ts`, `shell.ts`;
- `derive/app_inputs.ts` and `derive/open_view.ts`.

*Read by their exports only:* `settings`, `dialogs`, `editor`, `input_bar`, `find`, `records`, `meta`, `language`, `context_menu`. Lines are `App.tsx`'s unless a file is named.*

**The change it prepares.** A pane's layout, its picker and the window's open view each get one owner that other components read and write without `App`. Today `App` is their only writer, and every other area learns them second-hand:
- `App` publishes the views after each commit (`publish`, 934–949).
- Other areas reach its actions through callback registrations: `setTopBarActions` 947, `setTitleOf` 724, `setOpenSession` 727, and `firstRun.subscribe` 739, which gives pane 1 its driver.

Round 4's `AppHost` would have kept that shape in more files, so it is withdrawn.

**The state `App` owns.** `App` declares no module-level `let`; its module constants (85–97, 183–233) are never written after load.

| Field | Written at | Owner |
|---|---|---|
| `vs` | 655, 706, 733, 749, 873, 983, 1064, 1077, 1126, 1135, 1286, 1289 | the open view |
| `panes` | 278 (`setPane`, called at 311, 347, 363, 370, 375, 477, 533, 537, 546, 589, 592, 741, 953, 1228, 1270), 301, 351, 403, 429, 652–655, 734, 981 | split three ways: the pane layout (`id`, `col`, `row`, `cw`, `rh`, `name`, `driver`, `unbound`, `ws`, `shape`, `runRoot`, `childSid`); the picker (`wsQ`, `armed`, `pickerHalf`, `wsSelIdx`, `modelSelIdx`, `guidanceSel`, `lengthSel`, `toneSel`, `guidance`, `length`, `tone`); the top bar (`editing`, `nameVal`) |
| `focused` | 403, 612, 618, 629, 635, 655, 1263 | the pane layout |
| `cols`, `rows`, `colW`, `rowW` | 403, 655, 794–795, 981 | the pane layout |
| `ddFor`, `wsFor` | 429, 786, 872, 1274, 1278 | the top bar's cards |
| `driverExpandedGroups`, `driverExpandedCli`, `driverExpandedFamily` | 429, 437–439 | the picker |
| `pickerExpandedWs`, `pickerPagedByWs` | 483, 487 | the picker |
| `controllerSnapshots` | 706–707 | `state/shell.ts` already; `App` keeps a copy for `prevState` |
| `winW` | 798 | the pane layout |
| `metaSplit` | 722 | `state/meta.ts` already; `App` keeps a copy so a drag redraws |
| `nextId` | 283 | the pane layout |
| `offs`, `offTopBarActs`, `committing` | 670–802, 947, 959–960 | `App` |
| `langTicks`, `urlSessions`, `lastAppInputs` | 705, 710, 692 | the shell sync |
| `gut` | 797, 1265–1266 | the pane layout's gutter drag |
| `pickerViews`, `streamView`, `panesView`, `topBarVals`, `topBarActs`, `streamMatches` | 1248–1269 | the views built per commit |
| `focusCause`, `bindHow`, `startPanes` | 612–1263, 381–730, 978 | the pane layout |
| `viewCause` | 645–1288 | the open view |
| `lastDrawn` | 1044, 1047 | the pane notes |
| `lastEditorDrawn` | 1076, 1099 | the editor notes |

**The owners.** `web/app/state/` already holds stores named `panes.ts`, `picker.ts` and `top_bar.ts`, each holding what an area draws, written by `App` after a commit (`state/panes.ts:3–6`, `state/picker.ts:3–7`, `state/top_bar.ts:6–9`). The new owners hold state, not drawn views, so they live under `web/app/window/` with names of their own.

| Module | Decision it hides | State it alone writes | What it holds (today's lines) | Lines at 100 |
|---|---|---|---|---|
| `window/pane_layout.ts` | which panes exist, where they sit, which is focused, what each is bound to, and why each changed | a store: the panes' layout and binding fields, `focused`, the grid, `winW`, the next pane id, the gutter drag, and the causes (`focusCause`, `bindHow`, `startPanes`), which the pane notes read through `take…` functions | 281–292, 297–303, 395–405, 606–661, 790–798, 970–982 | 230 |
| `window/picker_state.ts` | a pane's picker: its steps, its keys, its open rows | a store: each pane's picker fields, `driverExpanded*`, `pickerExpandedWs`, `pickerPagedByWs` | 308–391, 514–602 | 230 |
| `window/picker_view.ts` | how a pane's picker is drawn | none: pure functions of the picker store, the pane and the snapshot | 420–508, 1144–1232 | 260 |
| `window/picker_options.ts` | the guidance, length and tone lists | none | 85–97 | 25 |
| `window/top_bar_cards.ts` | which card is open in the top bar, the name being edited, the record of each change | a store: the open model card's pane, the open workspace card's pane, the pane whose name is being edited, the name typed | 921–931, 951–955, 1270–1279, 781–788 | 110 |
| `window/top_bar_view.ts` | the top bar's fields for the focused pane | none | 1340–1382, 1129–1131, 410–417 | 90 |
| `window/open_view_state.ts` | the open view and page, why each changed, and what each refuses | a store: the view and its cause | 1057–1065, 1116–1141, 1283–1290, 749 | 100 |
| `window/keys.ts` | which action a key takes and where it goes | none | 809–916, 194, 203–218 | 150 |
| `window/commands.ts` | what each menu command does in each view | none | 743–767, 331–344 | 70 |
| `window/shell_sync.ts` | what of the controllers' snapshots reaches the window, when the language lens opens, the URL's `session` | the last projection drawn, each pane's language tick, each pane's URL session | 679–716 | 70 |
| `window/views.ts` | building every view other areas read from one committed state | none: one function of the committed state and the snapshots | 1240–1292, 934–949 | 110 |
| `window/pane_notes.ts` | the pane records of a commit | each pane's last `PANE_DRAWN` payload | 986–1048, 192, 220–229 | 120 |
| `window/editor_notes.ts` | the editor run's records and the pixel anchors | the last `EDITOR_DRAWN` payload | 1070–1112, 197–201 | 100 |
| `window/types.ts` | none: the pane, prop and tweak types the modules share | none | 99–154, 183–186 | 70 |
| `App.tsx` | the window's commit: subscribing to every store, mirroring the owners' state into its React state, writing the commit's records in order, publishing the views, rendering | the mirrors, `offs`, `offTopBarActs`, `committing` | 663–799, 958–984, 1049–1052, 1294–1337 | 260 |

**The constraints.**
1. **The order of one commit's records.** `didUpdate` (962–968) runs `notePanes`, `VIEW_CHANGED` (964), `noteEditor`, `publish` and `notePaneDrawn`, and only then the tweak sync (969–983). `notePaneDrawn` reads the picker views `publish` built a line before (1026, 935). The parts are called in that order, and `publish` passes the views to `notePaneDrawn`; no field holds them.
2. **The views are built from committed state** (1234–1239). Under React 18's concurrent root, a render can run for an update that commits later or never. `views.ts` reads `App`'s committed mirror of each store (`this.state`), never a store's live value.
3. **The editor store's render choice** (677). A change to the editor store re-renders `App` with `forceUpdate` while `componentDidUpdate` runs, and inside `flushSync` otherwise. Every store `App` mirrors follows that rule: a write that can come from `didUpdate` must not reach `flushSync`. The tweak sync at 981 and the open view's change at 1077 are such writes.
4. **What a store breaks if it simply replaces `setState`:**
   - **Previous state.** `notePanes` (986–1015), `noteEditor` (1070–1077) and `VIEW_CHANGED` (964) diff against `prevState`. So `App` keeps a committed mirror of each store in its own state, as it already does for the meta split (722) and the snapshots (706–707).
   - **When listeners run.** `store.set` notifies listeners synchronously, and only when a field changed by `Object.is` (`store.ts:28–31`). A pane changed inside the panes array must therefore yield a new array.
   - **Callbacks after commit.** `split` and the run and delegate panes act once the new pane is committed (618–620, 635–637, 656–660). The layout store queues these callbacks, and `componentDidUpdate` runs them once its mirror holds the new pane.
   - **Side effects in updaters.** The new pane is made outside the updater (649), because React reruns updaters and `newPane` spawns a controller (285). The layout store keeps that.
   - **Writes during a commit.** `noteEditor` (1077) and the tweak sync (981, 983) write state during `didUpdate`. They become writes to the open view and layout stores, followed by a second commit, as today's `setState` is.
5. **Mount order** (663–799). The steps run in this order:
   1. the panes' `PANE_OPENED` (pane 1's is `web/reveal.ts:50`);
   2. the restore cause (667);
   3. the settings;
   4. the editor store's subscription;
   5. the shell's subscription and first run (717–718);
   6. `publish` and `notePaneDrawn` (719–720);
   7. the remaining subscriptions.

   Each owner exposes an `install…()` that returns its unsubscribe, and `App` calls them in this order.
6. **The shell sync's early return** (690–692) compares the projection against the committed `focused` and `panes`. `shell_sync.ts` reads `App`'s mirror.

**The cards, in order.** No spec imports `App`. Each rewrite card first writes a spec of its store's actions in `web/app/__tests__/`. Every gate named exists in `harness/shakeout/` and `package.json`.
1. **Comments, `window/types.ts`, `window/picker_options.ts`** (move).
   - `App.tsx` has 95 comment lines that cite a sprint, card, date or kernel card.
   - Checks: `check_code_unchanged.py`, build, `cycles`, `test:unit`.
2. **The pane layout** (rewrite), with `App` mirroring it and running its queued callbacks.
   - The spec covers splitting at the eight-pane bound, closing with a neighbour taking the space, binding, focus causes and the tweak sync.
   - Gates: `pane_grid`, `split_returns_to_panes`, `pane_signals`, `run_panes`, `delegate_pane`, `new_window`, `menu_commands`, `transcript_root_kept`, `records_workspace_box`, `choose_folder_starts_session`, `invariant_signals`.
   - React 18 commits a store's mirrored update together with the other `setState` calls of one handler. That claim was not run; these gates show it, before cards 3 to 5 rely on it.
3. **The open view** (rewrite).
   - The spec covers each transition with its cause, and each refusal: meta at a picker; the editor without a session, which writes `EDITOR_KEY_REFUSED`.
   - Gates: `view_signals`, `action_signals`, `editor_view`, `editor_keys`, `escape_order`, `page_signals`, `records_keys`, `language_lens_views`, `reveal_keys`.
4. **The picker** (rewrite of `picker_state.ts`, move of `picker_view.ts`).
   - The spec covers each step, its `PICKER_*` record and each line's keys.
   - Gates: `model_half_starts_session`, `length_tone_rows`, `choose_folder_starts_session`, `ws_column_opens_down`, `ws_input_caret`, `left_folds_parent`, `left_folds_workspace`, `model_down_drills`, `no_default_model`, `git_workspace_label`, `pane_signals`.
5. **The top bar** (rewrite of `top_bar_cards.ts`, move of `top_bar_view.ts`).
   - The spec covers each card's opening and closing, with `TOP_BAR_CARD_SET` naming `other_card` (926–928).
   - Gates: `one_top_bar`, `naming_sessions`, `model_chip_indicator`, `driver_chip_on_resume`, `workspace_card`, `action_signals`.
6. **Keys and commands** (move). `onKey` reads the stream's language through `stream.getSnapshot()` where it read `this.streamView` (821); the card names that one line. Gates: `key_signals`, `reveal_keys`, `copy_key`, `find_counts_transcript`, `escape_order`, `menu_commands`, `editor_keys`, `dialogs`.
7. **The shell sync** (move). Gates: `language_lens_views`, `transcript_root_kept`, `stream_follows_bottom`, `app_inputs.spec.ts`, and `gate:drawing-free` at the three record sizes.
8. **The views and the records** (move), with `didUpdate` calling them in order. Gates: `pane_signals`, `editor_status`, `editor_view`, `invariant_signals`, `first_run_footer`.

After card 8, `App.tsx` holds its mirrors, its subscriptions, `componentDidUpdate` and `render`, at about 260 lines.

**Names.**

| Kind | Old name | Full word |
|---|---|---|
| State | `vs` | `openView` |
| | `ddFor` | `modelCardPane` |
| | `wsFor` | `workspaceCardPane` |
| | `ws` | `workspace` |
| | `wsQ` | `workspaceQuery` |
| | `wsSelIdx` | `workspaceRowIndex` |
| | `modelSelIdx` | `modelRowIndex` |
| | `guidanceSel`, `lengthSel`, `toneSel` | `…RowIndex` |
| | `childSid` | `childSessionId` |
| | `colW`, `rowW` | `columnWidths`, `rowHeights` |
| | `cols` | `columns` |
| | `winW` | `windowWidth` |
| | `pickerHalf` | `pickerLine` |
| Fields and functions | `nextId` | `nextPaneId` |
| | `offs` | `unsubscribes` |
| | `langTicks` | `languageOpenTicks` |
| | `gut` | `gutterDrag` |
| | `topBarVals`, `topBarActs`, `offTopBarActs` | `topBarState`, `topBarActions`, `removeTopBarActions` |
| | `snap` | `snapshotOf` |
| | `vmOf`, `ctlOf` | `paneRegistry`, `controllerOf` |
| | `wsKey` | `workspaceKey` |
| | `wsPickerRows` | `workspaceRows` |
| Types | `SelKey` | `RowIndexField` |
| | `KeyEv` | `KeyEventLike` |
| Locals | `s`, `st` | `state` |
| | `fp` | `focusedPane` |
| | `fsnap`, `fs` | `focusedSnapshot` |
| | `p`, `pp`, `pn`, `x` | `pane`, `otherPane` |
| | `pc`, `pr`, `pv` | `columnsProperty`, `rowsProperty`, `viewProperty` |
| | `gt` | `drag` |
| | `el` | `activeElement` |
| | `e`, `ev` | `event` |
| | `opt`, `opts` | `option`, `options` |
| | `gd` | `guidanceOption` |
| | `sel` | `litRow` |
| | `cur` | `currentRow` |
| | `f`, `r` | `item`, `row` |
| | `rec` | `record` |
| | `len` | `lengthLine` |
| | `conn` | `connection` |
| | `surf` | `page` |
| | `sid` | `sessionId` |
| | `mt`, `lg` | `metaState`, `languageState` |
| | `q` | `query` |
| | `at`, `i` | `index` |

### 4.2 `electron/main.ts` (chain C)

*Read in full: `electron/main.ts` (1,727 lines, 284 of them over 100 columns), `electron/preload.ts`, and the interface of `electron/invariants.ts` (79–142).*

**The change it prepares.** Stage 8, which would have moved the trace writer and the daemon's liveness to the service host, was dropped (sequence round 12, line 157). Main's history shows two recurring changes:
- a new record main writes, with the checker's handling of it;
- a new kind of link between a window, a host and the service.

So the trace writer and its checker feed become one module with one state object, and the links become one module. The daemon process is one module that reaches the rest only through `onUnexpectedExit`, `running()`, `onceExited()` and `stop()`.

**The state, by line.**

| State | Declared | Writers | Owner |
|---|---|---|---|
| `trace`: `dir`, `opened`, `closed`, `held`, `files`, `written`, `lost`, `mainSeq`, `windowSeq`, `sealing` | 53–57 | `traceFile` 60–64, `drainTrace` 77–83, `traceWrite` 96–109, `flushTraceSync` 117–122, `reportLoss` 133–134, `mainRecord` 188, `writeMainRecord` 193, `openTrace` 241–263, `writeWindowRecord` 337–338, `closeTrace` 1560 | `trace/writer.ts` |
| `trace.serverLost`, `trace.serverExitCode` | 55–56 | `spawnServer` 596, the stdout handler 640–642, the exit handler 664 | `daemon_process.ts` |
| `trace.windowsOpened` | 55 | `createWindow` 1312 | `windows/registry.ts` |
| `checker`, `serverTail`, `inMainRecord` | 143, 150, 179 | 169–177, 153–173, 201–210 | `trace/writer.ts`; `inMainRecord` guards the writer ↔ checker recursion, so both halves stay in one module |
| `lastReopenAt`, `unresponsiveDialogShown` | 46–47 | 1400, 1440, 1424, 1434 | `windows/recovery.ts` |
| `process.env.PATH` | | `restoreShellPath` 466 | `shell_path.ts`; it must run before 1604–1605 |
| `process.stderr.write` | | `setupLogFile` 494 | `log_file.ts` |
| `lastFocused` | 523 | 1461–1462 | `windows/registry.ts` |
| `serverProc`, `serverPort`, `stdoutBuf`, `serverLineBuf`, `serverExited`, `serverStopRequested`, `serverSpawnedAt`, `serverUp` | 530–533, 546–549, 1540 | 553, 597–598, 622, 633–635, 647–650, 663, 1611 | `daemon_process.ts` |
| `readyWindows`, `pendingDeepLinks` | 538–539 | 718, 1468, 1472 | `deep_links.ts` |
| `windowHosts`, `liveWindowHosts`, `serviceHost` | 732, 734, 898 | 743–771, 906, 929 | `hosts/registry.ts` |
| `unheardRequests` | 793 | 819, 832, 1465 | `hosts/held_requests.ts` |
| `hostRestartAt` | 845 | 850, 855 | `hosts/supervisor.ts` |
| `windows` | 1096 | 1348, 1354 | `windows/registry.ts` |
| `windowLinks` | 1105 | 1109–1271, 1357 | `ports/links.ts` |
| `appLogPath` | 1541 | 1599 | `log_file.ts` |
| `quitAfterServer`, `pendingQuitCause`, `quitNoted`, `hostsQuitHeld` | 1655–1670 | 1682, 1626, 1645, 1662, 1673 | `quit.ts` |
| `singleInstanceLock` | 1524 | at import | `deep_links.ts` |

Under rule 1, five owners are written or read today by code outside them:
- the daemon writes the trace's counts (596, 640–643, 664);
- `createWindow` writes the deep links' tables and `unheardRequests` (1465, 1468–1472);
- the host exit listeners read `windowLinks` and the quit state (753–758, 914–917);
- the daemon's exit handler reads `quitAfterServer` (674).

The cards below give each one owner.

**The owners.**

| Module | Decision it hides | State it alone writes | What it holds (today's lines) | Lines at 100 |
|---|---|---|---|---|
| `paths.ts` | where each file sits beside the compiled code, source or packaged | none | 232–233, 365, 518–519, 728, 895, 1339 | 30 |
| `identity.ts` | which install this is: its name, store and hermetic root | none after `installIdentity()` | 360–403 | 70 |
| `trace/writer.ts` | how a record reaches disk in order: the queues, the cap, losses, held records, the checker feed and its guard, the window records' channels, opening and closing | `trace` (without the three foreign counts), `checker`, `serverTail`, `inMainRecord`; lost lines through `countLost(n)` | 27–211, 237–267, 333–358, 1543–1562 | 290 |
| `trace/commits.ts` | which commits this build was made from | none | 213–235 | 30 |
| `trace/last_boot.ts` | the S2 check of the boot before this one | none | 269–301 | 40 |
| `trace/faults.ts` | how main's faults become records | none | 303–331 | 45 |
| `shell_path.ts` | the login shell's PATH probe | `process.env.PATH` | 425–471 | 55 |
| `log_file.ts` | where stderr is kept when packaged | the replaced `stderr.write`, `appLogPath` | 473–504, 1541 | 45 |
| `daemon_process.ts` | spawning the daemon, its port, its health, the group kill, its stdout losses | the eight bindings, `serverUp`, the server's loss total and exit code | 405–422, 530–533, 546–706, 1605–1611 | 250 |
| `windows/registry.ts` | the windows, and which one commands act on | `windows`, `lastFocused`, the windows-opened count | 521–529, 1096, 1312 | 40 |
| `windows/create.ts` | building a window and wiring its life, with the navigation filter (one caller, no state) | none | 1310–1365, 1458–1506 | 170 |
| `windows/recovery.ts` | what main offers when a renderer dies or hangs | `lastReopenAt`, `unresponsiveDialogShown`, each window's `unresponsiveAt` | 45–47, 1366–1457 | 115 |
| `hosts/registry.ts` | forking, stopping and awaiting the two kinds of host | `windowHosts`, `liveWindowHosts`, `serviceHost`; each exit listener keeps its record, then calls the `onExit` its fork takes | 722–788, 883–930, 1046–1065, 1131–1134 | 190 |
| `hosts/held_requests.ts` | the requests a host cancelled that no page heard | `unheardRequests`, with `pageLoaded(windowId)` for 1465 | 790–838 | 65 |
| `hosts/service_reports.ts` | the file service's tags, checked field by field | none | 941–1044 | 140 |
| `hosts/supervisor.ts` | whether an ended host is replaced, and what is relinked | `hostRestartAt` | 840–881, 932–939, the restart halves of 752–758 and 913–917 as `onExit` callbacks | 110 |
| `ports/links.ts` | which port links which pane, window and host, and who may ask | `windowLinks` | 1067–1308 | 270 |
| `deep_links.ts` | the protocol, the deep links waiting for a page, the single-instance lock | `readyWindows`, `pendingDeepLinks`, `singleInstanceLock`, with `windowLoaded(win)` for 1468–1473 | 534–539, 708–720, 1508–1538 | 85 |
| `quit.ts` | the quit sequence and its cause; the backend-died dialog | `quitAfterServer`, `pendingQuitCause`, `quitNoted`, `hostsQuitHeld`, with `requestQuit(cause)` and `quitting()` | 1564–1590, 1638–1690 | 125 |
| `native_dialogs.ts` | the three native dialogs | none | 1692–1727 | 45 |
| `main.ts` | the order main is set up in | none | the `install…()` calls, `whenReady` 1592–1636 | 90 |

Round 4's `trace/window_records.ts` is withdrawn: `writeWindowRecord` writes the writer's `windowSeq` (338).

**The layers**, top to bottom, each importing only those below it:
1. `main.ts`;
2. `deep_links` | `native_dialogs`;
3. `windows/create` with `windows/recovery`;
4. `hosts/supervisor`;
5. `quit`;
6. `ports/links`;
7. `hosts/registry` | `hosts/held_requests` | `hosts/service_reports`;
8. `daemon_process` | `windows/registry`;
9. `trace/*` | `log_file` | `shell_path` | `identity`;
10. `paths`.

The dependency-cruiser rules:
- nothing imports `main.ts`;
- `trace/` imports only `trace/`, `paths`, `invariants` and `signals.gen`;
- `hosts/registry` imports nothing from `ports/` or `hosts/supervisor`;
- `daemon_process` imports nothing from `quit`.

**The constraints.**
- **What runs at import**, in order:
  1. the environment constants (39, 44) and `BOOT_ID` (48);
  2. `createChecker()` (143) and the 250 ms timer (177);
  3. the three fault hooks (312, 315, 325);
  4. `native:signal` and `native:signals` (345, 353);
  5. the identity read (365–366);
  6. `app.setName` (372);
  7. the hermetic root (385–403), with its `will-quit` at 396;
  8. the shell probe (461);
  9. `native:pane-link` (1301);
  10. the protocol client and `open-url` (1516–1517);
  11. the single-instance lock (1524–1538);
  12. `whenReady` (1592);
  13. `window-all-closed` (1644), `before-quit` (1677), `will-quit` with `closeTrace` (1690);
  14. the dialog channels (1694, 1701, 1717).

  Each module exports one `install…()`, and `main.ts` calls them in this order. `setName` must come before any `app.getPath` (368–371), and the lock after the hermetic root's `setPath`. The two `will-quit` listeners keep their order. Inside `whenReady` the order is `setupLogFile` (1598), `openTrace` (1600), `restoreShellPath` (1601), the service host's fork (1604), then `spawnServer` (1605).
- **The cycles**, and how each breaks:
  - **Hosts ↔ links** (753–758, 913–917 against 1139, 1165, 1194, 1244). `hosts/registry` owns the tables and calls an `onExit(host, code)` given at the fork. `hosts/supervisor`, above both, supplies it. Each callback runs where the code runs today, so `WINDOW_HOST_STOPPED`, `PORT_CLOSED` and `PORT_OPENED` keep their order.
  - **Daemon ↔ quit** (674, 1679–1685). `daemon_process` takes `onUnexpectedExit(code, signal)` and exposes `running()`, `onceExited(fn)` and `stop()`. `quit.ts` installs the callback, which returns at once while `quitAfterServer` is set.
  - **Writer ↔ checker** (195–203). It stays in one module, under its guard.
  - **The supervisor and the quit state** (754, 914). The supervisor reads `quit.quitting()`.
- **`__dirname`.** These paths move to `paths.ts` first:
  - `buildCommits`' roots (232–233);
  - `identity.json` (365);
  - `SOURCE_SUBSTRATE_ROOT` and `SOURCE_SERVER_PATH` (518–519);
  - `WINDOW_HOST_ENTRY` (728) and `SERVICE_HOST_ENTRY` (895);
  - the preload (1339).
- **The planted faults.** Each card that moves an edit point changes its plant's path in the same commit, and runs the plant, which must still fail its gate.

  | Plant | Gate | Edit text | After the split |
  |---|---|---|---|
  | `NAV_PLANT=is-external` | `health_nav_characterization.ts:548` | `const isExternal = (url) => {` (1481) | `dist-main/windows/create.js` |
  | `NAV_PLANT=health` | `:576` | `if (res.statusCode === 200)` (694) | `dist-main/daemon_process.js` |
  | `HOST_PLANT=restart-all` | `window_host_isolation.ts:142` | `restartWindowHost(win, panes, hadWindowLink);` (758) | `dist-main/hosts/supervisor.js` |

  The reformat to 100 columns must leave each text whole on one compiled line; section 5 step 1 runs the three plants after it. The names card changes `KILL_ALL`'s text with the names it renames.

**The cards, in order.** Each gate is a `harness/shakeout/<name>.ts` file or a `gate:*` script.
1. **Comments.** Check: `check_code_unchanged.py`.
2. **`paths.ts`** (move). Gates: `lifecycle_gates`, `gate:host-isolation`; the packaged steps 9–16 (runbook chapter 5).
3. **`identity.ts`, `log_file.ts`, `shell_path.ts`** (moves). Gates: `lifecycle_gates` (F7), `trace_files`; the packaged smoke.
4. **`trace/writer.ts`, `commits.ts`, `last_boot.ts`, `faults.ts`** (moves). Gates: `trace_files` with `TRACE_PLANT=cap` and `=server-cap`, `main_signals`, `invariant_signals`, `fault_signals`, `trace_reader`, `gate:window-trace`.
5. **The trace's three foreign counts** (rewrite).
   - `serverLost` and `serverExitCode` go to `daemon_process`, whose stdout handler calls `trace.countLost(count)`; `windowsOpened` goes to `windows/registry`.
   - `closeTrace` reads them through providers registered at install, so `APP_QUIT_COMPLETED` is unchanged.
   - Checks: a spec of `closeTrace`'s payload with stub providers, `trace_files` and `TRACE_PLANT=server-cap`, `lifecycle_gates`.
6. **`daemon_process.ts`** (fields, then functions; `onUnexpectedExit` replaces 674, a named rewrite of one condition). Gates: `gate:health-nav` and `NAV_PLANT=health`, `lifecycle_gates` (F8).
7. **`windows/registry.ts` and `deep_links.ts`** (fields first; the load handler calls `deepLinks.windowLoaded(win)`). Gates: `lifecycle_gates` (F5, F6), `new_window`, `menu_commands`.
8. **`hosts/registry.ts`, `held_requests.ts`, `service_reports.ts`** (tables first; each fork takes `onExit`, supplied by `main.ts` with today's code until card 9). Gates: `gate:host-isolation`, `gate:close-cancel`, `gate:windows`, `workspace_files_signals`.
9. **`ports/links.ts` and `hosts/supervisor.ts`** (`windowLinks` first). Gates: `gate:host-isolation` and `HOST_PLANT=restart-all`, `gate:close-cancel`, `gate:windows`, `electron_security`, `csp_holds`.
10. **`windows/create.ts` and `windows/recovery.ts`.** Gates: `gate:health-nav` and `NAV_PLANT=is-external`, `fault_signals`, `window_trace_characterization`, `lifecycle_gates`.
11. **`quit.ts` and `native_dialogs.ts`;** `main.ts` keeps the `install…()` calls. Gates: `lifecycle_gates`, `gate:close-cancel`, `gate:budget`, `dialogs`, `menu_commands`, `resume_ended_session`; the packaged steps 9–16.
12. **The names**, with `KILL_ALL`'s text in the same commit. Gates: every gate above, each alone.
13. **The Electron checklist review**, against the new files.

**Names.** The vocabulary's payload keys (`ms`, `pid`) and library names (`ipcMain`, `fs`, `os`) stay.

| Old name | Full word |
|---|---|
| `f` (60–118) | `traceFile` |
| `rec` | `record` |
| `r` (339) | `partialRecord` |
| `r` (1703, 1719) | `result` |
| `st` | `status` |
| `fd` | `fileDescriptor` |
| `buf` | `buffer` |
| `len` | `length` |
| `err` | `error` |
| `e` | `event` |
| `win` | `browserWindow` |
| `exe` | `executable` |
| `args` | `serverArguments` |
| `cwd` | `workingDirectory` |
| `resDir` | `resourcesDirectory` |
| `pid` (554) | `processId` |
| `proc` | `childProcess` |
| `req`, `res` | `request`, `response` |
| `m` | `match` or `message` |
| `p` | `payload` |
| `nl` | `newline` |
| `v` | `value` |
| `minW`, `minH` | `minimumWidth`, `minimumHeight` |
| `app_origin` | `appOrigin` |
| `stdoutBuf`, `serverLineBuf` | `serverOutputBuffer`, `serverLineBuffer` |
| `stderrTail` | `serverErrorTail` |
| `…_RE` | `…_PATTERN` |
| `MAX_PANE_LINKS_PER_WINDOW` | `MAXIMUM_…` |
| `trace.dir` | `trace.directory` |

### 4.3 The two hosts (chain B)

*Read in full: `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `electron/service_host/files.ts`, `electron/service_host/search.ts`; the imports of the other `service_host` files.*

**The change it prepares.** The hosts' recurring change is the one stage 5 made six times (cards 712–717): a route group moves to the service host, or a moved route changes how it is answered (`harness/file_service_parity.ts` 3–4). Today that change touches four places:
- `MOVED_REQUESTS` (`window_host/main.ts` 191);
- `ReadRoute` and `READ_ROUTES` (`files.ts` 175, 710);
- `FileService`'s route table and link closure (822–910);
- the group's own module.

After the split it touches one row of `moved_routes.ts`, one member of `host_link/protocol.ts`, `FileService`'s table and the group's module.

Sizing the pool (`REQUEST_SOCKET_COUNT`, `requests.ts` 44) touches `daemon_client/requests.ts` alone.

**Round 4's cut, tested.** Four of its cells fail rule 1:
- **`daemon_client/operation.ts`.** `DaemonRequests.connect` writes `Operation.retries` (262, 626).
- **`daemon_client/lanes.ts`.** `DaemonRequests` writes `Lane.inFlight` and `Lane.waiting` (351; 503–517).
- **`service_host/watch.ts`.** `Watcher` writes `FileService`'s fields (629, 634, 654, 683, 685), and `FileService` writes `Watcher.subscribers` and `Subscriber`'s fields (863, 884–890, 902–906).
- **`search_pattern.ts` beside `replace.ts`.** Both reset the shared pattern's `lastIndex` (`search.ts` 185, 389).

**The owners.**

| Module | Decision it hides | State it alone writes | What it holds (today's lines) | Lines at 100 |
|---|---|---|---|---|
| `daemon_client/types.ts` | the client's constants, errors, socket path, request and result shapes | none | `requests.ts` 33–182 | 183 |
| `daemon_client/sse.ts` | how event-stream bytes become events | the parser's buffer, `skipLf` | 184–251 | 84 |
| `daemon_client/pool_stats.ts` | the pool stats file's format | none | 51–52, 315–341 | 44 |
| `daemon_client/requests.ts` | the pool: two lanes, admission, deadlines, cancels, connect retries, the stats file | `Operation`, `Lane` and `DaemonRequests` with their counters; round 4's `operation.ts` and `lanes.ts` merge here | 253–310, 343–348, 350–635 | 385 |
| `host_link/protocol.ts` | the messages between the hosts and the one port shape | none | `files.ts` 80–86, 175; `window_host/main.ts` 134–140 | 60 |
| `window_host/main.ts` | the host's boot | none after boot | 127–162, 453–460, 758–775 | 72 and the header |
| `window_host/moved_routes.ts` | which route has moved, and its match | none | 164–253 | 114 |
| `window_host/service_link.ts` | the window host's end of its link to the service host | `ServiceLink`'s fields | 255–302 | 54 |
| `window_host/routed.ts` | where a moved route is answered, and the fall back | none | 303–452 | 178 |
| `window_host/link_messages.ts` | a link's wire format: the message checks and end events | none | 495–523, 713–757 | 96 |
| `window_host/serve_link.ts` | serving a pane's or window's link: held requests, streams, cancels, the stop | `paneLinks`, `windowLink`, `linkStoppers`, the per-link closures | 461–494, 525–711 | 261 |
| `service_host/files.ts` | the file service's route table and the link's operations | the per-link closures, `lineIndexes` | 689–911 less the watch | 205 |
| `service_host/watch.ts` | one `fs.watch` per workspace root shared by its subscribers: walks, changes, frames, ping, counts | `Watches`: the watchers, `opening`, the three counters, each `Watcher` and `Subscriber` | 67–168, 577–687, 733–760 and the watch's part of 840–910 | 310 |
| `service_host/reads.ts` | the query's numbers, a file's place, the encodings, whole and bytes reads | none | 170–306 | 157 |
| `service_host/lines.ts` | the lines read and the line index | `LineIndexes`, `Reader` | 308–575 | 301 |
| `service_host/search_args.ts` | a search's arguments from a query or a body | none | `search.ts` 61–141 | 98 |
| `service_host/search_pattern.ts` | the compiled pattern and how it is matched | the pattern's `lastIndex`, through its own matching function | 143–191 | 62 |
| `service_host/search_text.ts` | Python's lines, a file's text, the walk's limits, the pace | `Pacer` | 193–228 | 42 |
| `service_host/search.ts` | the search | none | 230–330 | 126 |
| `service_host/replace.ts` | the replace | none | 332–453 | 145 |
| `service_host/search_job.ts` | what a search Worker runs | none | 455–471 | 25 |
| `service_host/search_workers.ts` | the Worker pool | its fields | 473–633 | 177 |

**The constraints.**
- **The package cycle.** `window_host/main.ts` 130 imports `ReadRoute` from `service_host/files.ts`, and `service_host/write.ts` 47 imports `DaemonRequests` from `window_host/requests.ts`. `daemon_client/` and `host_link/` end it. The new dependency-cruiser rules: neither host imports the other, and neither shared folder imports a host.
- **The Worker's path.** `workerEntry` (`search.ts` 497–500) joins `__dirname` and `search_worker.js`. `search_workers.ts` stays beside `search_worker.ts`, whose line 13 imports `search_job.ts`.
- **The hosts' entries.** `electron/main.ts` 728 and 895 fork them by path, so both entries keep their paths.
- **`CLOSE_PLANT`.** It edits `stream.handle?.cancel(why);` (564) and `held.abort.abort(new Cancelled(why));` (690), inside `serveLink` (552–711). `close_and_cancel.ts` 472–473 require each exactly once in `dist-main/window_host/main.js`. The card that moves `serveLink` changes that path to `dist-main/window_host/serve_link.js` in the same commit and runs the plant.
- **The harness imports**, each changed in the card that moves its name:
  - `pool_lanes.ts` 21–22, `window_host_requests.ts` 27, `search_worker_stall.ts` 28–31;
  - `daemon_fetch_parity.ts` 29–30, `request_deadlines.ts` 34–35, `pool_table.ts` 13;
  - `file_service_parity.ts` 90–96, `fetch_json_parity.ts` 36–37, `daemon_events_parity.ts` 43–44;
  - `shakeout/lib/window_load.ts` 48.

  Once split, no harness imports `window_host/main.ts`, so none runs its boot (148, 760–774).
- **What the harness reads of `FileService`.** These keep their shape through the watch rewrite:
  - `stats()` (757; `FileServiceStats` 703, read at `file_service_parity.ts` 535–611);
  - `lineIndexes` (738, read at 947);
  - `attachHostLink` (822).
- **Wire keys are not names.** `op`, `ev`, `id` and `q` are message and query keys, so renaming one changes the protocol. They stay, and are listed as wire keys under "Code names".
- **A wrong comment.** `requests.ts` 39–43 argues for 32 sockets above `REQUEST_SOCKET_COUNT = 16` (44). The comment card corrects it.

**The cards, in order.**
1. **The read**, checking this table against the code cell by cell.
2. **Comments**, one card per file; each header becomes the protocol as it is. Check: `check_code_unchanged.py`.
3. **`daemon_client/`** (move): `types.ts`, `sse.ts`, `pool_stats.ts`, `requests.ts`, with `service_host/write.ts`, `window_host/main.ts` and the ten harness importers. Checks: `test:window-host`, `test:pool-lanes`, `pool:table`, `test:request-deadlines`, `cycles`, the moved-lines diff.
4. **`host_link/protocol.ts`** (move). `LinkPort` and `HostPort` become one type. Checks: `check_code_unchanged.py` on the emitted JavaScript, `cycles` with the new rules.
5. **`window_host/moved_routes.ts`, then `service_link.ts`** (moves). Checks: `test:file-parity`, `test:daemon-fetch-parity`.
6. **`window_host/routed.ts`** (move). Checks: `test:file-parity`, `test:fetch-parity`.
7. **`window_host/link_messages.ts`** (move). Checks: `test:daemon-events-parity`, `test:daemon-fetch-parity`.
8. **`window_host/serve_link.ts`** (move, with `CLOSE_PLANT`'s path). Checks: `test:daemon-events-parity`, `test:daemon-fetch-parity`, `test:request-deadlines`, `gate:close-cancel`, and `CLOSE_PLANT=abort npm run gate:close-cancel`, which must fail as its header says.
9. **One batching function in `serve_link.ts`** (rewrite of the two flushes at 596–602 and 640–646). Checks: `test:daemon-events-parity`, `gate:daemon-events`, `gate:close-cancel`; the diff read in full.
10. **The watch table to one owner** (rewrite). The fields move into `Watches` first; then `Watcher`, `Subscriber`, and `FileService`'s subscribe, arm, end and close, which become calls on it. `stats()` keeps its shape. Checks: `FILE_PARITY_ONLY=watch npm run test:file-parity`, then the whole `test:file-parity`, 2,999 PASS.
11. **`service_host/reads.ts`, then `lines.ts`** (moves). Check: `FILE_PARITY_ONLY=reads npm run test:file-parity`.
12. **`search_job.ts` and `search_workers.ts`** (moves). Checks: `test:search-worker-stall`, `FILE_PARITY_ONLY=search npm run test:file-parity`.
13. **The pattern's matching in one module** (rewrite). `spansOf` and `replaceLine` match through one function of `search_pattern.ts`, which alone resets `lastIndex`. Check: `FILE_PARITY_ONLY=search`, including the generated-pattern comparison.
14. **`search_args.ts`, `search_text.ts`, `search_pattern.ts`, `replace.ts`** (moves), two per card. Check: the same.
15. **The names**: the registry's "Code names" rows, then the renames, one file per card.
16. **The chain's end.**

**Names.**

| File | Old name | Full word |
|---|---|---|
| `window_host/main.ts` | `ev` | `event` |
| | `m` | `message` |
| `requests.ts` | `info` | `retry` |
| | `ac` | `abortController` |
| | `tmp` | `temporaryFile` |
| | `op` | `operation` |
| | `req`, `res` | `request`, `response` |
| | `err` | `error` |
| | `n`, `a`, `b` | named for what each holds |
| `files.ts` | `ev` | `event` |
| | `dir` | `folder` |
| | `rel` | `relativePath` |
| | `st` | `entryStats` |
| | `info` | `fileStats` |
| | `pos` | `position` |
| | `fsw` | `fileSystemWatcher` |
| | `sub` | `subscriber` |
| | `opts` | `options` |
| | `buf` | `bytes` |
| | `ops` | `operations` |
| | `m` | `message` |
| `search.ts` | `args` | `searchArguments` |
| | `rx` | `pattern` |
| | `rel` | `relativePath` |
| | `dirs`, `dir` | `folders`, `folder` |
| | `n`, `k` | named for what each holds |

The registry decides unit suffixes (`Ms`), `id`, `pid` and `url`, which also appear in the vocabulary's payloads.

### 4.4 The shakeout harness (chain G)

*Read in full:*
- `harness/shakeout/lib/window_load.ts`;
- the nine gates `controls_load`, `drawing_thread_free`, `close_and_cancel`, `signin_load`, `fanout_and_polls`, `four_windows_load`, `health_nav_characterization`, `connection_baselines`, `window_host_isolation`;
- `harness/file_service_parity.ts` and `harness/daemon_events_parity.ts`.

**The change it prepares.** A gate's claim changes, or a new gate or parity group is written. Today that change can reach any of four places:
- 40 gates import `lib/window_load.ts`;
- the runner is copied into six gates;
- the planted app is copied into three (`close_and_cancel.ts` 464–482, `health_nav_characterization.ts` 102–116, `window_host_isolation.ts` 152–167);
- every gate pushes verdicts into `Steps` from outside it.

After the split it touches one gate's folder or one group module, and at most one module of `lib/load/`.

Two headers name stages that sequence round 12 dropped or closed: `health_nav_characterization.ts` 6–9 and `fanout_and_polls.ts` 28–30, 58, 499. Their comment cards correct them.

**Round 4's cut, tested.** These cells fail rule 1:
- **`Steps.verdicts`** (`window_load.ts` 425) is pushed from outside `Steps` in eight files:
  - `window_load.ts` 6 times, 958 and 1478–1488 among them;
  - `controls_load.ts` 4;
  - `signin_load.ts` 4;
  - `fanout_and_polls.ts` 6;
  - `close_and_cancel.ts` 2;
  - `four_windows_load.ts` 2, through 110;
  - `window_host_isolation.ts` 1;
  - `write_rate.ts` 1.
- **`controls_load/state.ts`** would declare state other modules write:
  - `rowLines`, `rowIds` and `rowClock` (120–122), written by `record` (172–176);
  - `notExercised` (474), written by `studioPage` (506);
  - `plant` and `port`, written by the entry (728, 280).
- **`close_and_cancel/rig.ts`** would declare `origin` and `port`, which `run` writes (514–515), and `relay`, which `main` writes (671).
- **`signin_load/card.ts`** would declare `plant` and `port`, which the entry writes (553, 234).
- **`four_windows_load/state.ts`**:
  - `boot.ts` writes `host.note` (336), `host.booted` (345) and `wins` (344);
  - `windows.ts` writes the `Win` fields (185, 202–203, 227, 368, 370) and `owner` (369, 371).
- **`drawing_thread_free.ts`**: `measure` writes `demand`, `demandOpen` and `atPeak` (645–648) into the `Timeline` that `phases.ts` builds.
- **`window_host_isolation.ts`**: `run` writes `Kill.until` (483, 486) on records `kill.ts` builds (308).
- **`connection_baselines/traces.ts`**: `newLines` writes `offset` and `rest` (307, 310) of tail records `RowWatch` owns (339).
- **`daemon_events_parity`**:
  - `seen` (115) is written by `stubHandler` (217–225) and deleted from by `observe.ts` (278, 299) and `host_scenarios.ts` (500, 552);
  - `hostScenarios` writes `fakeWindow.native.isElectron` (521, 526).
- **`file_service_parity`**:
  - `failures` is written by `check` (108) and by `main` (2343);
  - `currentGroup` (129) is written by `runGroup` (2319) and read in four group modules.

One rule is added to rule 1 for the harness. A gate's `state.ts` holds one object whose fields only its own methods write. A field set after construction (a port, a plant) is set through a method, never assigned from another module.

**The owners.**

| Module | Decision it hides | State it alone writes | What it holds (today's lines) | Lines at 100 |
|---|---|---|---|---|
| `lib/load/steps.ts` | a step's bound and its verdict | `Steps`' verdicts, through `record` and `missed` | `window_load.ts` 55–68, 420–456 | 62 |
| `lib/load/tracker.ts` | the requests tracked at the client boundary | `Network` | 70–258, 407–418 | 255 |
| `lib/load/tracker_script.ts` | the tracker's page-side script | none | 260–405 | 184 |
| `lib/load/window_drive.ts` | reading and driving a pane, and `domClick` | none | 458–537 | 106 |
| `lib/load/editor_run.ts` | what a person does in one editor | none | 539–623 | 106 |
| `lib/load/editor_families.ts` | the editor families and save-before-send | none | 625–841 | 292 |
| `lib/load/streams.ts` | workspaces, sessions, streaming panes, the quit, `streamPanesFrom` | none | 843–959 | 142 |
| `lib/load/relay_http.ts` | the relay's HTTP framing | none | 1025–1221 | 251 |
| `lib/load/relay.ts` | the relay to the daemon (`watchDaemon`, moved whole) and `plantHang` | each closure's connection state | 961–1023, 1222–1460 | 347 |
| `lib/load/reports.ts` | the end-of-run reports | none | 1462–1552 | 135 |
| `lib/load/gate_runner.ts` | the verdict lines, the exit code, the breaks, the sweep, given a `Gate` record | none | the six gates' copies | 110 |
| `lib/load/pool_log.ts` | the pool's occupancy at each step | the lines, the peak, the port | `signin_load.ts` 146–173, `fanout_and_polls.ts` 173–206 | 40 |
| `lib/load/prose.ts` | the sizing text | none | `close_and_cancel.ts` 124–137 and `language_load.ts`' copy | 20 |
| `lib/planted_app.ts` | a scratch copy of the app with one edit | none | the three copies | 45 |
| `controls_load.ts` | claim, run, report, sweep | none | 1–103, 239–300, 538–620, 630–642, 688–741 | 412 (the header shrinks) |
| `controls_load/state.ts` | the run's network, steps and plant | their fields | 76–91 | 20 |
| `controls_load/rows.ts` | the timed row | the row log | 105–237 | 161 |
| `controls_load/pane_rows.ts` | the rows a pane's picker and bar send | none | 302–411 | 141 |
| `controls_load/page_rows.ts` | the rows the pages and the link send | `notExercised` | 412–536 | 179 |
| `drawing_thread_free.ts` | claim, record, `measure`, `main` | none | 1–69, 115–173, 628–698 | 266 |
| `drawing_thread_free/bounds.ts` | the bounds and variables | none | 70–99 | 38 |
| `drawing_thread_free/measure.ts` | what is measured in the page and at the socket | `PoolWatch`, a `Demand` record | 100–113, 175–224, 342–372, 488–508 | 146 |
| `drawing_thread_free/phases.ts` | the hands, the set-up, the phases | `Hands`, the `Timeline` | 226–340, 374–486 | 273 |
| `drawing_thread_free/verdict.ts` | the report and its own `judgeBreaks` | none | 510–626 | 155 |
| `close_and_cancel.ts` | claim, run, report, sweep, the plant's edit | none | 1–121, 503–556, 565–578, 616–685 | 353 |
| `close_and_cancel/rig.ts` | the sessions and window actions | the run object: network, steps, relay, `attachedAt`, origin, port | 112–176, 225–270 | 136 |
| `close_and_cancel/evidence.ts` | the window's and main's traces, the daemon's side | none | 178–223 | 63 |
| `close_and_cancel/parts.ts` | the four parts | none | 272–457 | 281 |
| `signin_load.ts` | claim, stand-in CLI, run, report | none | 1–106, 196–245, 382–435, 445–457, 503–565 | 375 |
| `signin_load/state.ts` | the run's network, steps and plant | their fields | 82–85 | 15 |
| `signin_load/card.ts` | the card's page, routes and actions | none | 108–194, 247–380 | 295 |
| `fanout_and_polls.ts` | claim, script, set-up, run, report, its own `judgeBreaks` | `rigRef` | 1–75, 230–272, 394–460, 469–545 | 346 |
| `fanout_and_polls/state.ts` | the run's network, steps and plant | their fields | 71–74 | 15 |
| `fanout_and_polls/timeline.ts` | what the window did, and the poll rates | `Timeline` | 86–171, 192–228 | 155 |
| `fanout_and_polls/fan_steps.ts` | the fan-out's steps | none | 274–392 | 171 |
| `four_windows_load.ts` | claim, `run`, `main` | none | 1–85, 456–534 | 236 |
| `four_windows_load/windows.ts` | the window table: opening, drawing, sessions, closing | `WindowTable` | 86–145, 168–264, 364–413 | 250 |
| `four_windows_load/boot.ts` | a window's boot, read from the traces | none; it returns its readings | 266–362 | 160 |
| `four_windows_load/report.ts` | the verdict lines, queue times, trace, exit | none | 147–166, 415–454 | 96 |
| `health_nav_characterization.ts` | claim, plants, the real app's steps | none | 1–79, 364–372, 533–603 | 211 |
| `health_nav_characterization/common.ts` | findings, main's records, launch and quit | none | 80–135, 346–348 | 74 |
| `health_nav_characterization/health.ts` | part 1 | none | 157–342 | 229 |
| `health_nav_characterization/navigation.ts` | part 2 | `globalThis.__nav` in main | 350–362, 424–531 | 158 |
| `health_nav_characterization/csp.ts` | part 3 and the other origin | its server's `hits` | 137–155, 374–422 | 82 |
| `connection_baselines.ts` | the driver: children, statistics, reports | none | 1–66, 470–561 | 232 |
| `connection_baselines/traces.ts` | the boot's trace files | none | 68–89, 365–375 | 35 |
| `connection_baselines/quit_run.ts` | the busy page and main's load | `CpuSampler` | 91–258 | 206 |
| `connection_baselines/w1_open.ts` | the W1 record and its open | `RowWatch` and its tails, with `newLines` merged in | 260–468 | 226 |
| `window_host_isolation.ts` | claim, the plant's edit, `run`, `report` | none | 1–82, 136–167, 464–529 | 239 |
| `window_host_isolation/common.ts` | the bounds and trace readers | none | 83–114 | 36 |
| `window_host_isolation/windows.ts` | the windows, probes, editor load | `editorRuns`, `Win.samples` | 169–240 | 92 |
| `window_host_isolation/kill.ts` | a kill and what recovers | the `Kill` records; `run` asks it to close a range | 116–134, 242–323 | 130 |
| `window_host_isolation/findings.ts` | the traces against the claim | none | 325–462 | 212 |
| `daemon_events_parity.ts` | the claim, `startChrome`, `main` | none | 1–58, 555–588 | 122 |
| `daemon_events_parity/fake_window.ts` | the page's `window` and `location` | `portListeners`, `isElectron` through `outsideElectron(run)` | 59–89 | 35 |
| `daemon_events_parity/checks.ts` | the count of failed checks | `failures` | 50–57 | 10 |
| `daemon_events_parity/stub.ts` | the scripted routes and what the stub saw | `seen`, with `forget(via, route)` | 91–249 | 180 |
| `daemon_events_parity/observe.ts` | one client's run against one route | none | 251–358 | 141 |
| `daemon_events_parity/scenarios.ts` | the scenarios against the reference | none | 360–459 | 149 |
| `daemon_events_parity/host_scenarios.ts` | what only the host does | none | 461–553 | 112 |
| `file_service_parity.ts` | the claim, `runGroups`, `main` | none | 1–105, 2306–2353 | 236 (the header shrinks) |
| `file_service_parity/core.ts` | the checks, table, timings and current group | `failures`, `table`, `timings`, `currentGroup` | 106–154, 580–586, 2318–2322, 2341–2343 | 75 |
| `file_service_parity/fixture.ts` | the shared workspace | none | 156–195 | 43 |
| `file_service_parity/answerers.ts` | the daemon, the raw link, the window host's routing | none | 197–300, 635–693, 998–1014 | 228 |
| `file_service_parity/read_cases.ts` | the case engine four groups share | none | 735–747, 786–936 | 239 |
| `file_service_parity/group_watch.ts` | the watch cases | none | 302–633 | 428 |
| `file_service_parity/group_reads.ts` | the read cases | none | 695–733, 749–784, 938–996, 1016–1027 | 215 |
| `file_service_parity/group_listing.ts` | the listing cases | none | 1029–1180 | 218 |
| `file_service_parity/diff_fixtures.ts` | the diff repositories | none | 1182–1370 | 243 |
| `file_service_parity/group_diff.ts` | the diff cases and git failures | `process.env.PATH` during two cases | 1372–1521 | 215 |
| `file_service_parity/search_cases.ts` | the search workspace and its cases | none | 1525–1635 | 235 |
| `file_service_parity/group_search.ts` | the search runs, large bodies, cancel | none | 1637–1792, 1894–1904 | 219 |
| `file_service_parity/search_patterns.ts` | the generated-pattern comparison | none | 1793–1893 | 131 |
| `file_service_parity/write_cases.ts` | the write cases | none | 1954–2045 | 133 |
| `file_service_parity/write_side.ts` | the appender, the window host's side, the record reader | none | 2047–2168 | 173 |
| `file_service_parity/group_write.ts` | the write worlds, runs and failures | none | 1906–1953, 2170–2304 | 254 |

**The constraints.**
- **`__filename` and `__dirname`.**
  - `controls_load.ts` uses `__dirname` at 292, 724 and 731, and `__filename` at 672 (`runAt`).
  - `drawing_thread_free.ts` uses `__dirname` at 678.
  - `close_and_cancel.ts` uses `__dirname` at 92 and `__filename` at 601.
  - `signin_load.ts` uses `__dirname` at 60 and 550, and `__filename` at 487.
  - `fanout_and_polls.ts` uses `__dirname` at 513; `four_windows_load.ts` at 514; `health_nav_characterization.ts` at 69; `window_host_isolation.ts` at 61.
  - `connection_baselines.ts` uses `__filename` at 473, in `child`, which stays in the entry.
  - `file_service_parity.ts` uses `__dirname` at 1392, 1715, 1858 and 2159, for `uv run --project ../substrate`. Its modules sit one folder deeper and join one more `..`.
  - `gate_runner.ts`'s `runAt` takes the gate's file from its `Gate` record.
  - `planted_app.ts` computes the root one folder further up.
- **The plants' edit points** come from chains C and B, so card 5 runs after both.
- **Load order.** `daemon_events_parity.ts` sets `window` and `location` (67, 70) before `web/vm/daemon` is imported dynamically (568, 457). `fake_window.ts` is a static import of the entry and of `host_scenarios.ts`.
- **No re-exports.** Rule 5 of round 4 holds: no module keeps a name for another module's callers. Each card that moves a name out of `lib/window_load.ts` re-points every gate that imports it, in the same commit.
- **`hostEnd`** is written six times:
  - `search_worker_stall.ts` 44;
  - `daemon_fetch_parity.ts` 58;
  - `request_deadlines.ts` 56;
  - `daemon_events_parity.ts` 76;
  - `file_service_parity.ts` 227;
  - `fetch_json_parity.ts` 61.

**The cards, in order.** "Compared logs" means each gate is run once before its card and once after, at its smallest size, and the two logs are compared line by line with times and ids masked.
1. **The read**, checking the tables cell by cell.
2. **`Steps.record(verdict)` and `Steps.missed()`** (rewrite). The library's six pushes convert now, and each gate's pushes in its own card. `verdicts` becomes read-only once the last converts. Checks: `tsc -p harness`, compared logs for `gate:windows`.
3. **`lib/window_load.ts` into `lib/load/`** (moves), one or two modules per card in the table's order, each re-pointing its importers. Checks: `tsc -p harness`, `cycles`, `knip`, the moved-lines diff, compared logs for `gate:windows`.
4. **`lib/load/gate_runner.ts` and `pool_log.ts`** (rewrite), one gate per card: `controls_load`, `signin_load`, `close_and_cancel`, `fanout_and_polls`. Checks: compared logs for `gate:controls-load`, `gate:signin-load`, `gate:close-cancel`, `gate:fanout`; `dup`.
5. **`lib/planted_app.ts`** (rewrite), after chains B and C. Checks: `CLOSE_PLANT=abort npm run gate:close-cancel`, `NAV_PLANT=is-external` and `NAV_PLANT=health npm run gate:health-nav`, `HOST_PLANT=restart-all npm run gate:host-isolation`, each failing as its header says.
6. **`lib/load/prose.ts`** (move). Before it, the two copies give one string for seeds 1,000–1,003 and 50,000 at 250,000 characters. Gates: `gate:close-cancel`, `gate:language-load`.
7. **Each gate, in two cards:** its state rewrite (module `let`s into its state object, pushes into `record`), then its moves. Checks:
   - `controls_load` with `gate:controls-load`;
   - `drawing_thread_free` with `gate:drawing-free`;
   - `close_and_cancel` with `gate:close-cancel`;
   - `signin_load` with `gate:signin-load`;
   - `fanout_and_polls` with `gate:fanout`;
   - `four_windows_load` with `gate:windows`;
   - `health_nav_characterization` with `gate:health-nav`;
   - `connection_baselines` with `RUNS=1 BASELINES=quit-1w npm run gate:baselines`;
   - `window_host_isolation` with `gate:host-isolation`.
8. **`daemon_events_parity`**: its state rewrite, then its moves. Check: `test:daemon-events-parity`, the same PASS lines in the same order.
9. **`file_service_parity`**: its state rewrite (`core.ts`), then one group per card. Check: `test:file-parity`, 2,999 PASS and the same table.
10. **The defects.**
    - `plantHang`'s second relay (`window_load.ts` 978–1023), checked with `LOAD_PLANT_HANG=1`.
    - `fanout_and_polls.ts`'s exit 0. As read, it comes from a throw after the fan-out (`timeline.end` 495, `pollRates` 496, `reportTracker` 504), caught at 523–525 with no verdict pushed; a throw in `setUp` exits 1 or 2. The card adds the verdict, and a throw planted in `reportTracker`'s call shows the exit is not 0.
11. **`hostEnd` in one `harness/lib/node_port.ts`.** Checks: the six parity and host tests.
12. **The names, then the chain's end.**

**Names.**

| Kind | Old name | Full word |
|---|---|---|
| Common | `win` | `window` |
| | `wins` | `windows` |
| | `Win` | `WindowRecord` |
| | `bw` | `browserWindow` |
| | `no` | `windowNumber` |
| | `net` | `network` |
| | `rec`, `recs` | `record`, `records` |
| | `ev` | `event` |
| | `ctx`, `Ctx` | `context`, `Context` |
| | `err` | `error` |
| | `sid` | `sessionId` |
| | `t0` | `startedAt` |
| | `req`, `res` | `request`, `response` |
| | `conn`, `conns` | `connection`, `connections` |
| | `dir` | `folder` |
| | `rel` | `relativePath` |
| | `src` | `source` |
| | `ref` | `reference` |
| | `opts` | `options` |
| | `prev` | `previous` |
| | `fd` | `descriptor` |
| | `proc` | `process` |
| | `args` | named for whose arguments |
| Particular | `tk` | `tracker` |
| | `ws` | `workspace` |
| | `sock` | `socket` |
| | `up` | `booted` |
| | `fmt` | `formatNumber` |
| | `df`, `__df` | `drawSampler` |
| | `vf`, `__vf` | `viewSampler` |
| | `ch` | `character` |
| | `sw` | `switched` |
| | `Page_` | `PageSample` |
| | `rigRef` | `rigReference` |
| | `fn` | `phase`, or `run` |
| | `by` | `countsByRoute` |
| | `cfg` | `config` |
| | `mid` | `middle` |
| | `p90` | `ninetiethPercentile` |
| | `us`, `…Us` | `microseconds` |
| | `…Kb`, `…Mb` | `…Kilobytes`, `…Megabytes` |
| | `ctxParts` | `contextParts` |
| | `dups` | `duplicates` |
| | `svc` | `service` |
| | `dflt` | `defaultRetry` |
| | `net` (the `node:net` namespace) | `netModule` |

`W1` names the W1 gate and stays. Single letters are counted per file and renamed in that file's card.

**Not verified.**
- The lines at 100 columns: section 5 step 1 counts them.
- The names come from a scan that can miss destructured names and names in template strings; each names card reads its file.
- Line numbers in `files.ts` 592–607, 884–890 and 902–904, and in four gates, were read before a compaction of the fork's context and not read again. Each chain's first card reads them again.
- The direct pushes into `Steps.verdicts` in `write_rate.ts` and `window_load.ts` were counted and not all read.
- That the parity modules resolve `../substrate` one folder deeper rests on reading the code, not on a run.

## 5. Order of work

1. The checks: Prettier at 100 columns with the TypeScript reformatted in one commit (checked by `check_code_unchanged.py`, which compares compiled output), ruff's `E501`, `check_file_size.py` and `check_names.py`, each with its baseline. Then every file of this plan counted again at 100 columns.
2. The registry's "Code names" section for the daemon, the controller and the editor.
3. The amendments of section 3: the controller's (3.2), the editor's (3.3), then the daemon's (3.1). A file the count in step 1 finds over 500 lines is split within its area's amendment.
4. Chain E, then C, then B, then G, under section 4.
5. The defects:
   - the polls that outlive a closed pane;
   - `plantHang`'s second relay;
   - `fanout_and_polls.ts`'s exit 0 when a run throws before any step;
   - and, after chain A, Extract Function on `session_create`, `session_turn`, `session_patch` and `topology_run`.

## 6. How each card is checked

As round 4's section 5, with three changes:
- **A move** passes the moved-lines diff and the comment check.
- **A rewrite** passes the specs and gates it names, with a spec written first where none covered the code, and its diff is read in full.
- **Every card** passes the four new checks (format, `E501`, file size, names), and the canonical home registry gains its table's two columns for every module it touches.

At each area's end, the full chain-end list runs once.
