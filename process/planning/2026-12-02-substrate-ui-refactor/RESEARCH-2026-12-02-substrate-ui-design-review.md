# substrate-ui code design review

2026-12-02. Subject: the architecture, design patterns, code patterns and code style of substrate-ui, the Electron app in this repository: `server.py` and its sibling modules, `electron/`, `web/`, `harness/`, `tests/`, the build configuration and `scripts/`. Written in the form of the kernel's `../substrate/process/planning/substrate-boundary-and-runbook-2026-11-09/RESEARCH-2026-11-09-substrate-design-and-boundary-r4.md`: each pattern's entry says what is there, what replaces it, why the replacement beats the alternatives, and which published refactoring technique gets there. The order of the work is in `SEQUENCE-2026-12-02-substrate-ui-refactor.md`; the method from stage to sprint card is in `RESEARCH-2026-12-02-refactor-breakdown-workflow.md`. The evidence for every claim, with file and line, is in `NOTES-2026-12-02-code-reading.md` in this folder.

## Main finding

substrate-ui is a browser console that became a desktop app without changing shape. In June 2026 it was a read-only page that projected a runtime's signal log, driven in headless Chrome (kit `ADDENDUMS.md`, Addendum A). On 2026-10-08 Electron became its only shell. On 2026-11-05 the Architect ruled that a port from the dc-runtime template to React changes nothing, and sprint 334 restored what an earlier port had dropped. Each step kept the structure of the step before, so the code carries three generations at once:

- The page's networking. Every socket is in the renderer: four `new EventSource` sites and 25 direct `fetch(` calls under `web/` (counted 2026-12-02, generated files and specs excluded), against Chromium's six connections per origin.
- The page's backend. One Python module, `server.py`, 7,358 lines, is both the kernel's daemon and the editor's file system, CLI sign-in terminal, model-discovery probe, records inspector and static file server, because a sandboxed page reaches a disk or a process only through HTTP.
- The template's state model. Eighteen `globalThis` stores under string keys, a controller registry reached through `window.__vm` from ten product modules, module-level `let`s holding the editor's buffers, and inline style objects with the palette retyped per file.

One gap produces most of the drift the shape does not: nothing types what crosses a boundary. Request bodies are checked field by field by hand (`_session_create`, 252 lines). Responses are dict literals; the session manifest reaches the wire through four different hand mappings. The window casts parsed JSON to an interface with no decode (`client.ts` 79). Kernel tool results reach the window as text that it parses back: the `bash` result as JSON inside a string, arguments flattened to `key=value` strings, `read_file`'s line numbering, grep's `path:line:text`, Python exception reprs, English attachment phrases. Closed sets are retyped as string lists: seven tool-name tables, five spellings of workspace shape, four of file encoding, the menu's command list in five places.

Where the project did type a boundary, the drift stopped. `scripts/gen_kinds.py` generates envelope kinds, statuses, controls and language measures from the kernel, and a test fails when the output is stale. `scripts/gen_signals.py` generates the window vocabulary into Python and TypeScript. `KIND_DISPOSITION` makes `tsc` fail when the kernel adds an event kind. The refactor extends those mechanisms. It invents none.

The tests are strong and bound to the internals the refactor moves. 144 Electron gates in one `&&` chain assert the trace, the pixels and the disk, and every launch runs the runtime checker over everything the app emitted. The same gates write private stores, read `window.__vm` 361 times, select elements by UI copy, inline style values and glyphs, and read the kernel's on-disk record format five different ways. Sixty of the 99 Python test files call 45 private `server._*` names, 222 uses in all. The first work is therefore the test seams, so that later stages change code without changing what the tests mean.

## Sources and scope

Read in full, 2026-12-02, by one reader, area by area, with findings written to the notes before the next area: `server.py` (7,358 lines); `substrate_boundary.py`, `session_errors.py`, `demo_topologies.py` (373); `electron/` (1,763, generated `signals.gen.ts` excluded); `web/vm/` (3,627); `web/app/` (11,126 in 92 files); `web/reveal/`, `web/reveal.ts`, `web/reveal.html` (3,774); the 57 web unit specs (3,964); the root build configuration, `signals_gen.py`, `gen_demo_records.py` and `scripts/` (3,373); `harness/` (23,353 tracked lines: the library and 177 gate and flow files); `tests/` (99 files, 11,608 lines). About 70,300 lines.

Read by script or by their own documentation, not line by line: the window vocabulary's version history under `web/vm/signals/versions/` (76 versions, about 200,000 lines of JSON; its structure and its Layer 4 and 5 rules were checked against the runtime checker by script); the fixture source code in `harness/fixtures/code/` (5,562 lines of third-party and copied files, read through its two READMEs); generated files. Not read: `process/`, beyond the BLACKBOARD decision entries, the runbook and the planning documents cited here.

The starting research is `../2026-11-30-connection-architecture/`: the connection research round 2, the app architecture design round 3, the language architecture design and the current-architecture overview round 3. Where this review corrects them, it says so. Kernel files were opened where a finding depends on them, and the kernel's own review (r4) and sequence are the model for this one.

External sources are of three kinds and are labelled where used. First-party language and platform references (Python, TypeScript, React, Electron, Chromium, RFCs) are primary. Pattern catalogues (Fowler, Gamma et al., Meszaros, Hohpe and Woolf) are cited for the name and definition of a pattern. Other products (VS Code, ripgrep, xterm.js) are cited only as examples of a shape; none is proposed as a dependency here, and any dependency the refactor adds is an agent-resolved decision recorded under the working agreement's permitted list.

## Refactoring method

Refactoring is a series of small changes, each leaving behaviour the same and the tests passing. This project adds one rule of its own, from the Architect on 2026-11-05 after a port removed the Studio and other surfaces: a port changes nothing, carried bugs included. A structural card therefore keeps every known-wrong output. A bug found during a structural card is written down and fixed in its own card, which names the spec or gate whose expectation it changes on purpose.

