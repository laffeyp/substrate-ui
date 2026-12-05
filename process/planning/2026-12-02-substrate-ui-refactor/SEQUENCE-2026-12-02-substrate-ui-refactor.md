# substrate-ui refactor sequence and its effect on substrate

2026-12-02. The order of work that turns the code described in `RESEARCH-2026-12-02-substrate-ui-design-review.md` into the standard implementation that review ends with. The review holds the patterns, techniques and target forms. This document holds the order, the reason for it, what each stage does to substrate, and what each stage does to the gates and tests. It merges the five stages of `../2026-11-30-connection-architecture/TARGET-2026-12-02-connection-architecture-r3.md` § 5 with the findings of the review. The exact plan for a stage is written when that stage starts, from the code, by the method in `RESEARCH-2026-12-02-refactor-breakdown-workflow.md`.

## Running the refactor alongside other work

### Current activity in the two repositories

substrate-ui's last cards are 550 to 554a (the language kill switch, the `/think` switch, the thinking frames and the Ollama streaming read); 554b was reverted on 2026-11-30. The editor's other modes wait on the Claude Design SDD process (Architect, 2026-11-09); this refactor adds no mode and no feature.

The kernel's own refactor finished its stage 8 (tools and ambient state) on 2026-12-02, card 448. Its stages 9 to 13 remain: composition, reading the record, builder removal, module organization, code style. Three of them reach substrate-ui, as the kernel's sequence states:

- Stage 10 keeps `read_record` and the inspection functions available through `substrate_boundary.py`.
- Stage 11 changes `scripts/gen_kinds.py`, `demo_topologies.py`, `gen_demo_records.py`, `harness/shakeout/fixtures/write_session_shapes.py` and one Studio string.
- Stage 12 changes every import path in `substrate_boundary.py`, the Python held in strings in `handoff_live.ts`, `topologies_live.ts` and `scripts/fetch-python-runtime.sh`, and the allow-list in `tests/test_server.py`.

### Branching

The kernel's sequence chose one short branch per stage, merged to `main` when its checks pass, with a worktree pair when a stage changes both repositories. The same holds here. Every stage of this sequence keeps substrate-ui's `main` working with the kernel's `main`. A stage that changes the kernel lands as a pair of commits tested together in the worktree pair, as the kernel's sequence sets out. `substrate_boundary.py` (kernel stage 0, card 543) is the one place a kernel name enters substrate-ui's Python. `tests/test_substrate_import_boundary.py` enforces it.

### How the two refactors interleave

This sequence's stage 1 moves the two live gates' `python -c` reads into `substrate_boundary.py` and removes the older allow-list test, which shrinks the kernel's stage 12 by three of the files it lists. This sequence's stage 11 deletes `demo_topologies.py` once the read-API tests take their fixtures elsewhere (see that stage), which removes a file from the kernel's stage 11. Either order works. A stage here that touches the same kernel module as a running kernel stage waits for that kernel stage to merge, so each kernel file has one refactor in flight.

## Ordering constraints

### The test seams before the moves

The gates reach `window.__vm` 361 times, write four stores' internals, select by copy, inline style and glyph, and read the kernel's record format five ways. The Python tests call 45 private server names. Every structural stage moves one of these. If the gates move with the code in the same card, a red gate cannot say whether the code or the gate's rewrite broke. So the seams come first: stage 0 makes the existing gates run and report, and stage 1 moves them onto stable surfaces while the code is unchanged.

### Removal order for the user-facing faults

The connection design orders its stages by what each removes: the server-side convoy, the minutes-long language read, the client-side queue, the dead air during a turn, the second program inside the daemon. That order stands. The review's structural stages slot between them where a later connection stage depends on them: typed wire shapes before the transport, so the port protocol is typed from its first message; the server split before one job per process, so each area moves as a module.

### Readers before writers

