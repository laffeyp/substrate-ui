# substrate-ui refactor sequence and its effect on substrate

2026-12-07. The order of work that brings substrate-ui to the standard implementation set out in `RESEARCH-2026-12-02-substrate-ui-design-review.md`. The review holds the patterns, techniques and target forms. This document holds the code's present state, the work that remains, its order, the reason for each stage, its effect on substrate, and its effect on the gates and tests. The exact plan for a stage is written when that stage starts, from the code, by the method in `RESEARCH-2026-12-02-refactor-breakdown-workflow.md`. Counts and paths are from substrate-ui `main` at `e83fe401` and substrate `main` at `4cbac884`.

## The code today

**The kernel.** substrate is version 2.0.0, and its own refactor is finished. `substrate_boundary.py` is the one place a kernel name enters substrate-ui's Python; it imports public kernel modules only, and the kernel's `tests/substrate_ui_boundary_names.py` lists every name it uses (117 names, 42 paths), checked by `tests/test_substrate_ui_boundary_contract.py`. The kernel's `ToolResult` is a typed Struct (`call_id`, `tool`, `output`, `step`, `ok`, `error`, `origin`).

**The window's connections.** The page opens no connection. Its policy is `connect-src 'none'`, and lint forbids `fetch` and `EventSource` under `web/` outside the browser path of `web/vm/client.ts` and `web/vm/daemon.ts`. Each window has its own Electron utility process, `electron/window_host/`, which carries every request and stream the window makes to the daemon over `daemon.sock`, with a deadline on every request and cancellation when a pane or window closes. One shared utility process, `electron/service_host/`, holds the editor's file service. `web/vm/electron_client.ts` implements the window's client over the port, and the port's messages are typed (`web/vm/window_link.ts`). The vocabulary holds the hosts' tags (`WINDOW_HOST_STARTED`, `WINDOW_HOST_STOPPED`, `SERVICE_HOST_STARTED`, `SERVICE_HOST_STOPPED`, `PORT_OPENED`, `PORT_CLOSED`); main writes them to `main.jsonl`, and the hosts keep no trace file of their own.

**The file service.** Watch, read, lines, bytes, list, find, diff, search, replace and write answer from the service host. The watch is one `fs.watch` per workspace with a walk that skips `node_modules` and `bower_components`, reports `truncated`, and sends the changed paths. Search runs in a `worker_threads` Worker. It reads patterns in Python's `re` dialect, translated in `electron/service_host/py_regex.ts`, and hands back to the daemon the eight forms where JavaScript and Python differ. So the daemon's file routes and its 13 `_workspace_*` functions are still live code. `harness/file_service_parity.ts` compares the two services byte for byte.

**The server.** `server.py` is 7,724 lines. It holds the kernel's daemon and the app's backend: the daemon copy of the file service, CLI sign-in on a pty, model discovery, the records inspector, assays and the static page. Twelve functions run over 100 lines (`main` 291, `_session_create` 252, `do_GET` 232, `_session_patch` 210, `_session_turn` 208). Routing is written as two `if` chains plus `_AREA_RULES`; 24 `registry is None` checks guard a field that is always set. Bodies are checked by hand, and only three Structs appear in the module. The session list goes out under the key `live`, where the kernel's status is `running`. `_next_turn_index_from_record` reads the record raw and counts live messages, `/language` is single-flight, and record projections that read no payload read raw. These still read a whole record on a request thread: `_session_events` (attach with blobs resolved), `_session_interrupt`, `_topology_status`, `_record_summary`, `_resolve_attachments`, and `_api_record` for projections that read payloads. `_assay_report` is cached by modification time with no single-flight.

**The language view.** `language_view` recomputes from the whole record on each new record version. Records over 500,000 bytes compute in a child process (`language_child.py`), so the daemon's interpreter stays free, but the computation takes about 19 s on a 193,605-envelope record.

**Electron main.** `electron/main.ts` is 1,727 lines: the trace writer, the runtime checker, the server's supervision, the hosts' supervision, windows and IPC. It reads the server's port from a text line (`PORT_READBACK_RE`), checks every record it writes, and tails `server.jsonl` with synchronous reads. The window loads by `loadURL` from the daemon's static route. `electron/` and `web/` compile under `strict`, and ESLint runs `recommended-type-checked` on `web/`, `harness/` and `electron/` and the hooks rules on `web/`.