| Technique | What it is, from its source | Source |
|---|---|---|
| Moves such as Extract Module, Move Function, Replace Primitive with Object, Remove Middle Man, Encapsulate Record | The online catalog; every move named here is listed there | [Fowler, *Refactoring*](https://refactoring.com/catalog/) |
| Characterization test | A test that documents "your system's actual behavior" | [Feathers](https://michaelfeathers.silvrback.com/characterization-testing) |
| Golden Master | Capture full output once and diff against it | Known from a secondary summary of Feathers, as the kernel's review states; the book was not read |
| Seam | A place to alter behaviour without editing in that place; here, a test-only surface the gates call in place of private state | Feathers, through the same secondary summary |
| Branch by Abstraction | "making a large-scale change to a software system in gradual way" | [Fowler](https://martinfowler.com/bliki/BranchByAbstraction.html) |
| Strangler Fig | "a gradual approach to legacy modernization" | [Fowler](https://martinfowler.com/bliki/StranglerFigApplication.html) |
| Parallel Change | Expand, migrate, contract | [Fowler](https://martinfowler.com/bliki/ParallelChange.html) |
| Mikado Method | "a process for surfacing hard-to-see dependencies in a codebase" | [Authors' site](https://mikadomethod.info/) |
| Generation from one source | One definition, generated into each language that needs it, checked stale by a test | Hunt and Thomas's DRY, as `scripts/gen_kinds.py` cites it; the project's own mechanism |

Four Golden Masters already exist and carry the refactor:

1. **The pixel baseline.** `harness/pixel/` captures 14 screens at two sizes and fails on one differing pixel (pixelmatch, threshold 0.1, zero pixels allowed, sprint 194). Its baselines are tracked under `captures/pixel/`. It covers no editor screen.
2. **The read API.** `tests/test_server.py` pins every record projection the server serves (`run_graph`, `topology_graph`, `summary`, `explain`, `io`, `diff`, failure states) over bundled and generated records.
3. **The trace.** Most gates assert exact records of `window-1.jsonl`, `server.jsonl` and `main.jsonl` after quit, and `lib/electron.ts` fails any launch whose `main.jsonl` holds an `INVARIANT_BROKEN`.
4. **The three-lens editor gates.** `editor_tree`, `editor_centre` and `editor_inspector` grade each step against disk or git, the DOM, the pixel anchor and the record at the anchor's sequence number, which is the kit's Addendum A at full strength.

One Golden Master exists and runs nowhere automatically: `harness/shakeout/long_session_open.ts`, the only gate that opens a session of tens of thousands of envelopes with budgets (37,603 rows, renderer working set at most 1.5 GB, at most 60 s; it passed on 2026-11-21). It is not in `gates:electron`.

## Process architecture

### One module that is two programs

`server.py` holds the kernel's daemon (sessions, turns, records, topology runs, the MCP back-channel) and the app's backend (the editor's file service, CLI sign-in terminals, model discovery, the records inspector, assays, the static page). By lines the backend is the larger: the workspace file service alone spans about 2,000 lines (1,992–3,165, 3,463–3,509, 5,147–5,584). The second program exists because a sandboxed page cannot reach a file system or spawn a process except over HTTP.

The connection-architecture design round 3 states the replacement (§3.1): the app's own services move to a Node process on the Electron side, where the file system and child processes are, and the daemon keeps four route families: sessions, one record stream, topologies and applications, MCP. This review confirms the split from the code and adds two things the design did not have.

First, the workspace service is already a library inside the module. Its functions (`_workspace_list`, `_diff`, `_hunks`, `_files`, `_search`, `_find_names`, `_replace`, `_read`, `_bytes`, `_lines`, `_snapshot`, `_changes`, the `_Glob` matcher, `WorkspaceEscapeError`) are tested as pure functions over real git repositories in `tmp_path`, with no server and no `App`: eleven names, about 100 test uses across `test_session_diff_412`, `_hunks_418`, `_search_434` to `_442`, `test_tree_find_437`, `test_file_*` and `test_workspace_*`. Those tests are the oracle the Node service has to match.

Second, the backend's routes are not the only reason the module is large. It is also a router written twice (below), a CLI adapter catalogue written as nested dicts, three Ollama probes, a Claude Code session importer, and a `main()` of 289 lines.

**Refactoring.** Extract Module first, in Python: `workspace_fs.py` (or a `workspace/` package of `diff`, `search`, `read`), `cli_adapters.py`, `records_api.py`, `routes.py`, the handlers by area, and the composition root. `server` re-exports the moved names until the tests import from the new modules (Parallel Change). The move to Node then runs as Strangler Fig, route by route, behind the typed file API of "Types at boundaries", with each Python test's fixtures and expected outputs ported as the Node service's Characterization tests. The Python module is deleted when its last route has moved.

### The renderer owns every socket

The connection research round 2 measured the mechanism: with an editor open and three sessions attached, five of Chromium's six per-origin connections are held by long-lived streams, and short requests queue behind them. The stream sites are `web/vm/client.ts` 105 (the session record, one per pane), `FileTree.tsx` 91 and `Search.tsx` 107 (the workspace watch, both mounted per editor pane, one hidden by `display: none`), and `AuthPromptCard.tsx` 110 (the CLI sign-in terminal). The research counted five sites; the four `new EventSource` calls serve five stream kinds, because the client's one site serves both the session stream and the by-path stream.

The replacement is the design's stage 3 and stands as written: a record host in an Electron utility process holds every long-lived connection, each pane gets a `MessagePort`, and an `ElectronSubstrateClient` implements the existing three-method `SubstrateClient` over it. `client.ts` reserved that adapter seam on the day it was written. The design's alternatives (one multiplexed SSE, HTTP/2, lazy streams) were correctly dropped in round 2.

Two corrections to the starting research. The research and the overview say main parses `server bound port=` from the server's output; it parses `substrate-ui port=<n>` (`main.ts` 412, `PORT_READBACK_RE`, matching `server.py` 7194). `server bound port=` is main's own log line. And the stream carries two kinds of long-lived connection the design's transport section lists only in passing: the workspace watch (a 0.5 s snapshot-and-diff poll over SSE, `event: ready`, heartbeat comments, one `data: {"changes": [...]}` per poll that found changes) and the sign-in terminal (base64 frames, one `POST` per keystroke). Both must be carried by the host's port protocol, not only the record stream.

**Refactoring.** Branch by Abstraction, with `SubstrateClient` as the abstraction, as the design states. The browser client stays as the harness's adapter until the harness's Node client is retired (see "Tests and gates").

### Text protocols between the server and main

The server speaks to main through two text lines on stdout, mixed with its human log: `substrate-ui port=<n>` and `substrate-ui trace_lost=<n>`, each matched by regex in main (`PORT_READBACK_RE`, `SERVER_LOSS_RE`) and the first by three Python tests (`test_server_sigterm_109`, `test_server_long_state_path_106`, `test_server_orphan_reaper_515`). A second line names Unix-socket availability. The record host adds a second child process, which will need its own handshake.

One JSON line per control message (`{"port": n, "uds": true}`), or Electron's `process.parentPort` messages for the utility process, replaces regexes over prose. A shared prefix convention (`substrate-ui …=`) would keep three regexes and add a fourth.

**Refactoring.** Parallel Change: the server writes the JSON line beside the text line, main and the tests read the JSON, then the text line goes.

### Main's hot path

Main checks every record it writes against the vocabulary's ordering and timing rules (`electron/invariants.ts`) and tails `server.jsonl` with `readSync` on a 250 ms interval and before every record (`main.ts` 142–168). Those are synchronous file reads on the thread that handles the menu and ⌘Q, during a streaming session's flood of signals. The design asks main to stay idle enough that ⌘Q stays near the measured 1.0 s. A re-entrancy flag (`inMainRecord`, 170–202) breaks a recursion between `writeMainRecord`, `checkRecord` and `writeBroken` that once crashed main.

The server-trace pairings (rules S7 to S9) belong where the server's trace is already read in order: the record host, or a checker in its own utility process that main forwards records to. Checking in main with asynchronous reads would remove the block and keep the work on main's loop.

**Refactoring.** Move Function, with `invariant_signals.ts` (the checker's characterization gate, sixteen planted breaks in order) and `fault_signals.ts` holding the behaviour.

### Long-held requests on the server

Two server routes hold a request thread for the length of the work: `POST /api/session/<id>/turn` returns only when the model loop finishes (`_session_turn` 4999), and `POST /api/topology/<name>/run` with the default `await_completion` runs the whole topology under `asyncio.run` on the request thread (6158). The design's rule that a pool stays healthy only if its occupants leave quickly applies to these as much as to the streams. The window already learns of the turn's end from the stream (`TURN_ACK` comes from the stream's `UserMessage`, not from the POST), so the turn POST can answer at admission. That also gives the queued state the design's `TURN_QUEUED` proposal needs.

**Refactoring.** Parallel Change on the response: the route answers at admission with the turn index and queue position, callers that waited for the end move to the stream, then the blocking path goes. The topology route's default flips to background with its status route, which exists (`/api/topology/<name>/status`).

## The read path

### Whole-record reads on request threads

The design's rule is that every read is a projection, built as frames arrive or written at the time the producer has the fact, and nothing scans the whole record on a request thread. The design lists four places the rule is broken. The server breaks it in at least six more:

| Site | Read |
|---|---|
| `_resolve_attachments` (3453) | The whole record, to find one event by sequence number for an `event` attachment |
| `_session_interrupt` (5704–5745) | The whole record every 50 ms for up to 30 s, filtered to `ProducerCancelled`; at 0.25 s per raw read of the 559 MB record, a tight loop of whole-record scans |
| `_topology_status` (6252) | The whole record with blobs resolved, on every status poll, to look at its last frame; `_tail_seq` (217–224) already reads only the last frame |
| `_api_record` (6983) | The whole record resolved, for every records-inspector route, then refolded by `_PROJECTIONS` |
| `_record_summary` (4053) | The whole record on a cache miss, then `narration_summary` and `run_graph` |
| `_assay_report` | An 8 s bootstrap on the request thread, cached by modification time with no single-flight |

The same rule applies in the window, where the work runs per render:

- The meta lens's fold (`derive/stream.ts`) maps every envelope; it is called from `StreamLens`, `SideGraph` and `App`'s find count, so it runs three or four times per focused-pane batch.
- `follow.ts`, `inspector.ts` and `activity_files.ts` call `envs.find` per call, quadratic in the record's length.
- The inspector's HISTORY replays every edit on the path with an LCS diff per edit.
- The `Follow` component re-runs the whole follow fold on every batch.
- `language_lens.ts` scans every line per cell for the `window_lsm` lane.

The window's unit specs run these functions on records of a handful of envelopes, so no spec would show the cost.

The replacement is the design's: projections kept incrementally where the frames already flow (the record host, the controller's fold), indexes by call id, and facts written at write time. The interrupt route answers from what the registry knows (it holds the running turn's handle) and waits on an event, not a poll. The status route reads the tail. The records inspector reads the projections the kernel computes, once per record version, under single-flight.

**Refactoring.** Substitute Algorithm per site, each under its Characterization test (`test_server.py` for the inspector routes; `test_server_session_interrupt.py`; `test_server_topology_status_225d.py`), with `long_session_open` and `test_esc_while_a_long_session_loads` as the long-record regression pair.

### Side effects inside the window's projection

`SessionController.envelopeToRows` (413 lines) is the transcript projection, and it fires network requests and timers from inside its `switch`. `loadTopologyGraph` runs on `SessionStarted`, `refreshChildren` on a delegate call and its result, and `refreshTasks` on any tool whose name starts with `bash`. `refreshRuns` runs on run start and end, and `refreshLanguage` on every `Returned`. A replay of a long record schedules hundreds of requests; the 200 ms debounce on language and a wall-clock guard on delegates (`Date.now() / 1000 - env.t < 60`) are the patches. The wall-clock guard also makes the projection depend on when it runs, so one record folds two ways.

A projection is a pure fold. The reducer-plus-effects split (the Elm architecture; Redux's rule that reducers have no side effects) runs effects after the drain from the projection's state. The record host removes most of these requests by folding the facts itself (tasks, runs, children, language), as the design's stage 5 says.

**Refactoring.** Extract Function: the fold becomes `fold(state, envelope) -> state`, pure, with an effects step reading the result. The six spec files that reach the controller's private methods by cast (`batch_fold`, `before_turn`, `echo_identity`, `envelope_append`, `harness_tool_rows`, `language_fetch_order`) are the Characterization tests the extraction keeps green, then move to the reducer's public input.

### The same state change written twice

Inside a drain the controller mutates the snapshot's arrays in place (`this.snap.rawEnvelopes.push`, `envelopeCount++`) and copies them at the flush; outside a drain it applies the same updates immutably through `patch` (1766–1812). One state change, two implementations selected by a flag. The in-place branch breaks `useSyncExternalStore`'s contract (a snapshot does not change once read) for the length of a drain, which holds only because listeners hear nothing until the flush. `rawEnvelopes` also keeps every envelope of the session in memory, per pane.

**Refactoring.** Consolidate Duplicate Conditional Fragments into one update path that builds the next snapshot once per drain. The batch fold's 30,000-envelope spec and `long_session_open` hold it.

## Types at boundaries

### Request bodies

Every route validates its body by hand. `_session_create` checks each field with its own `isinstance` and its own 400 sentence, accepts `seed_text` and `seed` both, and tells present-but-null `bundle` from absent by `"bundle" in body`. It validates driver parameters by creating the session and deleting it again when the setter raises. `_session_turn` (215 lines) does the same for text, context, skill, driver command and attachments. `_resolve_attachments` runs eight hand checks. `_session_patch` (210 lines) keeps two sets, `_PATCHABLE` and `_NOT_YET`, beside nine `if "<field>" in body` blocks. Those twins drifted once (sprint 161: `guidance` had a branch and no allow-list entry, so every `/guidance` was refused), and `test_session_patch_fields_parity_162.py` now slices `server.py`'s source text between two anchors and compares the sets by regex.

One frozen msgspec Struct per request body replaces the hand checks: `CreateSession`, `Turn`, `Attachment`, `PatchSession`, with constraints declared (`Meta(ge=1)`, `Literal[...]`, unions) and `msgspec.convert` decoding with a path-bearing error. The kernel's review checked the same functions against msgspec 0.21.1 for its tool arguments. msgspec is already a dependency through the kernel, so this adds nothing. Pydantic would add a dependency the kernel's product spec measured at 3.7 times slower to decode. `TypedDict` would type-check the server's code and leave every runtime check in place.

PATCH needs one more rule. `PATCH /api/session/<id>` replaces `driver_params` whole, so the window's `/think` reads the manifest, changes one key and writes the dict back (`setThink`, `think_switch.spec.ts`), which loses an update when two clients or two quick switches race. JSON Merge Patch ([RFC 7396](https://www.rfc-editor.org/rfc/rfc7396): an object merges, `null` deletes a key) makes it one request. The server already treats `null` as "clear" field by field; the RFC names the rule it half implements.

**Refactoring.** Introduce Parameter Object per route, by Parallel Change: the Struct is decoded beside the hand checks and both must agree under the existing tests, then the hand checks go. The parity test is deleted with the second set (Remove Dead Code).

### Response shapes and the client's cast

Responses are dict literals with string keys, built by hand in each function: the manifest reaches the wire four ways (`_list_sessions_snapshot`, `_session_create`'s response, `_session_get`, `_session_patch`'s response), each with a different subset of fields. Error bodies take five shapes, and the same kernel exception maps to two of them in `_session_turn` and `_session_end`. The workspace functions build their results twice each (the search's empty-query result and its full result; the find's two returns). The window then redeclares these shapes as TypeScript interfaces with every field optional (`OpenSessionAck`, `ModelsRoster`, `SessionBuckets`, `RawSession` and others in `session_controller.ts` 132–199) and casts parsed JSON to them (`JSON.parse(bodyText) as T`, `client.ts` 79). The assay decoders (`assayRowFrom` and the rest) are the one place the window decodes a wire shape completely, by hand.

The response Structs are declared beside the request Structs, `msgspec.json.schema` produces their JSON Schema, and a `render_*` step in `gen_kinds.py` emits TypeScript types and decoders from it. The client decodes and returns a typed failure on a mismatch, so a renamed field fails at the boundary with its path. An OpenAPI toolchain would give the same with a dependency and a second schema language. Hand-writing decoders for every shape, as the assay path does, would be correct and would repeat the drift it fixes.

**Refactoring.** Encapsulate Record per response, then Replace Inline Code with Function Call at each hand mapping. The window's interfaces are replaced by the generated types one route at a time (Parallel Change), under the existing gates.

### Facts re-derived from text

The window re-derives, from strings, facts the kernel had in hand when it wrote the frame:

| Text the window parses | Where | What the producer knew |
|---|---|---|
| The `bash` result as JSON inside a string, `{exit, stdout, stderr}` | `tool_format.ts` `shellResult` | Exit status, both streams |
| The truncation note `[bash: stdout cut …]` | `ToolCard.tsx` 122 | Bytes kept and dropped |
| A delegate result's `child_root`, by `JSON.parse(result.output)` | `ToolCard.tsx` 154–159 | The child session's record |
| Tool arguments flattened to `"key=value"` strings, then split by regex | `session_controller.ts` 1963–1966; `tool_format.ts` `splitArg` | The arguments as an object |
| `read_file`'s `<n>\t<line>` numbering, its "N more lines" marker | `derive/inspector.ts` `readResult` | Line count, completeness |
| grep's `path:line:text` | `derive/activity_files.ts` | The paths searched and matched |
| An `edit_file` replayed by search-and-replace to get the text after it | `derive/inspector.ts` `walk` | The text before and after |
| A Python exception's `repr`, by five regexes | `session_controller.ts` `summariseModelError` | Failure class, provider, HTTP status, attempt count |
| English attachment phrases, `"(not inlined: "`, `"(not found when the message was sent: "` | `transcript/attachments.ts` | Whether the attachment went by reference, and why |

Each parser breaks when the kernel or a CLI changes its text, and none is tested on the kernel's side: the window's specs hand-write the kernel's shapes, so a change passes both suites and breaks the inspector. The `key=value` flattening is lossy, and a kernel `bash` command that opens with an environment assignment (`FOO=1 make test`) reads as key `FOO`; the closed card then shows `1 make test`. That follows from the code; a two-line spec in `tool_format.spec.ts` settles it. The UI shows "no response after 3 attempts" when the error text carries no count, a number the code does not know.

The replacement is typed fields on the record, written by the producer: `ToolResult` carrying `exit`, `stdout`, `stderr`, `truncated` with byte counts, `child_root`, `paths`; `edit_file`'s before and after text; the kernel review's `ErrorInfo` (type, message, a closed-enum reason) on every failure; `by_reference` and `reason` on each attachment. Each is a typed proposal to the kernel's vocabulary with a version bump. The window keeps arguments as the record holds them (a positional array or an object, with its origin). Other products' argument shapes (Claude Code's `Write` and `Edit`, Cursor's `edit`, Codex's `file_change`) are normalised once, in the kernel's CLI adapters, where the stream is parsed, not in `follow.ts`.

**Refactoring.** Replace Primitive with Object, readers before writers: the window accepts both the typed field and the text, the kernel writes the field, and the text parser is removed when no record the window opens lacks it (old records keep their text, so for those the parser becomes a read of a legacy shape, kept in one module). Remove Dead Code for `summariseModelError`'s regexes and `splitArg`.

### Model-facing text with its limits written in

The attachment text the model reads states the server's caps in prose: "over the 64 KB a file goes inline", "past the 256 KB a message inlines". `test_turn_attachments_446` and `_453` pin eleven such sentences verbatim, the gates pin more, and `test_attachment_marks_452.py` holds the server's phrase prefixes equal to the window's copy by reading `attachments.ts` as text. The phrase family has at least six copies across the server, the window, a spec, two Python tests and three gates. Pinning what the model reads is right; pinning it as whole strings in a dozen places is what makes a cap change touch every test.

One function renders an attachment's reference line from typed fields (`reason`, `size`, `lines`, `cap`), one golden sentence per reason is pinned, and every other test asserts the fields.

**Refactoring.** Extract Function for the renderer; Replace Magic Literal for the caps; the parity test goes when the window reads `by_reference` instead of the prefix.

## Names and vocabulary

### Retyped closed sets

The window vocabulary and the generated kernel tables are the project's typed sets. Around them, the same sets are retyped by hand:

| Set | Copies |
|---|---|
| Tool names and roles | `tool_format.ts` (`READS`, `WRITES`, `EDITS`, `SHELLS`), `follow.ts` (`EDIT_TOOLS`), `inspector.ts` and `activity_files.ts` (`FILE_TOOLS`), `stream.ts` (`"delegate"`), `harness/shakeout/tools_index.ts` (21 names), `tests/test_session_tool_suite_composition_228.py` (`TOOLKIT`, 11 names); each with a different membership |
| Session status | The kernel's `SessionStatus` is `running`, `parked`, `interrupted`, `ended` (generated into `statuses.gen.ts`); the server renames `running` to `"live"` (`_list_sessions_snapshot` 1964), and `session_status.ts` keys its labels on `"live"` |
| Workspace shape | The signal vocabulary's `flat`, `worktree`, `isolate`; the server's `worktree`, `sandbox`, `path` and `per-session-sandboxes`; the window's `isolated`, `sandbox`, `flat` and a `worktree → git` label map |
| File encoding | `_decode_any`'s `UTF-8`; the file API's `utf-8`, `utf-8-bom`, `latin-1`; the vocabulary's `utf8`, `utf8_bom`, `latin1`; Python codec names; the editor's `WRITE_CODEC`; three translation tables |
| Menu commands | `preload.ts` (fifteen channels), `menu.ts`, `state/shell.ts`'s `ShellCommand` (14 members, different from both), `reveal.ts` 101 (a 13-name string chain), menu item ids read by gates |
| Key bindings | `keymap.ts`, `menu.ts` accelerators, `Dialogs.tsx`'s settings list (which omits ⌘⇧E, ⌘P, ⌘⇧F, ⌘J, ⌘3, ⌘,), a gate's accelerator regex |
| Kind categories | `stream.ts`'s `KIND_COLOR`, `PLUMBING`, `RUNTIME_KINDS`; `structure.ts`'s `substrate.` prefix test and its `t.id === t.starts` instrument test |
| Scratch paths | `picker.ts` `skipInPicker` and `records.ts` `isScratchPath`, with different rules; `shapeLabel` defined twice |

Generation from one source extends to each: the kernel exports the tool catalog (name, origin, role, path key, body keys) and kind categories, and `gen_kinds.py` renders them as it renders kinds and statuses. The wire carries the kernel's `running`. One `StrEnum` per closed set the server owns (encoding with its codec and label; workspace shape), generated into TypeScript. One command table (id, key, menu path, label) generates the menu template, the preload's channel list, the keymap's dispatch, `ShellCommand` and the settings list, as VS Code's command registry and keybinding contributions do. The ESLint rule that bans raw envelope-kind literals (generated from `envelope_kinds.gen.ts`) extends to the other generated sets.

**Refactoring.** Replace Magic Literal with a generated constant, one set at a time, each with its stale-check test. Rename Field for `live` to `running` on the wire, by Parallel Change (the server sends both, the window moves, `live` goes).

### The vocabulary's own type language

`scripts/gen_signals.py` parses each field's type out of free text (`"enum a | b or null (note)"`) with a regex and emits one enum per tag and field (`pascal(tag) + pascal(field)`). So identical closed sets repeat under different names. `ApiRefusedArea` and `ServerFaultedArea` are the same 18 values. `RendererGoneReason`, `ChildProcessGoneReason` and `RendererRecoveryOfferedReason` are the same 8. Six more pairs are equal (editor binding, dock, column, find scope, chip kind). A value added to one twin must be added to the other by hand.

The grammar's shape is named value types: the vocabulary declares each enum once, fields reference it, and the generator emits each type once. Generating per field from free text is what produced the twins.

**Refactoring.** A typed vocabulary proposal of kind restructure (no tag renamed): a `types` section, fields that reference it, the generator rewritten to read structures. The generated names that change get deprecation aliases for one version.

### The runtime checker restates the vocabulary in code

`electron/invariants.ts` implements 17 rules over the three processes' records. It is the strongest SDD instrument in the app, and every gate launch runs it. Its rule ids are string literals at each `broke(...)` site. Two different rules share the id `S8` (header lines 29–30 and 73; code 257 and 375). The vocabulary's S8 statement joins both with a semicolon (a pane's `TURN_SUBMITTED` names its last session; a session's window `TURN_ACK`s never outnumber its server `TURN_ACCEPTED`s), so an `INVARIANT_BROKEN{rule: "S8"}` does not say which of the two broke. The vocabulary's T4 names `STREAM_ENVELOPE_APPENDED` and `TRANSCRIPT_ROW_SKIPPED`, which sprint 532 retired; the checker implements the watchdog that replaced them. Only the timing windows come from the vocabulary (`TEMPORAL_WITHIN_MS`). `invariants.spec.ts` (405 lines, a positive and negative case per rule) writes every tag as a literal too, so a renamed tag passes the spec and the checker together. `scripts/read_trace.py` keeps its own causal pairs.

The rule ids, and where they can be stated as data the pairings, are generated from `state_transitions` and `temporal_invariants`, as the windows already are. The spec imports `Signal`. One `RuleId` enum would have refused the duplicate at compile time.

**Refactoring.** A vocabulary proposal that splits S8's two clauses into two ids and rewrites T4 over the batch tags; then Replace Magic Literal with the generated ids in the checker, its spec and the reader.

### Two names for one state, and display strings as keys

- The editor's right column is `data-showing="inspector" | "meta"` in the DOM and `showing: "spine" | "lenses"` in `EDITOR_INSPECTOR_SWAPPED` and `EDITOR_DRAWN`. A reader of the trace must know `spine` means the inspector.
- The model picker's group label `"cli agents"`, written as display text by the controller (`session_controller.ts` 402), is the key `derive/first_run.ts` finds the CLIs by and the key `lib/multipane.ts` opens groups by.
- `ev.tag === "RUN_STARTED"` in `App.tsx` 765–769 compares controller events by string where `Signal.RUN_STARTED` exists, out of sight of the parity gate's `Signal.X` regex.
- Twelve synthetic transcript row kinds (`SlashUnknown`, `ControlRefused`, `Renamed`, `SaveRefused`, `TurnError` and others) are not on the record and not in `kinds.ts`. They are mixed into `TranscriptRow.kind`, which otherwise holds kernel kinds. Each is given a forged negative sequence number, `-Math.round(Date.now()) - k`, with a hand-picked offset `k` so two rows in one millisecond do not collide. Fractional sequence numbers (`env.seq - 0.5`) are a third trick of the same kind.

A row's source is a field: a discriminated union `source: "record" | "local"`, with local rows ordered by a counter, removes the arithmetic. The picker groups carry an id. The column mode gets one enum, emitted in both places.

**Refactoring.** Replace Type Code with Subclasses (the TypeScript form is a discriminated union) for transcript rows; Rename Field on one side of the column mode through a vocabulary rename proposal; Replace Magic Literal for the tags.

## State ownership in the window

### `App` as a view-model that writes into globals

`App.tsx` (1,363 lines) is a class component holding the window's state and most of its behaviour: panes and their grid, focus, the open view, the picker's per-pane state (18 fields), the top bar, and every controller's snapshot mirrored into React state, with seventeen private fields beside it. After each commit, `publish` computes every area's view (`computeViews`) and pushes the results, with their callbacks, into seven module stores the areas read. The comment at 1,215–1,220 records why: views computed during render were published under another render's state in React 18's concurrent root, which lost a model pick on 2026-11-05. The views carry presentation: `PickerView` holds 15 styling strings, `TopBarState` eight colours, and `PanePicker.tsx` casts them back to CSS types.

This is the Presentation Model (Fowler) with its output written into global stores, and with presentation decisions made in the model. The direct shape is the one React documents. Each area owns a selector over the stores it reads, and computes its view during its own render from a consistent snapshot (`useSyncExternalStore` guarantees one per render). Actions are dispatched through a passed object, not registered into a global slot. `App` keeps layout and composition. `derive/` already holds the pure functions those selectors call.

**Refactoring.** Extract Function per area (the selector), Move Function into the area's component or hook, Remove Middle Man for the published stores (`picker`, `stream`, `panes`, `top_bar` and the others), one area at a time under the pixel baseline and the area's gates.

### Four kinds of global state, and the service locator

The window holds state in four mechanisms: 18 `createStore` instances published on `globalThis` under string keys (`__substrateEditors`, `__substrateInputBar` and sixteen more), module-level `let`s in the editor (`bindings.ts`, `Centre.tsx`), the `widgets` map, and `window.__vm`, the `PaneRegistry`, reached from ten product modules. Each of those modules declares its own structural interface for what it expects to find and probes it with `typeof v.x === "function"`, which is the kernel review's Responder finding (capabilities probed with `getattr`) in TypeScript. The `globalThis` keys exist "so every copy of the module shares" the store, a workaround for two module copies under dc-runtime; the comment in `tool_output_mode.ts` says that era is gone, and `tool_output_mode.spec.ts` still pins the sharing.

`window.__vm` is a Service Locator (Fowler, ["Inversion of Control Containers and the Dependency Injection pattern"](https://martinfowler.com/articles/injection.html)) over a global the harness also writes. The replacement is one `WindowServices` object (the registry, the stores, the clients) built by the composition root in `reveal.ts` and passed through a React context; the global stays only as the harness's handle, installed behind the test flag. The stores keep `createStore` (`store.spec.ts` pins its contract and it is sound); only their global registration goes.

**Refactoring.** Parallel Change: the context is introduced beside the global, call sites move one module at a time, and the `globalThis` keys go when no product module reads them. The gates keep working through the test seam of "Tests and gates".

### Focus held twice, and actions on an implicit pane

`App` keeps `state.focused` and `PaneRegistry` keeps `activePaneId`; App copies one into the other with `setActive` at each focus change and inside `computeViews`, which is a side effect during a view computation. The registry keeps 22 "back-compat proxy" methods that forward to whichever pane is active, "so shell code that used `window.__vm.<action>` before the split-pane change keeps working". So an action that names its pane in App's code lands on whatever pane the registry thinks is active. `Dialogs.tsx`'s end-session confirm (179–189) names the session in its title and calls `window.__vm.endSession("user_end")` with no pane id; a focus change that skips `setActive`, or the registry's `spawn(1)` fallback in `active()`, ends another pane's session.

Focus has one owner; every action carries the pane it is for (`registry.get(paneId).endSession(...)`); the proxies are deleted.

**Refactoring.** Remove Middle Man for the 22 proxies, after each caller passes its pane (Change Function Declaration). The end-session case is a bug fix card of its own, with a gate that opens two panes, focuses one, and ends the other from its dialog.

### The editor's model in module globals

`Centre.tsx` keeps nine `Map`s keyed by the same `"<session>\n<path>"` string (`BUFFERS`, `DISK`, `SHAS`, `ENDS`, `CODECS`, `BASES`, `DIFFS`, `SHOWN`, `WRITES`): one record per open file split across nine tables. It keeps single-instance hooks (`activeSave`, `activeUndo`, `activeFind`, `historyStep`) that name the last-focused centre, though editor groups (sprint 504) mount several at once. It exports 18 command functions beside its component, so `links.ts`, `LeftTabs`, `QuickOpen`, `Search` and `Inspector` import commands from a React module, and `Search` and `Inspector` import from `EditorView` too. The save is written three times (`writeBuffer`, `saveForSend`, the component's `save`), each building the same PUT. `setBeforeTurn(saveForSend)` runs at module load, so save-before-send works only because `App` happens to import the editor. `bindings.ts` keeps one vim `:w` target and one nano cut buffer for every pane.

Editor groups are implemented by swapping fields. `GROUP_FIELDS` lists 17 names that belong to a group. The pane's store holds the focused group's copy, `focusGroup` copies fields out and in, and `groupEditor` returns a facade that routes each `set` key by key.

Sprint 499's move to one editor per pane left `const editor = shownEditor` at module level in seven editor files, beside a local `editor = editorFor(paneId)`. One name means two things, and at least two behaviours follow from it. `BytesView`'s `formOf` reads the shown pane while `pickBytesForm` writes the given pane, so in a pane that is not shown, a pick that matches the shown pane's form is dropped along with its signal. `Inspector`'s `FindSection` shows the shown pane's query. Both follow from the code and are to be confirmed by a two-pane gate.

The replacement is an editor model per pane: a `Buffer` record of nine fields in one map, a `groups: Map<id, GroupState>` with `focused: id`, and one `saveBuffer`. A non-React `editor/commands.ts` holds open, close, save, fold, undo routing and find, called by the views and the keys. Vim's `:w` targets the view it runs in (`Vim.defineEx` callbacks receive the CodeMirror instance). CodeMirror's own guidance keeps `EditorState` as data the application holds; the integration's decorations, compartments and gutters are idiomatic and stay.

**Refactoring.** Encapsulate Record for `Buffer`; Extract Module for the commands; Extract Function then Replace Inline Code with Function Call for the save; Rename Variable for `shownEditor`, with each component taking its pane; Replace Data Value with Object for groups. The byte-exact editing contract is pinned by `editor_edit_any_file`, `editor_encodings`, `editor_type_digits` and the three-lens gates, and every card runs them.

### Module-level hooks and owner-less UI state

Five dependencies are injected by assignment to a module variable: `setBeforeTurn`, `setTopBarActions`, `setOpenSession`, `setHistoryStep` and the editor's `HOOKS`. `ThinkingCard.tsx` keeps `openBySeq: Map<number, boolean>` at module level with no pane or session in the key, so seq 412 open in one session opens seq 412's thinking row in another. `ToolCard`'s `openByCallId` and `useScrollAnchor`'s maps are keyed without the session. Each is an owner missing from a key.

Injected dependencies go through `WindowServices`. UI state keys carry `sessionId`, or live in the pane's store.

**Refactoring.** Replace Global with Parameter (Change Function Declaration at each slot); Rename Field for the keys, with the `ThinkingCard` case as its own bug-fix card.

### `SessionController`

`session_controller.ts` (2,414 lines) is a Presentation Model, correctly named in its header, holding nine concerns: the per-pane session lifecycle, app-wide rosters (models, sessions, workspaces, bundles, assays), the Studio's validate and build, the slash-command table, the interrupt, four pollers, the stream and its reconnect, the batched fold, and the transcript projection with its side effects. It has 33 private fields beside a 52-field `Snapshot`. Reset-the-pane is written three times (`openSession`, `attachRecordRoot`, `attachExisting`), each clearing the same eleven private fields and patching about 25 snapshot fields by hand, with small differences, plus a partial fourth copy. The rosters are app-wide data loaded per pane into each pane's snapshot. `endSession` busy-waits on the snapshot every 25 ms. `sendTurn`'s echo scans the whole transcript for a free negative seq.

Kept: the client port with its tagged-union results, the exhaustive `KIND_DISPOSITION` (though `KIND_DISPOSITION_BY_VALUE` widens it straight back to `Record<string, string>`), the slash commands as a command table (the shape the kernel review asks the kernel's 170-line `_slash_route` to take; the table should be built once, not on every keystroke), the per-frame batched drain, the typed emitter.

The split: the transcript fold as a pure reducer (shared with the record host's folds), an effects step, a `resetSession()`, rosters in an app-level store loaded once, the lifecycle commands, the slash table. Each is a module the controller composes.

**Refactoring.** Extract Function for `resetSession` first (the drift risk is a field added to the fold and forgotten in one reset). Then Extract Class per concern, with the six private-cast specs as the Characterization tests and the 13 gates that run the controller in Node as the second runtime that must stay green.

## The server module

### Routing written twice

`do_GET` is 232 lines with 37 branches in one `if` chain, 18 of them compiling `re.fullmatch` per request; three handlers are written inline in the chain, and order matters (`/api/session/by-name/` must precede the single-segment session branch). `do_POST` mixes exact equality, `startswith`/`endswith` slicing (which takes everything between the prefix and suffix as the session id, slashes included) and regexes. Beside the dispatch, `_AREA_RULES` (474–497) is 22 regexes mapping a path to its refusal area for the trace: a second table describing the same routes, so adding a route means editing both. `test_server_signals.py` tabulates 31 paths against areas, the route inventory a router starts from.

A Router (a table of method, compiled pattern, handler and area) is the standard replacement; `http.server` has none, which is why the code grew one by hand twice. Adopting a framework (Starlette, aiohttp) is the alternative; it would also replace `ThreadingHTTPServer`, which the design keeps as adequate for a local sidecar whose handlers read projections, so it is out of scope here.

**Refactoring.** Replace Conditional with Polymorphism in its table form: one route table, the area read from the same row, `_AREA_RULES` removed. `test_server_signals.py` and the security boundary tests hold it.

### The handler template, repeated

The editor's GET handlers (bytes, lines, files, diff, search, find, replace) each resolve the workspace root or 404, parse query strings by hand, map the same three exception classes to 400, 400 and 404 in the same order, emit a tag and respond. The four per-session endpoints each repeat `if self.app.registry is None or self.app.registry.get(session_id) is None`. Twenty-two `registry is None` checks guard a field that is always set after `main()`.

A decorator (or Template Method) does the resolve, the decode and the exception mapping once. `App` is constructed with its registry, so `None` stops being a state.

**Refactoring.** Extract Function into the decorator, then Replace Inline Code with Function Call. Introduce a non-optional registry at construction (Change Function Declaration on `App`), with the tests' `app` fixture building one.

### `App`, module state and the trace

`App` (135–189) has 16 shared mutable fields, five of them request-time caches keyed by request inputs; its docstring records that it gathered 13 module tables (lens audit F318, F412). Module-level state remains outside it: `_LINE_INDEXES` with its lock, `_MODEL_CLASS_CACHE`, a lazily compiled regex behind `global`, `HOST` and `PORT` mutated by `main()`, and `line_index_scans`, a counter the server increments so a test can read it. `tests/conftest.py` restores every private module-level name after every test because 40 files once reassigned `_SESSION_REGISTRY` (Meszaros's Erratic Test, cited there). The count of module-level mutable names is the measure of the server split.

`App.topology_runs` holds one-shot topology runs as `dict[str, dict[str, Any]]`, read by string key, with a status vocabulary of its own (`running`, `finalised`, `failed`, `paused`); the kernel's run table for reviews and builds is typed, with an outcome enum. `_shutdown_all_sessions` returns a dict of seven string keys. `API_REFUSED.cause` records `<function>:<line>` of the refusing line, found by walking the stack, so every edit above a refusal changes the recorded value and the server split changes all of them at once.

**Refactoring.** Move Field for each module-level name into `App` or its owner; Replace Data Value with Object for `TopologyRun` and the shutdown outcome; the refusal's `cause` becomes a stable id per site. The test counter is replaced by a field on the existing `FILE_LINES_READ` record (`indexed: true` on the read that built the index).

### The CLI adapter catalogue

`KNOWN_CLI_ADAPTERS` (1156–1396) is 240 lines of nested dicts per CLI: command, isolation flags, system channel, environment, stream format, MCP style, slash commands, sign-in commands, and a version tree of 30 pinned model ids dated 2026-09-27. It claims to be "the source of truth — no other file names CLI presets", and three functions branch on CLI names outside it (`_cli_status`, `_cli_pty_start`, `_probe_cli_versions`). `mcp_style` is a string compared against three literals with a `ValueError` for any other. Two shapes of one version tree (curated `versions` and live `families`) are bridged by repacking dicts. Three Ollama `/api/show` probes are written three times, each with its own timeout and `except Exception`.

One frozen adapter object per CLI carries its profile and its behaviour (status parser, list parser, sign-in environment): Replace Conditional with Polymorphism. Model discovery moves to the host (the design's stage 5); the daemon keeps the profile it needs to build a driver.

**Refactoring.** Encapsulate Record for the profile, then Move Function for each name-branching function onto its adapter. Extract Function for one `ollama_show(model)` probe.

## Electron main

`main.ts` (1,085 lines) holds five concerns: the trace writer, the runtime checker's host, the server's supervision and stdout protocols, window lifecycle and crash recovery, and the IPC handlers. They are free functions over fifteen module-level variables, compiled by an `electron/tsconfig.json` with no `strict` and no `noImplicitAny`, so most parameters are implicitly `any`. The process model is sound and sourced: sandboxed renderer, context isolation, single-instance lock, quit held until the server exits, hang and crash dialogs, the shell `PATH` probe. Startup is serial on main: trace, PATH probe, spawn, port, health poll, then the window, so the window cannot paint before Python answers `GET /`, which the server's static route serves.

The trace record format is implemented three times: `server.py`'s `_Trace`, main's writer, the window's emitter, each with its own loss accounting, held equal only by `trace_files.ts`.

**Refactoring.** Turn on `strict` for `electron/` and fix what it reports (a code-style card with no behaviour change). Extract Module per concern (`trace.ts`, `server_process.ts`, `windows.ts`). The window loads from the bundle (`loadFile`) in the design's stage 5, which removes the health poll's dependence on the static route. The three trace writers share one schema, generated from the vocabulary, with `trace_files.ts` as their characterization gate.

## Presentation

### Inline styles as the styling system

The window has three stylesheets, 81 lines in all. Everything else is inline style objects, carried from dc-runtime by the port. The consequences show in the CSS that exists:

- `hover.css` marks every rule `!important`, because a `:hover` class cannot beat an inline `background`.
- `window.css` makes the top bar's controls non-draggable by matching React's serialisation of style objects, with both `[style*="cursor:pointer"]` and `[style*="cursor: pointer"]`.
- The palette is redeclared per file: five to eight constants in five editor modules, inlined in six more, about 20 hex values in `derive/stream.ts` and 30 in `App.tsx`'s view code.
- `look.ts` names `#1a1c20` `raised` while a gate names it `INSET` and another `ground`, and the accent is written as hex and as its `rgba` decomposition.
- Eight copies of one segmented-control style object sit in the settings dialog.

`structure.css` (the container-query layout of the structure lens) is the counter-example: classes, real CSS, and it works.

The replacement is one tokens module, CSS custom properties generated from `look.ts`, and a stylesheet per component area through CSS Modules, which Vite supports with no dependency ([Vite: CSS Modules](https://vite.dev/guide/features#css-modules)). Hover is a rule, and the drag region is set by class. The pixel baseline holds each move to zero changed pixels once the editor's screens join its capture list. A CSS-in-JS library would keep styles in TypeScript and add a runtime dependency for what the platform does.

**Refactoring.** Extract Variable into the tokens module first, so components and gates import one palette. Then Move Function (style object to stylesheet) per component under the pixel baseline. Extract Component for `Segmented`.

### Long lists drawn whole

The transcript is windowed (sprint 529) with a per-pane and per-view height cache (sprint 536). `LinesView` and `BytesView` window their rows, and the scaled-scroll arithmetic, page cache and `ResizeObserver` measure are written three times between them. The stream lens draws every envelope at the `all` level with nested spans, the side graph draws one absolutely placed `div` per tool call per lane, and neither is windowed. Other costs come from per-render work:

- `Transcript.computeVisibleRange` walks every row up to the viewport on each scroll frame, where a prefix sum would make it logarithmic.
- `ModelReply` re-parses the whole reply's Markdown per changed text.
- `AuthPromptCard` keys rows by a version bumped per chunk, which remounts every row of the grid per frame of output.
- `ToolText` caches up to 300 drawings keyed by the full text (up to 200,000 characters each, so up to 60 MB in keys).
- `globalThis.__substrateCodeParses` keeps a counter keyed by every highlighted text for a gate and never clears.

**Refactoring.** Extract Function for a `useVirtualRows` hook (the Rule of Three passed), then Introduce it in the stream lens and side graph, measured with `harness/measure_window.ts` against budgets. Substitute Algorithm for the visible-range walk. The code-parse counter moves to a trace record or behind the test flag.

### Presentation branches and hand-written parsers

`ToolCard.tsx` draws four presentations (`cards`, `text`, `raw`, `compact`) through a three-way nested ternary, with the shell output block written three times; each new presentation (517, 538 and its follow-up) added a branch. One body component per view, sharing a `ShellOutput` component, is Replace Conditional with Polymorphism in React's form.

`markdown.ts` is a hand-written regex parser for "chat markdown", extracted verbatim from dc-runtime. Sprint 343 found it looping forever on a fence with an info string. It renders model replies, whose authors write CommonMark and GFM. Two honest courses: characterize it against the [CommonMark](https://spec.commonmark.org/) and GFM spec examples it claims to cover, or adopt a conformant parser as a recorded dependency decision. Its renderer returns a flat bag of CSS values and boolean flags, while `MarkdownView.tsx` renders the same blocks as a discriminated union; two renderers for one tree.

`ansi.ts` states its scope as "login-shaped TUIs" (SGR, cursor moves, erase; no alternate screen or scroll regions). Sprint 505 reused it for every tool output with an escape. The scope moved and the header did not. Either the UI says the scope (line-oriented output only), or the window adopts a complete emulator (xterm.js, which VS Code's terminal uses) as a recorded dependency decision.

## Tests and gates

### The gate runner

`package.json`'s `gates:electron` is one `&&` chain of 144 `npx tsx harness/shakeout/*.ts` commands, about 9,000 characters on one line. The first failure stops every gate after it, so one red gate hides the state of the rest. Nothing reports per gate, and nothing runs two at once. What runs where:

- **Per stage, against source.** `gates:electron` runs `run.ts` Axis C (`electron_smoke`, `electron_menu`, `electron_deeplink`) and the chain.
- **At release only.** Axis A, the ten flows that drive `SessionController` in Node through `NodeSubstrateClient`, runs from `npm run shakeout` by hand and from `release.sh`. So does Axis B, the real-model tool flows. A stage that breaks the Node controller path passes the per-stage chain and fails at release.
- **Nowhere automatically.** `long_session_open`, `renderer_crash_recovery`, `handoff_live`, `reply_code_claude`, `image_chip_claude` and the probes. A gate no runner calls is documentation.

`resume_ended_session.ts` sits in the per-stage chain and runs on the `/api/models` default driver unless `SMOKE_DRIVER` is set, which the chain does not set. Whether the per-stage chain calls a real model depends on what `default` resolves to in its empty home. The gate does not say.

A gate manifest (a list file naming each gate, its tier and its runner) read by one runner that runs every gate and reports every outcome, as `node:test` does for the unit specs, replaces the chain. The tiers become explicit: deterministic per stage, packaged at a milestone, live-model by hand.

**Refactoring.** Substitute Algorithm for the chain, with the manifest listing today's 144 in today's order so the first run is the same set. `long_session_open` and the Axis A flows join the per-stage tier. `resume_ended_session` sets the deterministic driver or moves to the live tier.

### Gates bound to private state

| Coupling | Instances |
|---|---|
| The controller through `window.__vm` | 361 reads in gates; `lib/multipane.ts` reads the registry's `private activePaneId` |
| Controller internals | `patch({lastUserMessage, …})` to fake a live turn (`activity_clock`, `escape_order`); `controller.paneId = 1` |
| Store internals | `__substrateToolOutputMode.state = …` with its listeners fired by hand; `__substrateSettings.set`; `__substrateInputBar.store.set`; 15 reads of `globalThis.__substrateEditor` and others |
| Test globals in product code | `__vm`, `__vmTape` (a 500-entry ring buffer of every pane's events, a second event sink beside the trace), `__vmSignals`, `__noTranscriptWindowing`, `__substrateCodeParses` |
| A console line | `transcript_root_kept.ts` counts `transcript root mounted (terminal` in console output; rewording the log makes the check pass with zero mounts |

Each is a gate that breaks when the internal moves, for a reason unrelated to behaviour, and the state-ownership stages move all of them. A test seam replaces them: one `window.__substrateTest` object with named verbs (`expandAllTools()`, `setScheme()`, `plantChip()`, `holdTurn()`), installed only under the test flag. Behind it the internals can move. Where a gate fakes state the server could produce, the deterministic driver's `script` produces it: `escape_interrupts_queued.ts` already holds a turn open with a scripted `bash sleep 8`.

**Refactoring.** Extract Interface (the seam), then Replace Inline Code with Function Call in each gate, before any stage that moves the internal.

### Selectors and oracles

Gates select by copy (`"SETTINGS · ⌘,"`, `"→ side"`, the tooltip `click to inspect · click again to close` in three gates), by inline style values (`style.padding.endsWith("40px")` in two gates, `span[style*=background]`, `opacity === "1"` for focus), by `hover.css` classes (`.hover-picker-row`, `.hover-top-bar-ws-chip`), by glyphs (`›`, `◆`, `▾`) and by DOM position (`el.children[3]`, `parentElement.parentElement`). The stable hook exists: 221 distinct `data-*` attributes, declared nowhere, so a rename breaks gates at run time. CodeMirror's class names are a gate contract too.

Seven gates hard-code one of two colours under three names. `editor_selection_matches.ts` decides a selection is tinted when its commonest colour is not `26,28,32`; since sprint 537 reverted the ground to `#212327`, every mark passes whether tinted or not, so the assertion is vacuous. `editor_highlight_seen.ts` carries the reverted ground in a copied palette. Five gates (`language_lens_bars`, `language_lens_turns`, `language_lens_views`, `editor_markdown_links`, `pane_grid`) compute their expected values with the product's own functions (`fmt`, `fmtSigned`, `niceCeil`, `LANE_W`, `headingLine`, `dragCols`), so a wrong function computes the same wrong expectation.

The replacements: a `testIds` module of constants that components and gates import, with vocabulary-valued attributes generated; gates import the palette from the tokens module; expected values are written from the fixture the gate builds, as `editor_status.ts` does against `git diff --no-index --numstat`.

**Refactoring.** Replace Magic Literal (the ids and palette), Substitute Algorithm (each oracle), gate by gate, each card leaving the gate green on today's code.

### The record format read five ways

Gates and harness scripts re-implement the kernel's on-disk record: `events-*` globs in a dozen gates, `manifest.json`'s `hot_segment` in `long_session_open`, `$blob` resolution by path arithmetic in `session_prompt_once_across_restart`, every `*.jsonl` in the folder in `menu_commands`, and `api.read_record` through `python -c` in `handoff_live` and `topologies_live`, which import `substrate.topologies.session.vocabulary` directly, past `substrate_boundary`. The one written description of the format in this repository, `test_server_session_delete.py`'s docstring, names segments `events-NNNNNN.open` and `.sealed`; the kernel names them `events-000001.jsonl` and `events-000002.open.jsonl` (`record.py` 10–11). The gates' globs happen to match the real names.

One reader in `harness/shakeout/lib/` calls a small CLI over `substrate_boundary`'s record read and prints JSONL; the two live gates call boundary functions, not kernel modules.

**Refactoring.** Extract Function into the one reader, Replace Inline Code with Function Call in each gate, Move Function for the two `python -c` reads into `substrate_boundary`.

### Two import-boundary tests

`test_server.py` 340–397 (review #43) allows imports from five `substrate.*` packages and no private names, skipping `substrate_boundary.py`. `test_substrate_import_boundary.py` (card 543) allows no file but the boundary to import `substrate` at all and scans every `.py` under the repository. Since card 543 every file the older test scans fails the newer test first if it imports `substrate`, so the older test's checks never see an import. The kernel's sequence lists the older test's allow-list as a stage-12 change; it can go now.

**Refactoring.** Remove Dead Code for the older test. The newer test lacks the SPDX header every other test file carries.

### White-box Python tests

60 of 99 test files call 45 private `server._*` names, 222 uses, with 33 `monkeypatch.setattr(server, …)`. The workspace functions account for about 100 uses and move first. Other couplings:

- Eleven files read the one shared `server.jsonl` by line offset, correct only while tests run serially in one process.
- UI tests pin kernel prompt text: `# Every output is writing`, `# De-LLM-ize`, and the line `Environment update: driver changed …`.
- UI tests test kernel registry behaviour (`boot_scan` keeping `ended`, the first turn using `Runtime.run`) through the kernel's private `_record_state`, `_turn_threading_locks` and `_queue_depths`.
- A UI test scans the kernel's source for e-mail addresses and attribution strings.
- Three tests read source text: the PATCH twins (162), the attachment phrases (452) and `KILL_GRACE_MS` regex-read from `main.ts` (519).
- A skipped live test asserts `--tools ""` while the tests beside it assert `--tools` is absent, so it fails the first time it runs.

The replacements: a per-test trace directory (the server reads `SUBSTRATE_TRACE_DIR` per write); UI tests assert the structure the UI owns (a `PromptFragment` with `source: "skill"` before `PromptComposed`) and leave text to the kernel; kernel behaviour tests move to the kernel as consumer contract tests on its public surface; the clocks and phrases come from one generated constants file.

**Refactoring.** Move Function for the workspace tests with the module (Parallel Change through re-exports); Introduce Parameter for the trace directory fixture; Move Function to the kernel for its tests.

### Unit specs

The 57 web specs are the window's strongest asset for this refactor: exact, small, mostly decision tables, and `meta.spec.ts` asserts the emitted records, the dual contract at unit level. Their limits match the code's. Stores and the controller are tested through module globals and private casts, so two store specs depend on file order. Fixtures are a handful of envelopes, apart from the 30,000-envelope batch-fold spec. The kernel's formats are hand-written fixtures the kernel never runs: a consumer-driven contract with no provider side. On the provider side the kernel gains a test that replays these fixture shapes against its tool and adapter output. `turn_state.spec.ts` recomputes the controller's fold by hand and gets `turnLiveToolName` wrong (a call id, not a name); specs feed the real fold.

### Performance measurements without budgets

`harness/measure_window.ts` measures Long Animation Frames, Long Tasks, input delay per keystroke, CDP metrics, heap after collection and every process's working set. `replay_memory.ts` reproduces the 2026-11-18 grey window. `editor_open_speed.ts` carries real budgets (an open under 100 ms, a tab switch under 5 ms). The measurement scripts print numbers and fail nothing, and the project's rule is that a performance claim has a budget. The O(n²) folds and whole-record renders in this review are claims of that kind.

## Build and process code

- `package.json` names the app `substrate-ui-e2e`, "Live end-to-end test harness … in real Chrome"; the name has become a real directory (`~/Library/Application Support/substrate-ui-e2e`, which `release.sh`'s leak check names). Rename it as a decision, since the user-data path moves with it.
- `esbuild.config.mjs` builds `src/render/App.tsx`, which does not exist. Remove Dead Code.
- ESLint runs two rules, `id-length` and the envelope-kind ban, and excludes `harness/**`. `@typescript-eslint/recommended` is "not yet" on, and `eslint-plugin-react-hooks` is absent, though the window has many effects with partial dependency lists explained in comments.
- `electron-builder.config.js` lists the server's Python modules twice (`asarUnpack` and `files`). `packaged_app_smoke.ts`'s staleness list names `builder.py`, which does not exist (a missing path is skipped silently), and misses `signals_gen.py` and `substrate_boundary.py`, which ship. One list, read by all three.
- `scripts/relaunch.sh` kills by pattern with `kill -9`, and two of its four patterns (`npm exec electron`, `electron/cli.js`) match any Electron development process on the machine, against its own header and the project's rule to stop only pids it started. `lib/procs.ts` shows the scoped way.
- `scripts/sync-kernel.sh` rsyncs the kernel over the installed, signed bundle; `release.sh` in the same folder cites Apple TN2206 that nothing edits a bundle after signing. The working install then reports the release's kernel commit while running other code.
- `release.sh` is the strongest process code in the repository: clean trees, hermetic tests under an empty `HOME`, one build gated, the signature verified before and after, writes outside temp dirs failing the release.

## Code style

### History in comments, and headers that contradict their code

`server.py` has 283 comment and docstring mentions of a sprint or ticket number; blocks of 16 to 35 lines of history sit over a few lines of logic. A comment that tells what changed when is version control's job. Comments that contradict the code:

- **Server and window.** `server.py`'s module docstring describes a hand-run read API on port 8765. `_record_events_by_path`'s docstring allows `/tmp` while its code does not, on a security check. `_session_diff` says "against main" where the base has been HEAD since sprint 483. `main.ts`'s header describes port 8765 and a 3 s kill; the grace is 45 s.
- **Gates.** Five headers contradict their code: `editor_editing` says vim is the default, `tool_output_raw` and `tool_output_text` say cards are, `long_session_open` says it fails and accepts within 500 where its comment says 100, and `stream_reconnect` says it uses a real model.
- **Tests.** `test_file_encodings_462.py`'s docstring contradicts its table. `test_server.py`'s worktree test is named and commented as if sessions get worktrees; sessions run in their chosen folder, made a repository unless `make_repository: false` (`test_plain_folder_497.py`), and only reviews and builds get worktrees, under `sessions/wt/<run_id>`. `editor_quick_open.ts` 51 makes the same mistake. `git_workspace_label.ts` 3–4 is the one current statement.

Fix wrong text in place; history stays in git and the BLACKBOARD. Comments keep a requirement reference only where a line implements a contract.

### Compatibility code for callers in this repository

`PaneRegistry`'s 22 proxies; `openRecord`, an alias "kept for the two-shell parity harness"; `driverRoster`, "the flat legacy list" beside `driverGroups`; the roster's `"models"` key, "legacy consumers"; `_SESSION_PREFIXES` for endpoints deleted on 2026-10-08; `/api/agent`, which nothing in either repository calls (`test_server_agent_compat.py` and one composition test keep it alive, and the security argv test drives it). A change updates its callers in the same commit, so none of these serves a purpose. The record format's legacy readers (`LEGACY_PARK_REASONS`, `LEGACY_SESSION_END_REASONS`, the v0.2 and v0.3 session shapes) do, and stay.

### Smaller items

Function-local re-imports of names imported at the top (46 function-local imports in `server.py`, 23 from `substrate_boundary`; `from pathlib import Path as _Path`); stacked and detached doc comments; a person's name in code comments ("the picker-freeze rule Peter asked for"); `EMPTY_SNAPSHOT` written twice (the controller and `useController.ts`); `tsconfig.json` including a `tools` folder that does not exist.

## Carried bugs and found bugs

The port rule keeps these, each labelled as carried in its comment, each pinned by a spec or gate. Each is fixed in its own card that changes the named spec or gate on purpose. Removing a surface is a product decision the 2026-11-05 ruling reserves to the Architect.

| Item | Pinned by | Kind |
|---|---|---|
| First run shows a fixed session `s-1a04` and folder `~/Documents/substrate · default · created on bind` | `first_run_footer.ts` | Fake text |
| The export dialog draws `fix-race-in-metering · 244 ev`; nothing opens it; "export" only closes it | none | Dead surface |
| The Studio is inert ("coming soon…", opacity 0.4) yet ships a form, a canvas and buttons calling `/api/validate` and `/api/build`, routes the server no longer has; its text names `TopologyBuilder`, which kernel stage 11 removes | `studio_page.ts`, `page_signals.ts` (`inert: true`) | Dead surface |
| The assay page says "/api/assays returned an empty list" while it never calls the route; `loadAssays` has only a spec as caller | `assay_page.ts`, `assay_loads.spec.ts` | False statement |
| The workspace card shows branch `substrate/<pane>`, which no session has | — | Fake text |
| Relative times show fractional seconds ("11.5s ago") | `records.spec.ts` | Format |
| Settings says "the prototype renders dark" | — | Stale copy |
| The footer's rate-limit status line behind a design-tool prop | — | Fake text |
| The delegate card's descend control does nothing (F329) | — | Dead control |

Bugs this read found, each to be confirmed by the test named before its fix:

| Bug | Evidence | Confirming test |
|---|---|---|
| End-session from the dialog ends the registry's active pane, not the named one, when focus and `activePaneId` disagree | `Dialogs.tsx` 179–189, `pane_registry.ts` 83 | A two-pane gate |
| `BytesView` drops a form pick (and its signal) in a pane that is not shown | `BytesView.tsx` 47–58 | A two-pane gate |
| The inspector's find section shows the shown pane's query | `Inspector.tsx` 74–109 | A two-pane gate |
| Thinking rows open across sessions by equal seq | `ThinkingCard.tsx` 21 | A spec |
| A `bash` command opening `NAME=value` is read as a key | `tool_format.ts` `splitArg` | A two-line spec |
| A file write appends `FileWritten` before `os.replace`; a failed replace leaves the record claiming an edit that did not land | `server.py` 5533–5549 | A Python test with a failing replace |
| `recent-workspaces.json` is rewritten with no lock; two opens race | `_remember_workspace` | A Python test with two threads |
| `/think` loses an update under two quick switches | `setThink`, `think_switch.spec.ts` | Merge patch |
| `editor_selection_matches` passes untinted marks | the gate's constant | The gate with a planted untinted mark |
| `packaged_app_smoke` misses changes to two shipped modules | its staleness list | A planted change |
| Two checker rules share `S8`; T4 names retired tags | `invariants.ts`; `current.json` | The vocabulary proposal |
| A rotted skipped live test | `test_driver_profile_120.py` 203–262 | Running it |

## Existing code to imitate

`derive/` is a real functional core: pure functions, each with a spec, most of them decision tables; `search.ts` states that the server computes match ranges in UTF-16 units so the page matches nothing itself, which is the right split. `keymap.ts` is a pure `windowKey(ev, ctx)` with its effect run by the caller. `store.ts` is a minimal external store with its contract pinned. `instrumentation/sdd.ts` is typed by tag at compile time, which is the vocabulary's commitment 2 enforced by the compiler. `KIND_DISPOSITION` is exhaustive over a generated union. `client.ts` is a port with tagged-union results. `gen_kinds.py` and `gen_signals.py` with their stale checks are the mechanism every retyped set should use. `electron/invariants.ts` is a runtime-verification monitor every launch runs. The three-lens editor gates, route planting for paths the server never takes, main-process stubs for dialogs, privacy greps over every trace file, fault planting across every process (`fault_signals.ts`), and git as an independent oracle are the patterns new gates should copy. `lib/scratch.ts` (Meszaros's Fresh Fixture), `lib/procs.ts` (process discovery scoped to a launch) and `lib/server.ts` (a process group, real failure modes by signal) are the process discipline the dev scripts lack. On the server, the shutdown sequence, the signal handler and the parent-death watchdog are correct and cited; `_session_file_write`'s compare-and-swap by `base_sha256` is HTTP's `If-Match` pattern; the Host and Origin checks are the standard DNS-rebinding and CSRF defences. `release.sh` is the release discipline the rest of the process code should meet.

## The standard implementation

The record is the event log, every read is a projection, and each process has one job, as the connection design states. On top of that:

- Every boundary has a type: request and response Structs on the server, generated TypeScript types with decoders in the window, typed fields on the record for every fact a producer has in hand, and one generated table for every closed set.
- The window has one composition root passing `WindowServices` through a context. Focus has one owner, each action names its pane, and each area computes its own view from a consistent snapshot. The editor is a model per pane with a command module.
- The transcript fold is a pure reducer shared with the record host.
- Styles are stylesheets over generated tokens.
- The gates run from a manifest with explicit tiers, reach the app through one test seam and declared test ids, read the record through one reader, and grade against independent oracles.

```
electron/
  main.ts            lifecycle: windows, menu, quit; no file reads on the hot path
  trace.ts           the trace writer (one schema with the server's and the window's)
  server_process.ts  spawn, typed JSON handshake, supervision
  record_host/       utility process: record streams, folds, file service, ptys, discovery
  commands.gen.ts    the command table: menu, preload channels, keys, settings list
  checker/           the runtime checker, rule ids generated from the vocabulary
server/              the kernel's daemon only: four route families
  app.py             composition root, App with a required registry
  routes.py          one table: method, pattern, handler, area
  sessions.py  records_stream.py  topologies.py  mcp.py
  wire.py            request and response Structs; schema exported for the generator
web/
  services.ts        WindowServices: registry, clients, stores; passed by context
  vm/
    fold.ts          the transcript reducer (shared with the record host)
    effects.ts       requests run after a drain
    controller/      lifecycle, slash table, interrupt, stream; composed
    wire.gen.ts      response types and decoders
  app/
    tokens.gen.css   the palette as custom properties
    editor/model.ts  per-pane buffers and groups
    editor/commands.ts
    areas/           each area: component, selector, stylesheet
harness/
  gates.json         every gate, its tier, its runner
  lib/seam.ts        the test seam's client; lib/record.ts the one record reader
  test_ids.ts        declared data-* attributes
```

The kernel side of each change is stated in the sequence. In short: typed tool-result and failure fields on the record; attachment `by_reference`; the tool catalog and kind categories exported for generation; the turn index read without redeeming blobs; the language producer writing its window values; and the consumer contract tests that move from this repository to the kernel's.