A change to what the record holds lands first in every reader that must accept both shapes (the window, the record host, the gates' one reader), then in the kernel's writer. Old records keep their shape forever (hard rule 12), so the reader of the old shape stays in one module.

### The port rule

A structural card changes nothing a user sees, carried bugs included (Architect, 2026-11-05). Each carried bug and each found bug is fixed in its own card, which names the spec or gate whose expectation it changes on purpose. Removing a surface (the Studio, the export dialog, the assay page, `/api/agent`) is a product decision for the Architect and is listed as a question in stage 13, not taken inside a port.

### The installed app

`scripts/fetch-python-runtime.sh` builds the kernel wheel from `../substrate` and bundles it, so the installed app keeps its own copy until a new build is installed. A stage that adds a process (the record host) or moves a route changes what the packaged smoke, the lifecycle gates and `two_installs` must check; those stages run the packaged checks.

## Checks at each stage

**Per card.** The targeted tests for the code changed, then the per-stage commands at the card's close:

1. `uv run ruff check` and `uv run ruff format --check`
2. `python3 scripts/gen_kinds.py --check` and `npm run signals`
3. `npm run build` (which type-checks `harness/`)
4. `npm run test:unit`
5. `npx tsx harness/vm_smoke.ts`
6. `npm run test:py`
7. The gate runner's deterministic tier (from stage 0; until then `npm run gates:electron`)

A stage that changes the kernel also ends with the kernel's `scripts/ci_local.sh`.

**At a milestone.** The release path against a built bundle: `scripts/release.sh`'s gates (`packaged_app_smoke`, Axes A, B and C, `lifecycle_gates`, `transcript_follow`, `tasks_gate`, `resume_ended_session`, the signature check and the leak check), `long_session_open`, `test_esc_while_a_long_session_loads`, and the performance budgets from stage 0. The milestones are the ends of stages 3, 8 and 11.

## Stages

### 0. Safety net

**Reason.** Later stages claim to preserve behaviour, and today one red gate hides every gate after it, eight gates run nowhere, and no performance number fails anything.

**Work.**

- A gate manifest (each gate, its tier, its runner) and one runner that runs every gate and reports each outcome, listing today's 144 in today's order. `gates:electron` calls the runner.
- `long_session_open` and the Axis A flows join the deterministic tier. `resume_ended_session` sets the deterministic driver, or moves to the live tier with its reason. `renderer_crash_recovery` drops its unneeded live roster.
- Header drift fixed in place: the five gates, `long_session_open`'s tolerance comment, the test docstrings of the review's code-style section.
- Budgets for the measurements that exist: `measure_window.ts`'s scenarios and `long_session_open`'s numbers become assertions with stated limits.
- The pixel capture list gains the editor's screens.
- The pytest trace directory becomes per test.
- The bugs the review predicts get their confirming tests, written to pass on today's behaviour and named for the bug. These are Characterization tests; the fixes come later. The predicted bugs: the two-pane end-session, `BytesView`'s dropped pick, the inspector's find query, `ThinkingCard` across sessions, `NAME=value`, the failed-replace record, the workspace-list race.

**Effect on substrate.** None.

**Done when.** The runner reports every gate's outcome in one run with no early stop; `long_session_open` and Axis A run in the per-stage tier and pass; every predicted bug has a test that documents today's behaviour; the pixel baseline includes the editor's screens.

### 1. Test seams

**Reason.** Every structural stage after this one moves something the gates and tests reach into. Moving the gates onto stable surfaces now, with the code unchanged, means a later red gate means the code.

**Work.**

- **The seam.** `window.__substrateTest`, installed only under the test flag, with named verbs for each private write the gates make: expand tools, set scheme, plant chip, hold a turn. The gates that call `patch()`, write store internals, or set `controller.paneId` move to it, or to a scripted deterministic turn where the server can produce the state.
- **Test ids.** A `testIds` module of `data-*` constants that components and gates import, and gates moved off copy, inline style, `hover.css` classes, glyphs and positions onto them.
- **One palette.** A tokens module extracted from `look.ts`, imported by the gates in place of their seven colour constants. This fixes `editor_selection_matches`, whose assertion is vacuous today, as its own card that plants an untinted mark first.
- **Independent oracles.** The five gates that compute expectations with product functions get values written from the fixture they build.
- **The record.** One record reader in `harness/shakeout/lib/` over a `substrate_boundary` CLI. The two live gates' `python -c` reads become boundary functions.
- **Shared helpers.** `until`, the git helper, the trace reader and the packaged-boot check move into `lib/`, together with the multipane helpers `editor_two_panes.ts` copies.
- **Python tests.** The older import-boundary test is removed. Kernel-behaviour tests move to the kernel as consumer contract tests on the public surface: the registry's `boot_scan` and first-turn tests, the private `_turn_threading_locks` and `_queue_depths` reads, the attribution scan of kernel files. UI tests stop pinning kernel prompt text and assert the structure the UI owns. The shared-trace tests read the per-test directory.

**Effect on substrate.** Paired. The kernel gains:

- Consumer contract tests: the registry behaviour above, and the tool and adapter output shapes the window's specs hand-write.
- A test seam for holding a session's turn lock, replacing UI reads of `_turn_threading_locks`.
- The attribution scan of its own files.
- Two boundary functions or a small CLI that prints a record as JSONL and the handoff texts as JSON.

The kernel's stage 12 loses three files from its list.

**Done when.** No gate reads `window.__vm`'s private fields, writes a store's internals, selects by copy, inline style, CSS class or glyph, or imports a product function as an oracle; no Python test in this repository imports a kernel private name; every gate and test passes on unchanged product code.

### 2. The server's read path

**Reason.** The connection design's stage 1: it ends the server-side convoy and needs nothing. The review adds six whole-record reads beyond the design's four.

**Work.** As the design states:

- `_next_turn_index_from_record` reads without redeeming blobs.
- `_session_events` attaches raw, redeems per frame every kind but `PromptComposed`, and ends on a `RunFinalised` at or before `since_seq`. It keeps the resumed-session case `test_server_session_sse.py` pins.
- `_workspace_snapshot` excludes generated folders, and the watch's `truncated` reaches the tree.
- `_session_language` is single-flight.

Added from the review:

- `_session_interrupt` waits on the registry's knowledge of the running turn instead of polling the whole record.
- `_topology_status` reads the record's tail.
- `_api_record` and `_record_summary` read projections once per record version, under single-flight.
- `_resolve_attachments` finds one event by sequence number without a whole read.
- `_assay_report` is single-flight.
- The watch event names the changed paths, so the tree re-reads only their folders.

**Effect on substrate.** Paired for one function: `session_registry._next_turn_index_from_record` reads with `resolve_blobs=False`, with its test that a blobbed `UserMessage` reads as no turn index. The rest is substrate-ui's.

**Done when.** On the 559 MB record the attach ships claim checks, not 500 M characters; the turn POST's scan reads raw; no request handler reads a whole record; `test_server.py`, the interrupt, status and SSE tests, `stream_resume.ts` and `long_session_open` pass.

### 3. The language projection

**Reason.** The connection design's stage 2: the last read that costs minutes after stage 2. Needs nothing from later stages.

**Work.** As `../2026-11-30-connection-architecture/TARGET-2026-12-02-connection-architecture-language-stage.md` § 5:

1. A vocabulary proposal adds `LanguageProfile.window` and the relation `window_lsm` keys.
2. The producer writes them.
3. `language_view` folds the frames the producer wrote, with an equality test against today's view on both records.

The window's `language_fetch_order.spec.ts` stays until the host folds the projection (stage 11).

**Effect on substrate.** Paired: the kernel's session vocabulary bump, `language_producer.py`, `language_view.py`. `language_lines` and the composed stream stay in the kernel CLI's export.

**Done when.** `/language` on the 559 MB record answers in under one second with lanes equal to today's. **Milestone 1** (the server-side convoy gone): the packaged checks pass.

### 4. The server split

**Reason.** The later stages move the server's areas one at a time: the wire types per area, then the app's services to the host. Each move is smaller if the area is already a module. The workspace service is already tested as a library.

**Work.** Extract Module by area:

- `workspace_fs` (the eleven `_workspace_*` functions and their helpers)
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

**Reason.** The transport (stage 8) carries the same messages over a port, and one job per process (stage 11) moves routes to the host. A typed message moves with its type; an untyped one carries its drift into the new process.

**Work.**

- One msgspec Struct per request body and per response, in the area modules. The hand validation goes by Parallel Change: Struct and hand checks agree under the tests, then the checks go.
- PATCH by JSON Merge Patch over one `PatchSession` Struct. The `_PATCHABLE`/`_NOT_YET` twins and `test_session_patch_fields_parity_162.py` go, and `/think` becomes one request.
- One manifest-to-wire mapping and one error envelope.
- The status bucket `running` on the wire in place of `live` (Parallel Change).
- The JSON Schema exported and `gen_kinds.py` rendering TypeScript types and decoders.
- `SubstrateClient.fetchJson` decoding, with a typed failure on mismatch.
- A typed `fileApi` client in the window that the editor's nine direct `fetch` sites call, with abort on unmount. This is the abstraction for stage 11's move of the file service.
- The two multi-file writes the renderer drives (search-and-replace, save-before-send) become one server operation each, writing one record of the batch (Unit of Work).

**Effect on substrate.** None in the kernel's code. The wire's session status is the kernel's `SessionStatus` value.

**Done when.** No route validates a body by hand; no response is a dict literal; the window has no hand-written wire interface and no unchecked cast of parsed JSON; no component calls `fetch` for the file API; a gate renames one response field in a planted build and sees a typed failure.

### 6. Generated tables

**Reason.** The retyped closed sets are the drift the review counts most often. The generator exists; each set is one more render step and one stale check.

**Work.**

- **The command table.** One table generates the menu template, the preload's channels, the keymap's dispatch, `ShellCommand`, `reveal.ts`'s command list and the settings key list.
- **Enums the server owns.** One `StrEnum` each for workspace shape and for encoding (with codec and label), generated into TypeScript; the translation tables go.
- **The vocabulary's value types.** A typed proposal of kind restructure: named value types, fields referencing them, `gen_signals.py` reading structures. The twin enums become one each.
- **The checker.** A vocabulary proposal splits `S8`'s two clauses into two ids and rewrites T4 over the batch tags. The checker's rule ids and pairings, `invariants.spec.ts`'s tags and `read_trace.py`'s pairs come from the vocabulary.
- **One name per state.** The column mode gets one enum (a rename proposal on one side); the picker groups get ids; synthetic transcript rows carry `source: "local"` and stop forging sequence numbers.
- **Lint.** The ESLint literal ban extends to every generated set and covers `harness/`.
- **Constants shared across languages.** One generated constants file for the clocks `test_quit_clocks_519.py` regex-reads.

**Effect on substrate.** Paired for the kernel-owned sets: the kernel exports the tool catalog (name, origin, role, path key, body keys) and kind categories, and `gen_kinds.py` renders them. The kernel's stage 8 gave every tool an argument Struct, so name and schema exist; role and category are additions to the kernel's typed vocabulary. The seven tool-name tables and the window's three kind sets go.

**Done when.** No closed set the review lists is retyped by hand in either language; the checker's rule ids are generated; a planted rename of one tag fails `tsc` or the stale check in every place it appears.

### 7. Typed facts on the record

**Reason.** The window parses back from text facts the producer had: the `bash` result, truncation, a delegate's child record, arguments, `read_file`'s numbering, grep's matches, an edit's before and after, failures, attachments. Each parser breaks when the kernel changes its text.

**Work.** Readers first:

1. The window, the gates' one reader and the record host's folds (once it exists) accept the typed fields and the text.
2. The kernel writes `ToolResult` fields (`exit`, `stdout`, `stderr`, `truncated` with byte counts, `child_root`, `paths`), `edit_file`'s before and after, `ErrorInfo` on every failure (the kernel review's design: type, message, closed-enum reason, attempts, status), and `by_reference` with `reason` on each attachment.
3. Arguments stay structured on the transcript row.
4. Other products' argument shapes are normalised in the kernel's CLI adapters.
5. Removed: `summariseModelError`'s regexes, `splitArg`, `shellResult`, the inspector's edit replay and LCS authorship (it reads before and after), the attachment-prefix protocol, its parity test, and the model-facing sentence copies, rendered by one function from fields and pinned once per reason.