**The window.** `web/app/App.tsx` is 1,364 lines and computes every area's view, then publishes them into module stores. 16 modules under `web/app/state/` register stores on `globalThis`; product code under `web/` refers to `window.__vm` 96 times; `pane_registry.ts` keeps its back-compat proxies to the active pane, and `Dialogs.tsx` ends a session through `window.__vm` with no pane id. `web/vm/session_controller.ts` is 2,475 lines; its transcript fold fires `loadTopologyGraph`, `refreshTasks`, `refreshChildren` and the language refresh from inside its `switch`. The controller's per-frame work no longer grows with the record: no whole-record copy per frame, append-only arrays, a queue read index. `web/app/editor/Centre.tsx` is 1,186 lines and keeps one open file's state in module-level maps, with the save written in `writeBuffer`, `saveForSend` and the component; `shownEditor` appears 20 times under `web/app/`. The editor calls `daemonFetch` 18 times for file work, with no abort on unmount. A replace-all writes file by file from the renderer. Thinking frames fold into one row per turn and step as they land.

**Long lists.** The transcript's visible range comes from a Fenwick tree of row heights (`web/reveal/transcript/row_index.ts`), its first mount draws only the rows in view, and the stream lens draws only the rows in view. The side graph draws every row. Styles are inline objects; `hover.css` carries 16 `!important` rules. `AuthPromptCard` keys rows by a version bumped per chunk. `ToolText` caches 300 drawings by count, not bytes.

**Tests and gates.** `npm run golden-master` pins three records' streams. Characterization suites cover the file routes, the pty routes, the four re-read endpoints, the health probe and navigation filter, and the window trace of a scripted session. Load gates with budgets (many sessions with two editors, four windows, the language view under load, main under a signal flood, the drawing thread at 37,606 and 193,605 envelopes, one window host's crash) run in `gates:electron`. `gates:electron` is one `&&` chain, so the first red gate hides the rest. Axis A, `long_session_open` and `renderer_crash_recovery` are outside it; `resume_ended_session` runs on the default driver unless `SMOKE_DRIVER` is set; `renderer_crash_recovery` launches with the live roster. The pixel baseline covers 14 screens and no editor screen. `harness/measure_window.ts` fails on no number. Gates define `until` in 39 files and glob the record's segment files in 81. `handoff_live.ts` and `topologies_live.ts` read records through `python -c` strings that import `substrate.api`, which 2.0.0 deleted. `tests/conftest.py` sets one trace directory for the whole run. `tests/test_server.py` still holds the older import-boundary test. Four test files read the kernel's private `_turn_threading_locks`, `_queue_depths` or `_record_state`, and three pin kernel prompt text. No test confirms the bugs the review predicted.

**Code style.** 542 source files name a sprint, card or audit finding, 2,229 times. `esbuild.config.mjs` builds a file that does not exist. `scripts/relaunch.sh` kills by pattern with `kill -9`, and `scripts/sync-kernel.sh` rsyncs the kernel over the installed bundle. The package is still named `substrate-ui-e2e`.

## Running the refactor alongside other work

Each stage runs on a short branch merged to `main` when its checks pass, with a worktree pair when it changes both repositories. A stage that changes the kernel lands as a pair of commits tested together, the kernel first, and adds every name it puts in `substrate_boundary.py` to the kernel's names list in the same pair. Both `main`s move together. The refactor adds no mode and no feature.

## Ordering constraints

### The test seams before the moves

The gates reach `window.__vm`, write store internals, select by copy, inline style and glyph, and read the kernel's record format in 81 files. The Python tests call private server names. Every structural stage moves one of these. If a gate moves with the code in the same card, a red gate cannot say whether the code or the gate's rewrite broke. So stage 0 makes every gate run and report, and stage 1 moves the gates onto stable surfaces while the code is unchanged.

### Removal order for the user-facing faults

Three faults remain, in this order: whole-record reads on the daemon's request threads (stage 2), the language view's whole-record recompute (stage 3), and the dead air during a turn (stage 10). The second program inside the daemon goes in stage 11. The structural stages slot between them where a later stage depends on them: the server split before one job per process, so each area moves as a module; typed wire shapes before the moves, so each message moves with its type.

### Readers before writers