Old records keep their text. Their reader is one legacy module.

**Effect on substrate.** Paired, and the largest effect of any stage. Typed proposals to the kernel's vocabulary for each field, with version bumps and deprecation entries. The kernel's `ToolResult`, failure records, `UserMessage` attachments and CLI adapters change. This stage runs after the kernel's stage 10 (reading the record) merges, so the fields arrive on typed events; if the kernel's stage 10 is not yet started, the fields land as dict payload fields and convert with stage 10.

**Done when.** The window parses no tool output, exception text or attachment phrase on a record written after the bump; `inspector.spec.ts`, `follow.spec.ts` and `activity_files.spec.ts` run on fixtures the kernel's contract test also replays.

### 8. The transport

**Reason.** The connection design's stage 3: it ends the client-side queue. Needs stage 2's stream fixes and stage 5's typed messages.

**Work.** As the design and the research round 2 § 5:

- The record host as a utility process holding every long-lived connection, with a `MessagePort` per pane, an `ElectronSubstrateClient`, the preload relay, and the watch and terminal channels.
- The host's vocabulary (`RECORD_HOST_STARTED`, `RECORD_PORT_OPENED`, `RECORD_PORT_CLOSED`) ratified.

Added from the review:

- The server's handshake to main and the host's to main as one JSON line or `parentPort` messages.
- The runtime checker's server-trace pairings move off main's synchronous path into the host or a checker process.
- The harness's `NodeSubstrateClient` and its stream semantics are retired: the controller's Node tests feed the fold envelopes.
- `stream_resume.ts` gains its successor over the port.
- `fault_signals.ts` plants a utility-process crash.
- `trace_files.ts` covers the host's trace file.
- `trace_inherit.ts` checks every spawned job.
- `lifecycle_gates` and the packaged smoke count the host in "none left after quit".
- `test_quit_clocks_519.py`'s ordering gains the host's clock.
- `two_installs.ts` checks the host keeps the install's identity paths.
- The orphan rule and its test apply to the host.

**Effect on substrate.** None. The kernel CLI's daemon client and the server's SSE routes are unchanged; they serve the host, the harness and `curl`.

**Done when.** No `EventSource` remains under `web/`; the controller's stream signals fire at the same points; the per-stage tier and `long_session_open` pass through the host. **Milestone 2**: the packaged checks pass.

### 9. Window state ownership

**Reason.** The window's state lives in four global mechanisms, focus is held twice, actions land on an implicit pane, and the editor's model is module globals. The seam from stage 1 lets this move without touching the gates.

**Work.**

- **Composition root.** `WindowServices` built in `reveal.ts` and passed by context. The `globalThis` store keys and `window.__vm` go from product code; the harness handle stays behind the test flag. The `__vmTape`, `__noTranscriptWindowing` and `__substrateCodeParses` globals are replaced by trace records or the seam.
- **Focus and actions.** One owner of focus; the registry's 22 proxies removed after every caller names its pane. The end-session dialog's fix is its own card.
- **App's views.** Each area computes its own view through a selector; `publish` and the view stores go; presentation leaves the view models.
- **The editor.** A model per pane (`Buffer`, groups as a map), `editor/commands.ts`, one save, vim's `:w` and the cut buffer per view, `shownEditor` renamed away. The `BytesView` and inspector-find fixes are their own cards.
- **The controller.** The fold as a pure reducer with an effects step, `resetSession()`, rosters in one app-level store, the slash table built once, the double update path made one.
- **Injected hooks and keys.** Hooks injected through services; owner-less UI state keyed by session (the `ThinkingCard` fix is its own card).