A change to what the record holds lands first in every reader that must accept both shapes (the window, the hosts, the gates' one reader), then in the kernel's writer. Old records keep their shape forever, so the reader of the old shape stays in one module.

### The port rule

A structural card changes nothing a user sees, carried bugs included (Architect, 2026-11-05). Each carried bug and each found bug is fixed in its own card, which names the spec or gate whose expectation it changes on purpose. Removing a surface is a product decision for the Architect and is listed as a question in stage 13.

### The installed app

`scripts/fetch-python-runtime.sh` builds the kernel wheel from `../substrate` and bundles it, so the installed app keeps its own copy until a new build is installed. A stage that adds or changes a process, or moves a route, runs the packaged checks.

## Checks at each stage

**Per card.** The targeted tests for the code changed, then at the card's close:

1. `uv run ruff check` and `uv run ruff format --check`
2. `python3 scripts/gen_kinds.py --check` and `npm run signals`
3. `npm run build`
4. `npm run test:unit`
5. `npx tsx harness/vm_smoke.ts`
6. `npm run test:py`
7. The gate runner's deterministic tier (from stage 0; until then `npm run gates:electron`)

A stage that changes the kernel also ends with the kernel's `scripts/ci_local.sh`.

**At a milestone.** The release path against a built bundle: packaged commands 8 to 16 and 17a, `long_session_open`, `test_esc_while_a_long_session_loads`, the load gates and the performance budgets from stage 0. The milestones are the ends of stages 3, 8 and 11.

## Stages

### 0. Safety net

**Reason.** Later stages claim to preserve behaviour. Today one red gate hides every gate after it, Axis A and `long_session_open` run nowhere per stage, the editor has no pixel baseline, and `measure_window.ts` fails on nothing.

**Work.**

- A gate manifest (each gate, its tier, its runner) and one runner that runs every gate and reports each outcome, listing today's gates in today's order. `gates:electron` calls the runner.
- `long_session_open` and the Axis A flows join the deterministic tier. `resume_ended_session` sets the deterministic driver, or moves to the live tier with its reason. `renderer_crash_recovery` drops its live roster.
- Header drift fixed in place: `editor_editing` (vim is not the default), `tool_output_raw` and `tool_output_text` (cards are not the default), `long_session_open`'s tolerance comment, `stream_reconnect` (it uses no real model), and the test docstrings the review lists.
- Budgets for the measurements that exist: `measure_window.ts`'s scenarios and `long_session_open`'s numbers become assertions with stated limits.
- The pixel capture list gains the editor's screens.
- The pytest trace directory becomes per test.
- The predicted bugs get confirming tests, written to pass on today's behaviour and named for the bug: the two-pane end-session, `BytesView`'s dropped pick, the inspector's find query, `ThinkingCard` across sessions, `NAME=value`, the failed-replace record, the workspace-list race.

**Effect on substrate.** None.

**Done when.** The runner reports every gate's outcome in one run with no early stop; `long_session_open` and Axis A run in the per-stage tier and pass; every predicted bug has a test that documents today's behaviour; the pixel baseline includes the editor's screens.

### 1. Test seams

**Reason.** Every structural stage after this one moves something the gates and tests reach into. Moving the gates onto stable surfaces now, with the code unchanged, means a later red gate means the code.

**Work.**

- **The seam.** `window.__substrateTest`, installed only under the test flag, with named verbs for each private write the gates make: expand tools, set scheme, plant chip, hold a turn. The gates that call `patch()`, write store internals, or set `controller.paneId` move to it, or to a scripted deterministic turn where the server can produce the state.
- **Test ids.** A `testIds` module of `data-*` constants that components and gates import, and gates moved off copy, inline style, `hover.css` classes, glyphs and positions onto them.
- **One palette.** A tokens module extracted from `web/app/derive/look.ts`, imported by the gates in place of their colour constants. This fixes `editor_selection_matches`, whose assertion is vacuous today, as its own card that plants an untinted mark first.
- **Independent oracles.** `language_lens_bars`, `language_lens_turns`, `language_lens_views`, `editor_markdown_links` and `pane_grid` get expected values written from the fixture they build, not from the product's own functions.
- **The record.** One record reader in `harness/shakeout/lib/` over a `substrate_boundary` CLI, used by every gate that reads a record. The `python -c` reads in `handoff_live.ts` and `topologies_live.ts` become boundary functions.
- **Shared helpers.** `until`, the git helper, the trace reader and the packaged-boot check move into `lib/`, with the multipane helpers `editor_two_panes.ts` copies.
- **Python tests.** The older import-boundary test in `test_server.py` is removed. Kernel-behaviour tests move to the kernel as consumer contract tests on the public surface: the registry's `boot_scan` and first-turn tests and the reads of `_turn_threading_locks`, `_queue_depths` and `_record_state`. UI tests stop pinning kernel prompt text and assert the structure the UI owns. The shared-trace tests read the per-test directory.

**Effect on substrate.** Paired. The kernel gains consumer contract tests for the registry behaviour above and for the tool and adapter output shapes the window's specs hand-write; a test seam for holding a session's turn lock; an attribution scan of its own files; and two boundary functions, or a small CLI, that print a record as JSONL and the handoff texts as JSON.

**Done when.** No gate reads `window.__vm`'s private fields, writes a store's internals, selects by copy, inline style, CSS class or glyph, or imports a product function as an oracle; no Python test in this repository imports a kernel private name; every gate and test passes on unchanged product code.

### 2. The server's read path

**Reason.** The daemon still reads whole records on request threads, which holds a thread for seconds on a long record and stalls every request behind it.

**Work.**

- `_session_events` attaches raw, redeems per frame every kind but `PromptComposed`, and ends on a `RunFinalised` at or before `since_seq`. It keeps the resumed-session case `test_server_session_sse.py` pins.
- `_session_interrupt` waits on the registry's knowledge of the running turn instead of reading the record.
- `_topology_status` reads the record's tail.
- `_api_record` and `_record_summary` read projections once per record version, under single-flight.
- `_resolve_attachments` finds one event by sequence number without a whole read.
- `_assay_report` is single-flight.

**Effect on substrate.** None.

**Done when.** On the 559 MB record the attach ships claim checks, not 500 M characters; no request handler reads a whole record; `test_server.py`, the interrupt, status and SSE tests, `stream_resume.ts` and `long_session_open` pass.

### 3. The language projection

**Reason.** The language view recomputes the whole record per version, 19 s on a 193,605-envelope record. Every read is a projection: the producer has the values when it writes, so the view folds what was written.

**Work.**

1. A vocabulary proposal adds `LanguageProfile.window` and the relation `window_lsm` keys.
2. The producer writes them.
3. `language_view` folds the frames the producer wrote, with an equality test against today's view on both reference records. The child process and `language_child.py` go when the fold passes.

`language_fetch_order.spec.ts` stays until the host folds the projection (stage 11).

**Effect on substrate.** Paired: the kernel's session vocabulary bump, `language_producer.py`, `language_view.py`. `language_lines` and the composed stream stay in the kernel CLI's export.

**Done when.** `/language` on the 559 MB record answers in under one second with lanes equal to today's. **Milestone 1**: the packaged checks pass.

### 4. The server split

**Reason.** The later stages move the server's areas one at a time: the wire types per area, then the app's services to the hosts. Each move is smaller if the area is already a module.

**Work.** Extract Module by area:

- `workspace_fs` (the `_workspace_*` functions and their helpers), for as long as the daemon keeps them
- `cli_adapters` (the catalogue as one frozen profile per CLI, with the name-branching functions moved onto it, and one Ollama probe)
- `records_api`
- the session handlers
- `routes`: one table of method, pattern, handler and area, replacing the two `if` chains and `_AREA_RULES`
- the handler template as a decorator
- `app`: a composition root with a required registry, the module-level state moved in, `topology_runs` and the shutdown outcome as records, the refusal `cause` as a stable id

`server` re-exports moved names until the tests import from their modules (Parallel Change). `electron-builder.config.js` and the packaged smoke read one list of Python modules.

**Effect on substrate.** None. `substrate_boundary.py` is unchanged.

**Done when.** `server.py` is the composition root and nothing else; no `registry is None` check remains; `tests/conftest.py`'s restore list covers no module-level mutable name the code still has; every Python test passes importing from the new modules; `test_server_signals.py`'s route table passes against the router's table.

### 5. Typed wire

**Reason.** The window port's messages are typed; the HTTP bodies and responses behind them are not. A typed message moves with its type into stage 11's moves; an untyped one carries its drift.

**Work.**

- One msgspec Struct per request body and per response, in the area modules. The hand validation goes by Parallel Change: Struct and hand checks agree under the tests, then the checks go.
- PATCH by JSON Merge Patch over one `PatchSession` Struct. The `_PATCHABLE`/`_NOT_YET` twins and `test_session_patch_fields_parity_162.py` go, and `/think` becomes one request.
- One manifest-to-wire mapping and one error envelope.
- The status bucket `running` on the wire in place of `live` (Parallel Change).
- The JSON Schema exported and `gen_kinds.py` rendering TypeScript types and decoders.
- `fetchJson` in both clients (`client.ts`, `electron_client.ts`) decoding, with a typed failure on mismatch.
- A typed `fileApi` client in the window that the editor's 18 `daemonFetch` sites call, with abort on unmount.
- The two multi-file writes the renderer drives (search-and-replace, save-before-send) become one operation each, writing one record of the batch (Unit of Work).

**Effect on substrate.** None in the kernel's code. The wire's session status is the kernel's `SessionStatus` value.

**Done when.** No route validates a body by hand; no response is a dict literal; the window has no hand-written wire interface and no unchecked cast of parsed JSON; no editor module calls `daemonFetch` for a file; a gate renames one response field in a planted build and sees a typed failure.

### 6. Generated tables

**Reason.** The retyped closed sets are the drift the review counts most often. The generator exists; each set is one more render step and one stale check.

**Work.**

- **The command table.** One table generates the menu template, the preload's channels, the keymap's dispatch, `ShellCommand`, `reveal.ts`'s command list and the settings key list.
- **Enums the server owns.** One `StrEnum` each for workspace shape and for encoding (with codec and label), generated into TypeScript; the translation tables go.
- **The vocabulary's value types.** A typed proposal of kind restructure: named value types, fields referencing them, `gen_signals.py` reading structures. The twin enums become one each.
- **The checker.** A vocabulary proposal splits `S8`'s two clauses into two ids and rewrites T4 over the batch tags. The checker's rule ids and pairings, `invariants.spec.ts`'s tags and `read_trace.py`'s pairs come from the vocabulary.
- **One name per state.** The column mode gets one enum; the picker groups get ids in place of the `"cli agents"` label; `App.tsx` compares `Signal.RUN_STARTED`, not a string; synthetic transcript rows carry `source: "local"` and stop forging sequence numbers from `Date.now()`.
- **Lint.** The literal ban extends to every generated set, in `web/` and `harness/`.
- **Constants shared across languages.** One generated constants file for the clocks `test_quit_clocks_519.py` regex-reads.

**Effect on substrate.** Paired for the kernel-owned sets: the kernel exports the tool catalog (name, origin, role, path key, body keys) and kind categories, and `gen_kinds.py` renders them. The seven tool-name tables and the window's three kind sets go.

**Done when.** No closed set the review lists is retyped by hand in either language; the checker's rule ids are generated; a planted rename of one tag fails `tsc` or the stale check in every place it appears.

### 7. Typed facts on the record

**Reason.** The window parses back from text facts the producer had: the `bash` result, truncation, a delegate's child record, arguments, `read_file`'s numbering, grep's matches, an edit's before and after, failures, attachments. Each parser breaks when the kernel changes its text.

**Work.** Readers first:

1. The window, the gates' one reader and the hosts' folds accept the typed fields and the text.
2. The kernel writes `ToolResult` fields (`exit`, `stdout`, `stderr`, `truncated` with byte counts, `child_root`, `paths`), `edit_file`'s before and after, `ErrorInfo` on every failure (type, message, closed-enum reason, attempts, status), and `by_reference` with `reason` on each attachment.
3. Arguments stay structured on the transcript row.
4. Other products' argument shapes are normalised in the kernel's CLI adapters.
5. Removed: `summariseModelError`'s regexes, `splitArg`, `shellResult`, the inspector's edit replay and LCS authorship, the attachment-prefix protocol, its parity test, and the model-facing sentence copies, rendered by one function from fields and pinned once per reason.

Old records keep their text. Their reader is one legacy module.

**Effect on substrate.** Paired, and the largest effect of any stage: typed proposals to the kernel's vocabulary for each field, with version bumps and deprecation entries; the kernel's `ToolResult` Struct, failure records, `UserMessage` attachments and CLI adapters change.

**Done when.** The window parses no tool output, exception text or attachment phrase on a record written after the bump; `inspector.spec.ts`, `follow.spec.ts` and `activity_files.spec.ts` run on fixtures the kernel's contract test also replays.

### 8. The hosts finished

**Reason.** The hosts carry every connection, but main still checks every record on its own thread and tails `server.jsonl` with synchronous reads, the server's handshake is a regex over prose, the harness still runs a second client, and the gates that prove the process model do not yet count the hosts.

**Work.**

- The server's handshake to main and the hosts' to main as one JSON line or `parentPort` messages.
- The runtime checker's server-trace pairings move off main's synchronous path into a host or a checker process.
- The harness's `NodeSubstrateClient` and its stream semantics are retired: the controller's Node tests feed the fold envelopes.
- `stream_resume.ts` gains its successor over the port.
- `fault_signals.ts` plants a utility-process crash.
- `trace_files.ts` covers the hosts' records.
- `trace_inherit.ts` checks every spawned job.
- `lifecycle_gates` and the packaged smoke count the hosts in "none left after quit".
- `test_quit_clocks_519.py`'s ordering gains the hosts' clock.
- `two_installs.ts` checks the hosts keep the install's identity paths.
- The orphan rule and its test apply to the hosts.

**Effect on substrate.** None.

**Done when.** Main reads no file on the path that handles input; no regex reads a control line; no gate or flow uses `NodeSubstrateClient`; every gate listed above covers the hosts. **Milestone 2**: the packaged checks pass.

### 9. Window state ownership

**Reason.** The window's state lives in four global mechanisms, focus is held twice, actions land on an implicit pane, and the editor's model is module globals. The seam from stage 1 lets this move without touching the gates.

**Work.**

- **Composition root.** `WindowServices` built in `reveal.ts` and passed by context. The `globalThis` store keys and `window.__vm` go from product code; the harness handle stays behind the test flag. The `__vmTape`, `__noTranscriptWindowing` and `__substrateCodeParses` globals are replaced by trace records or the seam.
- **Focus and actions.** One owner of focus; the registry's proxies removed after every caller names its pane. The end-session dialog's fix is its own card.
- **App's views.** Each area computes its own view through a selector; `publish` and the view stores go; presentation leaves the view models.
- **The editor.** A model per pane (`Buffer`, groups as a map), `editor/commands.ts`, one save, vim's `:w` and the cut buffer per view, `shownEditor` renamed away. The `BytesView` and inspector-find fixes are their own cards.
- **The controller.** The fold as a pure reducer with an effects step, shared with the hosts; `resetSession()`; rosters in one app-level store; the slash table built once; the double update path made one.
- **Injected hooks and keys.** Hooks injected through services; owner-less UI state keyed by session (the `ThinkingCard` fix is its own card).

**Effect on substrate.** None.

**Done when.** No product module reads `window.__vm` or a `globalThis` store key; `App.tsx` computes no area's view; no module-level `let` holds per-pane state; the six private-cast specs test the reducer through its public input; the 13 Node gates pass against the extracted fold.

### 10. The live path

**Reason.** During a turn the window shows nothing between the message and the reply.

**Work.**

- The running step is drawn: one row per running producer, from frames already on the record.
- Admission is a frame: `TURN_QUEUED` with the position, through the window vocabulary. The turn POST answers at admission, by Parallel Change, and callers that waited for the end move to the stream.

Reply text does not stream token by token: the Architect ruled on 2026-11-23 that a topology's unit is the finished turn and its record.

**Effect on substrate.** None. `TURN_QUEUED` is the window's vocabulary; the server writes it.

**Done when.** A running producer has a transcript row; a message typed mid-turn draws its queued state at admission; T6 accounts for the queued state; the turn POST returns at admission.

### 11. One job per process

**Reason.** The daemon keeps the kernel's work; the app's own services belong to the hosts. Today the daemon still holds the file service's second copy, CLI sign-in and model discovery, the window's pollers, and the static page, and the window still derives its folds on the drawing thread.

**Work.**

- **The file service whole in the service host.** Search and replace take one regex dialect, the service host's, with no form handed to the daemon; every refusal and fault answers from the service host. The daemon's file routes and its `_workspace_*` functions are deleted, with `file_service_parity.ts` replaced by the service's own characterization tests ported from the Python tests' fixtures and expected outputs.
- **CLI sign-in and discovery.** Moved to the service host: the pty, its stream and stdin, the version probes and the model lists.
- **The pollers and the folds.** Tasks, runs, children, topology graph and language folded in the hosts from frames already on the record, with the transcript reducer from stage 9; `language_fetch_order.spec.ts` goes.
- **The static page.** The window loads by `loadFile`, and the health poll stops depending on the static route.
- **The by-path stream.** Folded into the session stream.
- **The deletions.** Each enters stage 13's question list before it is made.

`demo_topologies.py` can go only after the read-API tests in `test_server.py` take their fixtures from the kernel's bundled records or committed fixtures.

**Effect on substrate.** None in code. The kernel's CLI uses the daemon's session routes, which stay.

**Done when.** `server.py` serves four route families: sessions, one record stream, topologies and applications, MCP; no file route remains in the daemon; no editor gate issues a daemon request for a file; the renderer holds no timer that polls the daemon; `App` holds one cache. **Milestone 3**: the packaged checks pass.

### 12. Presentation and long lists

**Reason.** Inline styles force `!important` hovers and a selector on React's style serialisation, and the palette is retyped in dozens of places. The side graph draws every row.

**Work.**

- **Styles.** Tokens generated as CSS custom properties; a stylesheet per area through CSS Modules, moved component by component under the pixel baseline at zero changed pixels; hover and drag regions by class; `Segmented` extracted.
- **Long lists.** `useVirtualRows` extracted from `LinesView`, `BytesView` and the stream lens's `windowOf`, and used in the side graph, measured against stage 0's budgets.
- **Smaller costs.** `AuthPromptCard`'s row keys stop forcing remounts; `ToolText`'s cache is bounded by bytes.
- **Branches.** `ToolCard`'s presentations become one body per view.
- **`markdown.ts`.** Characterized against the CommonMark and GFM spec examples within its stated scope, or replaced by a conformant parser as a recorded dependency decision. One renderer for its blocks.
- **`ansi.ts`.** Its scope stated in the UI, or replaced by a complete emulator as a recorded dependency decision.

**Effect on substrate.** None.

**Done when.** The pixel baseline shows zero changed pixels; no hex literal appears outside the tokens source; the side graph on `long_session_open`'s record meets its budget.

### 13. Carried bugs, decisions, and code style

**Reason.** The port rule held every carried bug through the structural stages, and the found bugs have confirming tests from stage 0. Code style comes last because the earlier stages delete most of what it would touch.

**Work.**

- Each found bug is fixed in its own card. The card turns its stage-0 test from documenting the bug to asserting the fix.
- Each carried bug is fixed in its own card that changes its named spec or gate.
- History comments go; compatibility code for callers in this repository goes; `esbuild.config.mjs` goes.
- `relaunch.sh` kills only the pids it started. `sync-kernel.sh` writes a marker the app reports, or stops writing into a signed bundle.

**Questions for the Architect.** Each item removes a surface or changes the product, which the 2026-11-05 ruling reserves; each card waits on its answer and nothing else does.

- The Studio: delete it, or replace it with the topology viewer.
- The export dialog: delete it.
- The assay page: wire it to `/api/assays` through `loadAssays`, or delete it with the methods, the two signals and the spec.
- First run's fixed session id and folder: draw the user's own.
- The `substrate/<pane>` branch line: delete it.
- The delegate card's descend control: wire it to `attachRecordRoot`, or delete it.
- `/api/agent`: delete it with its tests and its area value.
- The `interrupted` session status: delete it.
- `demo_topologies.py`: delete it.
- The package name `substrate-ui-e2e`, which moves the development user-data folder: rename it.

**Effect on substrate.** None.

**Done when.** No comment names a sprint, card or audit finding; every found bug's test asserts the fix; every question above has an answer recorded on the BLACKBOARD, and the cards that follow from the answers are closed.

## Stages that can overlap

Stages 0 and 1 run first and in order. Stages 2 and 3 need nothing from each other and can run beside stages 4 to 6. Stage 4 precedes 5 and 11. Stage 6's window-only parts can run beside stage 5. Stage 7 needs nothing beyond stage 1. Stage 8 can run beside stages 2 to 7. Stage 9 needs 1; stage 10 can overlap it. Stage 11 needs 4, 5 and 9. Stage 12 can start after 9. Stage 13's bug cards can run at any time after stage 1 once their area has finished moving; its questions can be asked now.