**Effect on substrate.** None.

**Done when.** No product module reads `window.__vm` or a `globalThis` store key; `App.tsx` computes no area's view; no module-level `let` holds per-pane state; the six private-cast specs test the reducer through its public input; the 13 Node gates pass against the extracted fold.

### 10. The live path

**Reason.** The connection design's stage 4: the dead air during a turn. Needs stage 8's host.

**Work.**

- The running step is drawn: one row per running producer, from frames already on the record.
- Admission is a frame: `TURN_QUEUED` with the position, through the window vocabulary. The turn POST answers at admission, by Parallel Change, and callers that waited for the end move to the stream.
- Thinking frames draw as they land.

Reply text does not stream token by token: the Architect ruled on 2026-11-23 that a topology's unit is the finished turn and its record. The design's streamed model call applies to thinking only, under the 2026-11-29 ruling that thinking goes on the record in full and the 2026-11-30 decision to read it from the single-shot response. A streamed thinking read is a separate kernel decision, taken when this stage starts.

**Effect on substrate.** Paired if the thinking read streams: the kernel's model adapter and session topology. `TURN_QUEUED` is the window's vocabulary; the server writes it.

**Done when.** A running producer has a transcript row; a message typed mid-turn draws its queued state at admission; T6 accounts for the queued state; the turn POST returns at admission.

### 11. One job per process

**Reason.** The connection design's stage 5. The daemon keeps the kernel's work; the app's own services move to the host. Needs stages 4, 5 and 8.

**Work.** In the design's order, each a roadmap item:

- **The file service.** Moved route by route behind `fileApi` (Strangler Fig). The Python workspace tests' fixtures and expected outputs are ported as the Node service's Characterization tests: hunks, search including UTF-16 ranges and the ignore rules, find, read and write in every encoding, line ranges, bytes. The watch uses `fs.watch`. Whether the host's search uses ripgrep or keeps the ported walk is a recorded dependency decision.
- **The four pollers.** Folded in the host from frames already on the record. The host folds language, and `language_fetch_order.spec.ts` goes.
- **CLI sign-in and discovery.** Moved to the host.
- **The static page.** The window loads by `loadFile`, and the health poll stops depending on the static route.
- **The by-path stream.** Folded into the session stream.
- **The deletions the design lists.** These enter stage 13's question list before they are made.

`demo_topologies.py` can go only after the read-API tests in `test_server.py` take their fixtures from the kernel's bundled records or committed fixtures.

**Effect on substrate.** None in code. The kernel's CLI uses the daemon's session routes, which stay. If `demo_topologies.py` goes before the kernel's stage 11, that stage converts one file fewer.

**Done when.** `server.py` serves four route families; no editor gate issues an HTTP request for a file; the renderer holds no timer that polls the daemon; `App` holds one cache. **Milestone 3**: the packaged checks pass.

### 12. Presentation and long lists

**Reason.** Inline styles force `!important` hovers and a selector on React's style serialisation, and the palette is retyped in dozens of places. The stream lens and side graph draw every row.

**Work.**

- **Styles.** Tokens generated as CSS custom properties; a stylesheet per area through CSS Modules, moved component by component under the pixel baseline at zero changed pixels; hover and drag regions by class; `Segmented` extracted.
- **Long lists.** `useVirtualRows` extracted from `LinesView` and `BytesView` and used in the stream lens and side graph, measured against stage 0's budgets.
- **Smaller costs.** The transcript's visible-range walk becomes a prefix sum; `AuthPromptCard`'s row keys stop forcing remounts; `ToolText`'s cache is bounded by bytes.
- **Branches.** `ToolCard`'s presentations become one body per view.
- **`markdown.ts`.** Characterized against the CommonMark and GFM spec examples within its stated scope, or replaced by a conformant parser as a recorded dependency decision. One renderer for its blocks.
- **`ansi.ts`.** Its scope stated in the UI, or replaced by a complete emulator as a recorded dependency decision.

**Effect on substrate.** None.

**Done when.** The pixel baseline shows zero changed pixels; no hex literal appears outside the tokens source; the stream lens on `long_session_open`'s record meets its budget.

### 13. Carried bugs, decisions, and code style

**Reason.** The port rule held every carried bug through the structural stages, and the found bugs have confirming tests from stage 0. Code style comes last because the earlier stages delete most of what it would touch, as in the kernel's sequence.

**Work.**

- Each found bug is fixed in its own card. The card turns its stage-0 test from documenting the bug to asserting the fix.
- Each carried bug is fixed in its own card that changes its named spec or gate.
- History comments go; compatibility code for callers in this repository goes; the dead esbuild config goes.
- `relaunch.sh` kills only the pids it started. `sync-kernel.sh` writes a marker the app reports, or stops writing into a signed bundle.
- `electron/` compiles under `strict`; ESLint gains `@typescript-eslint/recommended` and `react-hooks`.

**Questions for the Architect.** Each item below removes a surface or changes the product, which the 2026-11-05 ruling reserves; each card waits on its answer and nothing else does.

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

**Done when.** No comment names a sprint or ticket number; every found bug's test asserts the fix; every question above has an answer recorded on the BLACKBOARD, and the cards that follow from the answers are closed.

## Stages that can overlap

Stages 0 and 1 run first and in order. Stages 2 and 3 need nothing from each other and can run beside stages 4 to 6. Stage 4 precedes 5 and 11. Stage 6's window-only parts can run beside stage 5; its kernel exports pair with the kernel's schedule. Stage 7 waits on the kernel's stage 10. Stage 8 needs 2 and 5. Stages 9, 10 and 11 need 8; 9 and 10 can overlap. Stage 12 can start after 9. Stage 13's bug cards can run at any time after stage 1 once their area has finished moving; its questions can be asked now.
