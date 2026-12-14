# PLAN — the master refactor, controller layer

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md` (its section 6 rulings bind this
plan). Part: `../coverage/reading/part-controller-1.txt`, 38 files, 5,712 lines.*

**Read in full: 38 of 38 files.** Each file was read whole with `Read`, with no offset, limit or
grep excerpt standing in for it. The earlier draft of this plan was checked against that read and
not used as a source. Its line numbers came from a concatenated file and do not match the files
(`pane_registry.ts:312` in a 148-line file; `stream_fold.ts:628–632` in a 405-line file;
`session_work.ts:773` in a 104-line file). This text replaces all of them. The draft also miscounts
three things: there are ten host interfaces, not nine (`host.ts:9–182`); `SessionController` has 41
forwarding methods, not 43 (`session_controller.ts:196–238`); `PaneRegistry` has 23 proxy methods,
not 22 (`pane_registry.ts:125–147`).

Line counts at 100 columns come from `awk` over each file: a line over 100 columns counts as
`ceil(length/100)` lines. Estimates for the target modules use the same measure.

## 0. What the layer is

The controller is the part of the surface that holds, for each pane, a View of one RunRecord,
the person's Input into that RunRecord, and the RunRecord's life (open, attach, end, dispose). It has no DOM
and no React. Today it is `web/vm/`. A `SessionController` wires ten collaborators through ten
host interfaces. A `PaneRegistry` keys controllers by pane. Beside them sit the page's transport,
the signal emitter, the generated vocabulary and two display settings.

These facts from the read fix the target's shape:

- **Per-record state has six owners.** `StreamFold` holds `lastSeq`, `seenSeqs`, `rowSeqs`, the
  queue and `activityOutstanding` (`stream_fold.ts:32–68`). `RowState` holds six fields
  (`host.ts:184–203`). `Turns` holds `waitingEchoes`, `saveWarnings` and `ackPending`
  (`turns.ts:24–31`). `SessionWork` holds `childrenSeen` (`session_work.ts:15`), and `Attach` holds
  `endedEmittedFor` (`attach.ts:26`). The snapshot holds the collections. `Attach.resetRecord`
  (`attach.ts:343–351`) clears part of this state. Three literal snapshot resets
  (`attach.ts:84–117`, `144–172`, `229–278`), one partial reset (`attach.ts:204`) and
  `EMPTY_SNAPSHOT` (`empty_snapshot.ts:8–59`) repeat the field list by hand.
- **The echo of an Input is settled in three places.** `sendTurn` writes it (`turns.ts:57–66`).
  `foldUserMessage` matches it, using the arrays `Turns` lends out (`rows_turn.ts:44–58`).
  `processEnvelope` acknowledges the turn (`stream_fold.ts:274–278`), using `Turns.ackPending`
  through `FoldHost`.
- **A record is followed two ways.** `StreamFold.attachStream(sessionId)` has a cursor and a 1 s
  reconnect (`stream_fold.ts:103–136`). `Attach.attachRecordRoot` passes `-1` and never reconnects
  (`attach.ts:181–186`).
- **The registry keys controllers by pane** (`pane_registry.ts:43`, `new Map<number,
  SessionController>()`), so two panes on one record open two streams.
- **`turnIndex`, `parkReason` and `turnFailure` have more than one writer.** `turnIndex` is bumped
  by `sendTurn` (`turns.ts:68`), rolled back on refusal (`turns.ts:99`), raised from the record
  (`stream_fold.ts:280`) and set by attach (`attach.ts:91`, `147`, `245`). `parkReason` is cleared
  by `sendTurn` (`turns.ts:68`) and by `foldUserMessage` (`rows_turn.ts:38`), and set by `foldPark`
  (`rows_turn.ts:153`). The target separates the turn the person sends next, which belongs to
  `Input`, from the turn the record has reached, which belongs to `RecordView`.

## 1. The target

The layer's root becomes `web/controller/`, because "vm" is not a word. In the tables,
`vocabulary/` means `web/vocabulary/`, `signals` means `web/instrumentation/` and `transport` means
`web/transport/`. "May import" lists everything a module may import; anything else is forbidden,
and the checks in section 3 hold that.

Master plan section 4 says View replaces "snapshot" wherever the word names a projection. The
earlier draft's `PaneSnapshot` therefore becomes `PaneView`, and `snapshot()` becomes `view()`.

### 1.1 The controller (`web/controller/`)

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `index.ts` | the layer's public face | which module holds which export | none | every module in this table | 35 |
| `run_controller.ts` | `RunController`: the View of one RunRecord for the panes bound to it | how the parts are wired; listeners do not run during a frame's batch | the `PaneView` object, listener set, event-listener set | every module below except `index.ts` and `binding/` | 170 |
| `pane_view.ts` | `PaneView`: the read model a pane draws | which part owns which field; the empty value is the parts' empty values joined | none (types and `emptyPaneView()`) | `record_view/record_types.ts`, `run_record/run_record_types.ts`, `projections/projection_types.ts`, `input/input.ts` | 70 |
| `record_view/record_view.ts` | `RecordView`: the View of one record | in-place growth of the collections and their four versions; what one reset clears; the minting of local row seqs | `transcript`, `rawEnvelopes`, `progressByCallId`, `resultByCallId`, the four versions, `envelopeCount`, `workspaceChangeCount`, `lastUserMessage`, `lastTurnEnd`, `turnToolCount`, `turnLiveToolName`, `recordTurnIndex`, `parkReason`, `endedReason`; row seqs, outstanding calls, open call keys, harness tool names, reply and thinking rows, delegate calls, last compaction cut, ended-emitted flag, `seenSeqs` (the index over `rawEnvelopes`, cleared with it: `stream_fold.ts:35–36`) | `record_types.ts`, `row_table.ts`, `frame_batch.ts`, `vocabulary/`, `signals` | 300 |
| `record_view/record_follower.ts` | `Follower`: reading a growing record from a cursor | the cursor, the 1 s reconnect, how an `end` differs from a drop | the stream's unsubscribe, the cursor, the reconnect timer, `connection` (closing on a session's end goes through `Follower.close(reason)`, `attach.ts:330`, so it stays the one writer) | `record_types.ts`, `transport/substrate_client.ts`, `vocabulary/`, `signals` | 130 |
| `record_view/frame_batch.ts` | `FrameBatch`: the queue of envelopes drawn once per frame | the 8 ms budget, the queue's compaction at 1,024 taken slots, the per-frame batch signals, skip reasons | queue and head, frame request id, chunk buffer, dirty flags, batch counters | `record_types.ts`, `row_table.ts` (disposition only), `vocabulary/`, `signals` | 170 |
| `record_view/row_table.ts` | the table from Event kind to its row projection, and each kind's disposition | which kinds draw a row and which are hidden; the legacy reason names | none (constant tables) | `record_types.ts`, `turn_rows.ts`, `tool_rows.ts`, `notice_rows.ts`, `vocabulary/` | 130 |
| `record_view/turn_rows.ts` | the rows of a turn: start, message, reply, thinking, return, end | how fragments join into one row by `turn:step`; where a recorded message lands (asks `InputConfirmations`) | none (writes through `TranscriptPort`) | `record_types.ts`, `model_error_summary.ts`, `vocabulary/`, `signals` | 190 |
| `record_view/tool_rows.ts` | the rows of a tool call: call, progress, result | the call key `callId@seq` that pairs them across turns | none (through the port) | `record_types.ts`, `vocabulary/` | 145 |
| `record_view/notice_rows.ts` | the rows of the record's notices | each notice's wording | none (through the port) | `record_types.ts`, `vocabulary/`, `signals` | 175 |
| `record_view/model_error_summary.ts` | a model failure's text, shortened | the error patterns matched | none | nothing | 46 |
| `record_view/record_types.ts` | `RecordEnvelope`, `TranscriptRow`, `TranscriptRole` (all nine roles), `isToolCallRow`, `isToolResultRow`, the `TranscriptPort` and `InputConfirmations` interfaces | the row's shape | none | `vocabulary/` | 110 |
| `input/input.ts` | `Input`: an external event on a RunRecord, or a cancel of a Producer | the echo and its identity; the save before sending; the acknowledgement rule (the record's `UserMessage` or the POST's return, whichever is first); the interrupt tiers and their wording | waiting echoes, save warnings, pending acknowledgement, before-send hook, `nextTurnIndex`, `turnFailure`. Open-on-first-send and resume-on-send (`turns.ts:44–53`) go through a `SendPreconditions` port that `Input` declares and `RunController` implements (`ensureOpen()`, `resumeIfEnded()`), so `Input` imports no `run_record/` module | `input.ts` (types), `record_view/record_types.ts`, `vocabulary/`, `signals`, `transport/substrate_client.ts` | 260 |
| `input/manifest_edit.ts` | `ManifestEdit`: an Input that edits the RunRecord's manifest | `driver_params` is replaced whole, so a change to one key reads the current params first; before open, a pick rides the open | `sessionName`, `bundleSlug`, `length`, `tone`, `handoff`, `think`, `reasoningEffort`, `languageEnabled`, and the bound session's `driver` | `input.ts` (types), `record_view/record_types.ts`, `vocabulary/`, `signals`, `transport/substrate_client.ts` | 200 |
| `input/slash_commands.ts` | `SlashCommands`: the one table the menu, `/help` and the dispatch share | the command table and how a line is routed | none (calls `Input`, `ManifestEdit` and the ports passed in) | `input.ts` (with its types), `manifest_edit.ts`, `record_view/record_types.ts`, `vocabulary/`, `signals`, `web/display_settings/` | 265 |
| `run_record/session_lifecycle.ts` | `SessionLifecycle`: open, attach, end and dispose of one RunRecord | the order of open (request, reset, follow); a session id resolves to a record root before following starts; an ended session stays bound and resumable; the 2 s wait for `SessionEnded`; a topology spec is validated before it is built and launched as a RunRecord (`studio.ts`, folded in: posting a spec launches a RunRecord) | `sessionId`, `workspacePath`, `workspaceShape`, `viewOnly`, `lastError` | `record_view/record_view.ts`, `record_view/record_follower.ts`, `run_record_types.ts`, `vocabulary/`, `signals`, `transport/substrate_client.ts` | 230 |
| `run_record/session_form.ts` | `SessionForm`: an unbound pane's initials | which picks are allowed before open; the sign-in card's trigger | `driverVersion`, and the pre-open `driver`, `bundleSlug`, `length`, `tone` and `workspacePath` | `run_record_types.ts`, `record_view/record_types.ts`, `vocabulary/`, `signals`, `transport/substrate_client.ts` | 110 |
| `run_record/run_listing.ts` | `RunListing`: the runs, children and background tasks under a session | the poll periods (tasks 3 s, runs 2 s, children 500 ms) and when each stops | `backgroundTasks`, `runs`, children seen, three timers | `run_record_types.ts`, `vocabulary/`, `signals`, `transport/substrate_client.ts` | 120 |
| `run_record/run_record_types.ts` | `RunRecord`, `ParentLink`, `OpenSessionRequest`, `OpenSessionAck`, `BackgroundTaskRow`, `RunRow`, `RunSessionRow` | the wire shape of a RunRecord | none | `vocabulary/` | 90 |
| `projections/kernel_projections.ts` | `KernelProjections`: the kernel's Views of a record, requested by record root | language requests within 200 ms collapse to one; only the latest answer applies | `language`, `languageOff`, `languageClearedSeq`, `languageOpenTick`, `topologyGraph`, request counter, timer | `projection_types.ts`, `vocabulary/`, `signals`, `transport/substrate_client.ts` | 95 |
| `projections/projection_types.ts` | `TopologyGraph`, `ProducerNode`, `TriggerEdge`, `RouteEdge`, `LanguageView` and its parts; `topologyGraphFrom` | the graph's wire parse | none | nothing | 135 |
| `catalog/catalog.ts` | `Catalog`: the machine's lists, one per window | which lists are kept in the View and which are returned to the caller | `driverRoster`, `driverDefault`, `driverGroups`, `cliVersions`, `reasoningLevels`, `cliLoginSupported`, `liveSessions`, `recentWorkspaces`, `bundleRoster` | `catalog_wire.ts`, `vocabulary/`, `signals`, `transport/substrate_client.ts` | 160 |
| `catalog/catalog_wire.ts` | the daemon's catalog answers and their parse | the server's field names | none | nothing (its types, `SessionRow` and `Assay*` among them, move into it from `types.ts:91–166`) | 175 |
| `binding/pane_registry.ts` | `PaneRegistry`: Bindings of panes to RunRecords, keyed by record root | one `RunController` per record root, shared by its panes and disposed when its last pane leaves; the per-pane link to main | record-root → controller map, pane → record-root map, active pane, the window's one `Catalog`, listener sets | `run_controller.ts`, `catalog/catalog.ts`, `transport/substrate_client.ts` | 160 |

A shared `RunController`'s `Follower` does not ride on any one pane's client: `releasePaneClient` closes a pane's client when the pane goes (`electron_client.ts:124–129`, called from `pane_registry.ts:76–83`). Under master ruling 13 the window host keeps one stream per record root, so the `Follower` takes a record-scoped client from the window link, and a pane's client carries only that pane's requests. Card 19 asserts that dropping the first of two panes on one root leaves the stream open.

There are 24 modules (counted from the table's rows; `input_types.ts` merged into `input.ts`, `catalog_types.ts` into `catalog_wire.ts`, `topology_studio.ts` into `session_lifecycle.ts`: principle 3, a module with no decision and no state merges into its caller; the folder is `run_record/` because the glossary's noun is RunRecord (master section 4); there is no `Run` type and no `run/` folder). The largest are `slash_commands.ts` (about 265 lines), `input.ts` (about 260)
and `record_view.ts` (about 300). None is near 500.

### 1.2 Modules below the controller, in the surface

These files are in this part but are not the controller. Each goes where what it is puts it. Each
is imported by the controller and by the window or the editor, and imports neither.

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `web/transport/substrate_client.ts` | `SubstrateClient`, the port | what a pane's controller may ask of the daemon | none | `controller/record_view/record_types.ts` (type only) | 40 |
| `web/transport/pane_port_client.ts` | the `SubstrateClient` over a pane's port to its window host | the queue before the port arrives; deadlines counted from the call; the close handshake | the per-pane client table, its queue, streams and held requests | `substrate_client.ts`, `daemon_answer.ts`, `route_family.ts`, `web/instrumentation/`, `web/vocabulary/`, `electron/link/host_protocol.ts` (type only) | 440 |
| `web/transport/window_link.ts` | the page's end of the window-level port | the same, for requests that belong to no pane | port, window id, queue, pending requests, event streams | `route_family.ts`, `web/instrumentation/`, `web/vocabulary/`, `electron/link/host_protocol.ts` (type only) | 450 |
| `web/transport/daemon_requests.ts` | `daemonFetch`, `daemonEvents`, `WindowEventSource` | which path a window-level request takes (the window host or the browser) | the event source's state | `substrate_client.ts`, `window_link.ts` | 160 |
| `web/transport/route_family.ts` | a request's family, deadline, and whether it outlives its pane | the deadline table and its grounds | `ROUTE_DEADLINES_MS` | `web/vocabulary/` | 206 |
| `web/instrumentation/signal_emitter.ts` | the window's signal emitter | the buffer cap of 10,000; the record number across reloads; the batched send to main | buffer, `proc_seq`, pending native batch, lost count | `vocabulary_loader.ts`, `web/vocabulary/` | 166 |
| `web/instrumentation/vocabulary_loader.ts` | the locked signal vocabulary as a typed table | the lock file's shape | none | the lock JSON | 33 |
| `web/vocabulary/signals/` | the locked signal vocabulary (`versions/current.json`, proposals, unemitted) | the contract every signal is checked against | the lock files | nothing | data |
| `web/vocabulary/envelope_kinds.gen.ts` | generated Event kinds | generated | none | nothing | 52 |
| `web/vocabulary/controls.gen.ts` | generated control positions | generated | none | nothing | 43 |
| `web/vocabulary/statuses.gen.ts` | generated status enums | generated | none | nothing | 22 |
| `web/vocabulary/language_measures.gen.ts` | generated language catalog | generated | none | nothing | 125 lines, 292 at 100 columns |
| `web/display_settings/tool_output_mode.ts` | the one setting that opens or closes every tool card | the flip's generation count | the shared store | `web/instrumentation/`, `web/vocabulary/` | 77 |
| `web/display_settings/tool_view.ts` | how a tool call draws its output | none beyond the store | the shared store | nothing | 64 |

There are 13 modules. The page reaches the daemon one way: over the window host's link (`pane_port_client.ts`, `window_link.ts`, `daemon_requests.ts`). The direct path, `BrowserSubstrateClient`, `browserFetch` and `browserEvents` (`client.ts`), is the path the page used before the window host existed (`fetch_json_parity.ts:4`). It is a second copy of the same job, and card 10 deletes it, with the three harnesses that hold the two copies equal (`fetch_json_parity.ts`, `daemon_fetch_parity.ts`, `daemon_events_parity.ts`).
`pane_port_client.ts` and `window_link.ts` are the closest to the size cap: 477 and 448 lines at
100 columns today. `signals.gen.ts` is not in the reading part but is mapped here (section 2):
it is generated vocabulary that the controller, the window and the instrumentation read, so it moves
with the other generated files to `web/vocabulary/signals.gen.ts` in card 1. Generated files are
exempt from the size and width checks under the master's ruling on generated files; check 3 holds
that exemption by name.

`window_link.ts` and `pane_port_client.ts` stay in `web/transport/`. Each is the page's end of a
port: it listens on `window` for the port (`window_link.ts:12-16`), builds a `Response` for its
caller (5-10), emits the page's signals through `web/instrumentation/` (`window_link.ts:42`,
`electron_client.ts:33`) and is compiled under the page's `tsconfig.json` (`include: ["web",
"tools"]`). None of that is the host's. What both ends share is the message shapes (`op`, `ev`, `id`),
which today each end declares in its own comments and types. The hosts-workspace plan declares them
once, in `electron/link/host_protocol.ts`, with no runtime import of `node:` or `electron`; the two
page modules import its types with `import type` and nothing else from `electron/`.

## 2. The mapping

There is one row per file in the part, with paths exactly as listed. A move is the same code at a
new path or under a new name, and is checked as a move.

| Path | Goes to | Action and reason |
|---|---|---|
| `substrate-ui/web/vm/client.ts` | `web/transport/substrate_client.ts`, the `SubstrateClient` type only; `BrowserSubstrateClient`, `browserFetch`, `browserEvents` deleted | Move (card 1). Card 10 deletes the direct path, a second copy of the window host's link. Card 15 merges `streamRecord` and `streamRecordByPath` (38–39, 98–108) into `followRecord(recordRoot, sinceSeq)`. It is the page's transport, not the controller. |
| `substrate-ui/web/vm/controller/attach.ts` | `OpenSessionRequest` (11–23) → `run_record/run_record_types.ts`; `openSession` (30–122), `attachRun` (126–135), `attachRecordRoot` (141–187), `attachExisting` (196–285), `endSession` (287–318), `closeStreamOnEnd` and `forceClose` (326–341) → `run_record/session_lifecycle.ts`; the resets (84–117, 144–172, 204, 229–278) and `resetRecord` (343–351) → `RecordView.reset()` and each part's `empty()`; `openRecord` (191) deleted in card 21 | Rewrite (cards 11, 15, 21). The bound RunRecord gets one owner, and the reset belongs to the record. Defects in cards 5 and 7. |
| `substrate-ui/web/vm/controller/catalog_reads.ts` | `loadDriverRoster`, `loadLiveSessions`, the assay, workspace, by-workspace and bundle reads (12–37, 53–145) → `catalog/catalog.ts`; `loadTopologyGraph` (39–51) → `projections/kernel_projections.ts` | Move (card 3); card 17 rewrites its holder. The catalog is the machine's, not a pane's. The topology graph is a projection of one record. |
| `substrate-ui/web/vm/controller/empty_snapshot.ts` | each part's `empty()`; `emptyPaneView()` in `pane_view.ts` joins them | Delete in card 11. It is a hand-kept copy of the field list, and its indentation at 24–27 shows it was pasted from an attach reset. |
| `substrate-ui/web/vm/controller/host.ts` | `SnapshotHost` (9–20) → `RunController`'s `ViewStore` (read, patch, emit); `RowHost` (126–157) and `FoldHost` (159–182) → `TranscriptPort` in `record_types.ts`; `RowState` fields (184–203) → `RecordView`; `TurnAttachment` and `SendTurnOptions` (34–41) → `input/input.ts`; `SessionWorkHost`, `LanguageHost`, `TurnsHost`, `AttachHost`, `PicksHost`, `SettingsHost` and `SlashHost` deleted | Rewrite (cards 4, 12). There are ten interfaces, one per caller, and `controlRow` is declared four times (25–26, 30–31, 44–45, 96–97): this breaks principle 5. |
| `substrate-ui/web/vm/controller/kind_disposition.ts` | `record_view/row_table.ts` | Move (card 2). The disposition table and the row table answer one question, "what does this kind draw", and are read together (`rows.ts:47`, `stream_fold.ts:345`). |
| `substrate-ui/web/vm/controller/language.ts` | `refreshLanguage` and `loadLanguage` (9–36) → `projections/kernel_projections.ts`; `setLanguage` (41–51) → `input/manifest_edit.ts` | Move (card 3). The language view is a kernel projection the controller asks for. The switch is a manifest edit (a PATCH). |
| `substrate-ui/web/vm/controller/model_error.ts` | `record_view/model_error_summary.ts` | Move (card 2), under a name that says what it returns. |
| `substrate-ui/web/vm/controller/picks.ts` | `run_record/session_form.ts`; the mid-session branch of `pickDriver` (34–36) → `ManifestEdit.setDriver` | Move (card 3); card 6 fixes that branch. The picks are an unbound pane's form. `cliLoginSupported` is read from `Catalog`. |
| `substrate-ui/web/vm/controller/rows.ts` | `record_view/row_table.ts` | Move (card 2). Its fold functions are renamed `project…`. |
| `substrate-ui/web/vm/controller/rows_notice.ts` | `record_view/notice_rows.ts` | Move (card 2), with renamed functions. Card 9 removes its use of `seq: env.seq - 0.5` (127). |
| `substrate-ui/web/vm/controller/rows_tool.ts` | `record_view/tool_rows.ts` | Move (card 2). The delegate-call bookkeeping (35–38, 106–112) reads `RecordView` fields after card 4. |
| `substrate-ui/web/vm/controller/rows_turn.ts` | `record_view/turn_rows.ts`; the echo match (44–58) → `input/input.ts` behind `InputConfirmations` | Move (card 2); card 13 rewrites the echo. The `ModelError` row at `env.seq - 0.5` (164) goes in card 9. |
| `substrate-ui/web/vm/controller/session_work.ts` | `run_record/run_listing.ts` | Move (card 3). `childrenSeen` gets its own `reset()` (card 5); the timers get `dispose()` (card 8). |
| `substrate-ui/web/vm/controller/settings.ts` | `input/manifest_edit.ts`; `controlRow` (109–115) and `noteLine` (14) → `TranscriptPort.appendNote(text, refused)` | Move (card 3). Every action here edits the manifest. The note row is the record View's to place. |
| `substrate-ui/web/vm/controller/slash.ts` | `input/slash_commands.ts` | Move (card 3). It routes a typed line to an Input, a manifest edit or a display setting. |
| `substrate-ui/web/vm/controller/stream_fold.ts` | `trimStreamText`, `writeProgress`, `sealProgress`, `appendTranscript`, `processEnvelope` (22–29, 264–335, 354–404) → `record_view/record_view.ts`; `attachStream`, `bindStream`, `closeStream`, `cancelReconnect`, `handleStreamClose`, `handleStreamError`, `lastSeq` (32–33, `seenSeqs` 34–36 → `RecordView`; 80–90, 103–136) → `record_view/record_follower.ts`; the queue, `takeEnvelope`, `drainBatch`, `flushBatch`, `beginBatch`, `emitBatchSummaries`, `noteSkipped` (13–20, 40–65, 98–101, 138–262, 337–352) → `record_view/frame_batch.ts`; the ack (274–278) → `input/input.ts` | Rewrite (cards 4, 13, 15). The class makes three decisions: following, framing and viewing. Its two copies of the activity logic (285–309 in the drain, 310–331 outside it) become one. |
| `substrate-ui/web/vm/controller/studio.ts` | `run_record/session_lifecycle.ts` | Move (card 3). It posts a spec and holds no pane state. |
| `substrate-ui/web/vm/controller/turns.ts` | `input/input.ts`; `BeforeTurnResult` (12) → `input/input.ts` as `BeforeSendResult`; `setBeforeTurn` (19) → `Input.setBeforeSend` | Move (card 3); card 13 rewrites it to take the echo match and the acknowledgement. The local seqs it mints (57–58, 101, 141, 170) go through `RecordView` in card 9. |
| `substrate-ui/web/vm/controller/wire.ts` | `OpenSessionAck` (8–18) → `run_record/run_record_types.ts`; `ModelsRoster`, `SessionBuckets`, `RawSession`, `RecentWorkspaceRow`, `RawBundleRow`, `rowFrom`, `isRecord`, the assay parses and `rosterFrom` (20–169) → `catalog/catalog_wire.ts`; `topologyGraphFrom` (171–217) → `projections/projection_types.ts` | Move, split by owner (card 3). |
| `substrate-ui/web/vm/controls.gen.ts` | `web/vocabulary/controls.gen.ts` | Move (card 1). It is generated kernel vocabulary read by the controller and the window. `scripts/gen_kinds.py`'s output path changes with it. |
| `substrate-ui/web/vm/daemon.ts` | `web/transport/daemon_requests.ts` | Move (card 1). It is the window's and the editor's door to the daemon, and the controller does not import it. It has no SPDX header (line 1); the move adds one. |
| `substrate-ui/web/vm/electron_client.ts` | `web/transport/pane_port_client.ts`; `readAnswer`, `unanswered`, `refusal` and `readBody` (65–103) share `web/transport/daemon_answer.ts` | Move (card 1); card 10 dedupes the reader. Card 15 merges the `stream` and `stream_path` ops (40–41, 209–215). |
| `substrate-ui/web/vm/envelope_kinds.gen.ts` | `web/vocabulary/envelope_kinds.gen.ts` | Move (card 1). The generator's path changes. |
| `substrate-ui/web/vm/index.ts` | `web/controller/index.ts` | Rewrite (card 12). It exports only `RunController`, `PaneRegistry`, `PaneView` and the types a pane reads. Transport is imported from `web/transport/`. |
| `substrate-ui/web/vm/instrumentation/sdd.ts` | `web/instrumentation/signal_emitter.ts`; `snapshot()` (131–133) renamed `bufferedSignals()` | Move (card 1). Every part of `web/` emits, so it sits below the controller. "sdd" is not a word. |
| `substrate-ui/web/vm/instrumentation/vocabulary.ts` | `web/instrumentation/vocabulary_loader.ts` | Move (card 1), renamed so it does not collide with `web/vocabulary/`. |
| `substrate-ui/web/vm/kinds.ts` | the `EnvelopeKind` re-export (16–17) deleted, so importers use `web/vocabulary/envelope_kinds.gen.ts`; `TranscriptRole` (19–28) → `record_view/record_types.ts`; `Surface`, `GraphMode`, `RevealLevel`, `GraphDirection` (30–52) → the window-editor layer | Move, split by owner (card 1). Card 14 completes `TranscriptRole`. ESLint's raw-literal rule names the new homes. |
| `substrate-ui/web/vm/language_measures.gen.ts` | `web/vocabulary/language_measures.gen.ts` | Move (card 1). The generator's path changes. |
| `substrate-ui/web/vm/pane_registry.ts` | `binding/pane_registry.ts` | Rewrite (cards 19, 20). Keyed by record root; its 23 proxy methods (125–147) go. `paneLink` (19–22) stays per pane. |
| `substrate-ui/web/vm/signals.gen.ts` | `web/vocabulary/signals.gen.ts` | Move (card 1). Generated by `scripts/gen_signals.py` from the locked vocabulary (1,141 lines; exempt from size and width as a generated file). Card 1 changes `gen_signals.py`'s `TS_OUTS` (27) and the header it writes (32), and `scripts/read_trace.py`'s `VOCAB` (59), to the vocabulary's new folder. Its twin `electron/signals.gen.ts` stays where it is (Electron main plan, section 2). |
| `substrate-ui/web/vm/route_family.ts` | `web/transport/route_family.ts` | Move (card 1). It is transport policy. Card 15 removes the `records/by-path/events` rule (115). |
| `substrate-ui/web/vm/session_controller.ts` | `run_controller.ts` | Rewrite (cards 2, 12). It keeps the View object and its listeners, and wires the parts. Its 41 forwarding methods (196–238) go, because panes call the parts through `index.ts`. |
| `substrate-ui/web/vm/statuses.gen.ts` | `web/vocabulary/statuses.gen.ts` | Move (card 1). The generator's path changes. |
| `substrate-ui/web/vm/tool_output_mode.ts` | `web/display_settings/tool_output_mode.ts` | Move (card 1). It is a display preference that the transcript reads and `/fold` flips, and it sits below both. |
| `substrate-ui/web/vm/tool_view.ts` | `web/display_settings/tool_view.ts` | Move (card 1), for the same reason. |
| `substrate-ui/web/vm/tools/check-vocabulary-parity.ts` | the test-harness layer, `tools/check_vocabulary_parity.ts` | Move (card 1). It lints the whole repository (`SCAN_PATHS`, 51–62: web, electron, daemon, server.py) and is not controller code. `SCAN_PATHS`, `SELF` (68) and `GENERATED` (76) follow the moves. |
| `substrate-ui/web/vm/types.ts` | `RecordEnvelope`, `TranscriptRow`, `isToolCallRow`, `isToolResultRow` (13–63) → `record_view/record_types.ts`; `BackgroundTaskRow`, `RunSessionRow`, `RunRow` (66–89) → `run_record/run_record_types.ts`; `SessionRow`, `WorkspaceRow`, `Assay*`, `BundleRow` (91–166) → `catalog/catalog_wire.ts`; topology types (168–206) and `Language*` (317–351) → `projections/projection_types.ts`; `ConnectionState` (209) → `record_follower.ts`; `Snapshot` (212–315) → `pane_view.ts` as `PaneView` | Move, split by owner (card 3). |
| `substrate-ui/web/vm/window_link.ts` | `web/transport/window_link.ts` | Move (card 1). |

That is 39 rows: the 38 files of the part, and `web/vm/signals.gen.ts`.

## 3. The checks that hold the target

All of these run from `substrate-ui/`. Each card adds a check in the card that first makes it pass.

1. **Layer edges.** Add these to `.dependency-cruiser.cjs` `forbidden`, run by `npm run cycles`.
   They replace `controller-module-imports-controller` (`.dependency-cruiser.cjs:23–28`). The
   rules name the folders as they stand after stage 2 (window-editor M1–M7 move `web/app/` and
   `web/reveal/` into `web/{window,editor,views,surface}/`); the window-editor plan's check 1 holds
   the old folders empty.

   ```js
   { name: "controller-imports-no-window", severity: "error",
     from: { path: "^web/controller/" }, to: { path: "^web/(window|editor|views|surface)/" } },
   { name: "window-reads-controller-through-index", severity: "error",
     from: { path: "^web/(window|editor|views|surface)/" },
     to: { path: "^web/controller/", pathNot: "^web/controller/index\\.ts$" } },
   { name: "below-controller-imports-no-controller", severity: "error",
     from: { path: "^web/(transport|instrumentation|vocabulary|display_settings|workspace)/" },
     to: { path: "^web/(controller|window|editor|views|surface)/",
           pathNot: "^web/controller/record_view/record_types\\.ts$" } },
   { name: "record-view-imports-nothing-above", severity: "error",
     from: { path: "^web/controller/record_view/" },
     to: { path: "^web/controller/(input|run_record|projections|catalog|binding)/|^web/controller/(run_controller|pane_view|index)\\.ts$" } },
   { name: "input-imports-no-session", severity: "error",
     from: { path: "^web/controller/input/" },
     to: { path: "^web/controller/(run_record|catalog|binding|projections)/|^web/controller/(run_controller|index)\\.ts$" } },
   { name: "parts-import-no-controller", severity: "error",
     from: { path: "^web/controller/(record_view|input|run_record|projections|catalog)/" },
     to: { path: "^web/controller/(run_controller|index)\\.ts$|^web/controller/binding/" } },
   ```

2. **No cycle.** `npm run cycles`, and
   `! grep -E '"web/(controller|transport)/' .dependency-cruiser-known-violations.json`.
3. **Size and width.** `python3 scripts/check_file_size.py web/controller web/transport
   web/instrumentation web/display_settings web/vocabulary` (test harness part 1 T22) exits 0. It
   reads `git ls-files`, not the working tree, and skips `*.gen.ts` under the master's ruling on
   generated files. The width half, over tracked files only:
   `! git ls-files -- 'web/controller/*.ts' 'web/transport/*.ts' 'web/instrumentation/*.ts' 'web/display_settings/*.ts' ':!*.gen.ts' | xargs grep -nE '.{101}'`.
4. **The old names are gone.**
   `! grep -rnE "web/vm/|from \"(\\.\\./)+vm[/\"]|SessionController|StreamFold|RowState|attachRecordRoot|streamRecordByPath|empty_snapshot|PaneSnapshot|setBeforeTurn" web electron harness --include='*.ts' --include='*.tsx'`.
5. **One reset.** The record's literal field list appears once:
   `test "$(grep -rl 'rawEnvelopes: \[\]' web/controller)" = web/controller/record_view/record_view.ts`.
6. **One follow route.**
   `! grep -rnE "/api/session/[^\"]*/events|records/by-path/events" web --include='*.ts'` and
   `test "$(grep -rn 'followRecord(' web/controller | wc -l)" -eq 1`.
7. **Registry keyed by record root.**
   `grep -q "Map<string, RunController>" web/controller/binding/pane_registry.ts && ! grep -qE "Map<number, *RunController>" web/controller/binding/pane_registry.ts`.
8. **The word View.**
   `! grep -rniE "\\bfold(s|ed|ing)?\\b|snapshot|derive" web/controller --include='*.ts' | grep -v '"fold"\|"unfold"'`.
   The `/fold` command's own name is the one exception, and it is spelled as a string.
9. **One minter of local row seqs.**
   `test "$(grep -rn 'Math.round(Date.now())' web/controller | wc -l)" -eq 0` and
   `! grep -rnE 'seq - 0\.5|seq: -' web/controller`. The check tests minting, not the token `Date.now()`, which also ages a delegate call (`rows_tool.ts:35`) and stamps a failure (`turns.ts:106`).
10. **One path to the daemon.** `! git ls-files web | xargs grep -lE '\bfetch\(|new EventSource|BrowserSubstrateClient'` prints nothing.
11. **Types and tests.** `npm run typecheck`, `npm run lint`, `npx vitest run web/`,
    `npx tsx harness/vm_smoke.ts` and `npx tsx harness/golden_master.ts`.

## 4. The cards, in order

Each card has one owner of data, and fields move before functions. A rewrite names the specs and
gates that cover the code it rewrites. Every gate named here exists under `harness/shakeout/` or is
a `gate:` script in `package.json`; the read confirmed each path. A move is checked by checks 1–4
and 11, and by `vm_smoke.ts` and `golden_master.ts` passing unchanged.

**Card 1. Move the support modules below the controller.** Move `client.ts`,
`electron_client.ts`, `window_link.ts`, `daemon.ts` and `route_family.ts` to `web/transport/`.
Move `instrumentation/sdd.ts` and `instrumentation/vocabulary.ts` to `web/instrumentation/`. Move
the four `.gen.ts` files, `signals.gen.ts` and the locked vocabulary folder `signals/` (`versions/current.json`, `proposals.json`, `unemitted.json`) to `web/vocabulary/`, with `vocabulary_loader.ts`'s import (`vocabulary.ts:7`), its comment (line 4), the project `CLAUDE.md`'s vocabulary path, the generators' paths (`gen_signals.py:27, 32`) and `scripts/read_trace.py`'s `VOCAB` (59); together with the generators'
output paths. Move `tool_output_mode.ts` and `tool_view.ts` to `web/display_settings/`. Move
`tools/check-vocabulary-parity.ts` to the test-harness layer. Split `kinds.ts` as section 2 says,
and update ESLint's `no-restricted-globals` and `no-restricted-syntax` file lists. This card only
moves code. Checks 2 and 11; `gate:daemon-fetch`, `gate:daemon-events`, `gate:close-cancel`.

**Card 2. Rename the layer and its files.** `web/vm/` becomes `web/controller/`.
`session_controller.ts` becomes `run_controller.ts` (`SessionController` → `RunController`), and
`pane_registry.ts` becomes `binding/pane_registry.ts`. The row files go to `record_view/`, and their
25 `fold…` functions become `project…`. `model_error.ts` becomes `model_error_summary.ts`.
`kind_disposition.ts` and `rows.ts` become `row_table.ts`. This card only moves code; the page global is renamed in card 2a.

**Card 2a. Vocabulary: the words a View replaces (master ruling 17).** `window.__vm` and its
`snapshot()`, `LENS_CHANGED` and `data-lens-chip` are renamed in one vocabulary change with a version
bump in `web/vocabulary/signals/versions/`; the gates that read them follow in the same commit
(`harness/shakeout/lens_signals.ts`, `language_lens_views.ts`). The same version carries Electron
main's `hung` value of `RendererRecoveryOfferedReason` (Electron main EM-D2), so the vocabulary bumps
once in stage 8 and `gen_signals.py` regenerates `web/vocabulary/signals.gen.ts`,
`electron/signals.gen.ts` and `signals_gen.py` once. Traces written before the bump carry the old
tag: `scripts/read_trace.py` reads `LENS_CHANGED` today by looking each tag up in `current.json`
(59, 218), so it loads the version a trace's `APP_BOOTED.vocab_version` names (every version stays
in `versions/`) and an old trace reads as it did. A pytest over a committed pre-bump trace,
`tests/test_read_trace_old_vocabulary.py`, holds that. Checks 4, 8 and 11; `vm_smoke.ts`, `golden_master.ts`, `language_lens_views.ts`,
`lens_signals.ts`, `tests/test_signals_generated.py`.

**Card 3. Split the types and the wire file by owner, and move whole collaborators.** `types.ts`
and `wire.ts` split as section 2 says, and `Snapshot` becomes `PaneView`. `catalog_reads.ts` goes to
`catalog/catalog.ts`, still one per controller. `loadTopologyGraph` and `language.ts`'s fetch go to
`kernel_projections.ts`. `settings.ts` and `setLanguage` go to `manifest_edit.ts`. `picks.ts` goes
to `session_form.ts`, `session_work.ts` to `run_listing.ts`, `studio.ts` to `session_lifecycle.ts`,
`turns.ts` to `input.ts` and `slash.ts` to `slash_commands.ts`. Fields and functions move together,
unchanged. Checks 1 (all but the rules cards 12 and 13 make pass) and 11.

**Card 4. Fields: give each per-record field one owner.** Create `RecordView`, `Follower` and
`FrameBatch` with their fields only. Into `RecordView` go `StreamFold.rowSeqs` and
`activityOutstanding`, all six `RowState` fields and `Attach.endedEmittedFor`. `seenSeqs` goes to `RecordView`, beside the array it indexes. Into `Follower` go
`lastSeq`, `reconnectTimer` and `unsubscribeStream`. Into `FrameBatch` go the queue,
`queueHead`, `batchRafId`, `batchChunks`, the four dirty flags and the six batch counters. The
functions stay where they are and reach the fields through the new owners, until card 4a moves them. Checks 11;
`gate:drawing-free`, `npx tsx harness/shakeout/fold_frame_profile.ts`.

**Card 4a. Move: the functions follow the fields (stage 8, before card 15; added 2026-12-13, sprint 234).** Card 4 gave `RecordView`, `FrameBatch` and `SessionLifecycle` their fields and left every function in `web/controller/stream_fold.ts` (`wc -l`: 371) and `web/controller/attach.ts` (299); the owners hold `record_view.ts` 120 lines against an estimate of 300, `frame_batch.ts` 34 against 170, and `session_lifecycle.ts` 65 against 230. No later card moves them, and the plan's target has neither file: check 4 bans `StreamFold` and `attachRecordRoot`. Without this card the layer ends with two owners of one record's state, the complaint the goal makes. `StreamFold`'s fold, batch and count functions go to `RecordView` and `FrameBatch`; `Attach`'s `attachRun`, `attachRecordRoot`, `attachExisting`, `resetRecord` and the rest go to `SessionLifecycle` under the names they have, which card 21 renames. Moved lines pass `git diff --color-moved`. It follows card 16, which edits `stream_fold.ts:197` first. Gate that fails before: `test ! -e web/controller/stream_fold.ts && test ! -e web/controller/attach.ts` (both files exist); `npx tsx harness/golden_master.ts --compare`; `fold_cost_flat.spec.ts`; `reattach.spec.ts`; `run_panes.ts`.

**Card 5. Defect: state that survives a re-attach.** This was found by reading and has not been
observed. `resetRecord` (`attach.ts:343–351`) clears the open calls, the reply and thinking rows,
the waiting echoes, the compaction cut and the fold. It does not clear
`RowState.delegateCalls`, `SessionWork.childrenSeen`, `Turns.saveWarnings` or `Turns.ackPending`.
Only `attachExisting` clears the first two (`attach.ts:279–280`), and no path clears the last two.

Two failures follow. A pane that opens a new session, or attaches a record by path, while a
delegate call is open keeps `delegateCalls` non-empty. `refreshChildren` then re-arms its 500 ms
poll for the new session (`session_work.ts:64`, `71–73`) and announces any child created after the
old call's time. Separately, a stale `ackPending` whose turn index matches the next session's first
`UserMessage` writes `TURN_ACK` for a turn that session never sent (`stream_fold.ts:274–278`).

The fix makes every open and attach clear all four. Spec first:
`web/controller/__tests__/reattach.spec.ts` opens session A with an open delegate call, attaches B,
and asserts that no `/children` request goes out for B. Gates: `delegate_pane.ts`,
`turn_ack_after_attach.ts`, `resume_ended_session.ts`.

**Card 6. Defect: `/model` mid-session changes only the pane's chip.** This was found by reading.
`/model <name>` calls `pickDriver` (`slash.ts:89`). With a session bound, `pickDriver` only patches
the local `driver` (`picks.ts:34–36`) and emits `DRIVER_PICKED`; nothing goes to the server. The
command describes itself as "switch the model this session runs on" (`slash.ts:87`). The daemon's
PATCH accepts `driver` (`daemon/sessions/routes_edit.py:52`), but no PATCH is sent. The chip names
the new model while the next turn runs the old one.

The fix is `ManifestEdit.setDriver(name)`, which sends `PATCH {driver}`, patches the View from the
reply, and writes a control row the way `setControl` does (`settings.ts:41–52`). `SessionForm`
keeps the pre-open pick. Spec first: a vitest that binds a session, submits `/model x`, and asserts
one PATCH with `{driver: "x"}`. No gate covers this today. The card adds
`harness/shakeout/model_switch_mid_session.ts`. Gates: `controls_mid_session.ts`,
`model_chip_indicator.ts`, `driver_chip_on_resume.ts`.

**Card 7. Defect: a refused attach leaves the pane on a dead binding.** This was found by reading.
When `attachExisting` switches sessions, it closes the old stream and empties the transcript
(`attach.ts:202–205`) before it fetches the manifest. If the fetch fails, it sets `lastError` and
returns (`attach.ts:223–226`). `sessionId` still names the old session, with no stream and an empty
transcript. The next typed line posts a turn into the old session (`turns.ts:44–45`), whose rows
the pane no longer shows.

The fix fetches the manifest first and switches only on success, or else unbinds. The old rows
must not stay drawn under the new attach while the fetch runs (`attach.ts:199–201`), so the pane
hides the old transcript at once and keeps the old binding and stream until the fetch settles. Spec
first: a vitest with a client whose manifest GET fails, asserting that the old session is drawn and
followed again; and one whose GET is slow, asserting that no old row is drawn during the fetch. Gates: `record_open_signals.ts`, `refused_open.ts`, `resume_ended_session.ts`.

**Card 8. Defect: a dropped pane's timers outlive it.** This was found by reading.
`PaneRegistry.drop` (`pane_registry.ts:76–87`) calls `disconnect()`, which stops the stream, the
reconnect and the frame request (`stream_fold.ts:92–96`). Four timers keep running:
`SessionWork`'s tasks, runs and children timers (`session_work.ts:12–16`), `Language`'s 200 ms timer
(`language.ts:9`), and `endSession`'s 25 ms poll for up to 2 s (`attach.ts:311–315`). Each fires
later and calls `fetchJson` on a client that `releasePaneClient` has closed
(`electron_client.ts:125–130`). There the request answers `cancelled`, or, if the port never came,
waits in the queue to its deadline and writes `REQUEST_TIMED_OUT`.

The fix is `RunController.dispose()`, which calls each part's `dispose()`; the registry calls it
before it releases the client. Spec first: a vitest that drops a pane with a running task and
asserts no request after the drop. Gates: `gate:close-cancel`, `lifecycle_gates.ts`, `gate:fanout`.

**Card 9. Rewrite: one minter of local row seqs.** Twelve places mint a negative seq for a local row
from `-Math.round(Date.now())` with a hand-picked offset. They are the echo (`turns.ts:57`; its two warnings at 77 and 101 derive from the echo's seq), interrupt (`turns.ts:141`, `170`), slash (`slash.ts:59`, `91`, `102`,
`152`, `207`), the auth card (`picks.ts:66`), control rows (`settings.ts:111`) and rename
(`settings.ts:137`, `145`). Only the echo checks for a collision (`turns.ts:58`). Two control rows
in one millisecond share seq `-now-11`. A rename failure (`-now-7`) and an auth card (`-now-7`)
written in one millisecond also collide. `rowSeqs` and the transcript's identity both key on seq.

Two rows take fractional seqs from the record (`rows_notice.ts:127`, `rows_turn.ts:164`,
`env.seq - 0.5`) so that they sort before their envelope's row. `RecordView.localSeq()` becomes the
one minter. It counts down from -1 and is unique for the record's life. A row placed before an
envelope gets an explicit `before: seq` field instead of a fractional seq. Specs and gates:
`web/views/__tests__/record_folds.spec.ts` (a Views spec that feeds record arrays: run as a
downstream check, see section 5 item 6), `golden_master.ts`, `input_bar.ts`, `naming_sessions.ts`,
`cli_login_signals.ts`, `slash_menu.ts`. Check 9. The `before: seq` field changes the row's shape: the window layer's transcript sort must read it (a need in section 5, landing with this card, or the window's sort keeps fractional order until stage 9).

**Card 10. Delete: the page's direct path to the daemon.** `web/reveal.ts:44-46` picks between two clients at boot. The direct one, `BrowserSubstrateClient` with `browserFetch` and `browserEvents` (`client.ts:43-51, 68-117`), is what the page used before the window host (`fetch_json_parity.ts:4`, `daemon_fetch_parity.ts:4`), a second copy of the window host's link. The card deletes it, the boot choice, and the three harnesses that keep the copies equal: `fetch_json_parity.ts`, `daemon_fetch_parity.ts`, `daemon_events_parity.ts`, with their `package.json` scripts. The answer reading stays in `pane_port_client.ts`, its one home. Gates: `vm_smoke.ts`, `stream_resume`, `golden_master`. Check 10.

**Card 11. Rewrite: one reset.** Each owner gets `reset()` and `empty()`: `RecordView`,
`Follower`, `FrameBatch`, `Input`, `RunListing`, `KernelProjections` and `ManifestEdit`.
`SessionLifecycle` calls one `RunController.resetRun()`, which calls them all, then patches the
RunRecord's own fields from the manifest or the ack. The resets at `attach.ts:84–117`, `144–172`, `204`
and `229–278`, and `EMPTY_SNAPSHOT`, are deleted. `emptyPaneView()` joins the parts' `empty()`. The
`AuthPrompt` carry-over at open (`attach.ts:83`) stays, in `SessionLifecycle`. Behaviour is
preserved; card 5 already changed what is cleared. Specs and gates: `web/views/__tests__/record_folds.spec.ts` (downstream),
`vm_smoke.ts`, `golden_master.ts`, `resume_ended_session.ts`, `resume_after_two_ends.ts`,
`driver_chip_on_resume.ts`, `graph_model_lane_on_resume.ts`, `both_session_shapes.ts`,
`session_start_line.ts`. Check 5.

**Card 12. Rewrite: one interface per job.** Replace the ten interfaces in `host.ts` with three:

- `ViewStore` (read, patch, emit), which `RunController` implements;
- `TranscriptPort` (`append`, `replace(seq, row)`, `remove(seq)`, `appendNote(text, refused)`,
  `localSeq()`, `progress`, `sealProgress`), which `RecordView` implements;
- `InputConfirmations` (card 13).

Each part takes the store, the port and the parts it calls, by type. Today
`session_controller.ts:79–169` passes a bag of closures, with `controlRow` passed five times
(lines 90, 92, 95, 104 and through `Settings`). `run_controller.ts` drops its 41 forwarding
methods, and `index.ts` exposes the parts. Specs and gates: `slash_menu.ts`,
`slash_inline_hint.ts`, `slash_choice_keys.ts`, `slash_tab_complete.ts`,
`controls_mid_session.ts`, `length_tone_rows.ts`, `think_level.ts`, `naming_sessions.ts`,
`cli_login_signals.ts`, `session_action_signals.ts`, `action_signals.ts`. Check 1
(`parts-import-no-controller`).

**Card 13. Rewrite: the echo and the acknowledgement belong to the Input.** `Input` implements
`InputConfirmations.recorded(envelope): { replaces: number | null; warning: number | null }`, and
`RecordView` calls it for each `UserMessage`. `Input` holds the match (the oldest waiting echo with
this text, `rows_turn.ts:44–47`), the save warning's move (`rows_turn.ts:56–58`), and the
`TURN_ACK` rule (`stream_fold.ts:274–278`, `turns.ts:110–113`). `turn_rows.ts` asks it and moves
rows through the port.

`Input` alone writes `nextTurnIndex` and `turnFailure`. `RecordView` alone writes
`recordTurnIndex` (`stream_fold.ts:280`) and `parkReason`. `PaneView.turnIndex` is
`max(nextTurnIndex, recordTurnIndex)`, which is what the two writers compute today. Specs and gates:
`escape_interrupts_queued.ts`, `turn_ack_after_attach.ts`, `editor_save_on_send.ts`,
`turn_attachments_signals.ts`, `input_bar.ts`, `reply_interleave.ts`, `chat_one_turn.ts`,
`refused_open.ts`, `resume_ended_session.ts`. Check 1 (`input-imports-no-session`, `record-view-imports-nothing-above`).

`sendTurn` today opens a session when none is bound (`turns.ts:44`), clears `endedReason` and reattaches the stream before posting (`turns.ts:50–53`), and clears `parkReason` (`turns.ts:68`). After this card `Input` calls `SendPreconditions.ensureOpen()` and `resumeIfEnded()`, which `RunController` implements over `SessionLifecycle`, `RecordView` and `Follower`. The `parkReason` clear becomes `RecordView.noteTurnSent()`, called by `RunController` when `Input` reports a send; it keeps Esc able to interrupt after a send (`rows_turn.ts:36–38`).

One writer per field after this card: `endedReason` is written only by `RecordView` (`markEnded(reason)` and `clearEnded()`, called by `SessionLifecycle` at `attach.ts:330` and by `resumeIfEnded`); `connection` only by `Follower` (`attach.ts:182–185` and 330 go through `Follower`); `driver` and `bundleSlug` of a bound RunRecord only by `ManifestEdit`, which `SessionLifecycle` hands the ack or manifest to (`attach.ts:87–88`, `232`) through `ManifestEdit.load(manifest)`. The vitest for this card asserts each field's writer by a spy on `ViewStore.patch` keyed by part.

**Card 14. Defect: the role enum lacks three roles the rows use.** `TranscriptRole`
(`kinds.ts:19–26`) names six roles. `TranscriptRow.role` (`types.ts:26`) allows nine. The rows
write `"system"` (for example `rows_notice.ts:20`) and `"thinking"` (`rows_turn.ts:109`) as raw
strings, and no code writes `"compacted"`: `TranscriptCompacted` draws as `"system"`
(`rows_notice.ts:102`). The fix gives the enum all the roles written and deletes `compacted`. The
row files and their readers in `web/views/transcript/` (`TranscriptRow.tsx`, `text_reveal.ts`, `transcript_row_index.ts`, today `Row.tsx`, `reveal_text.ts`, `row_index.ts`; moved there by window-editor M4, which this card needs) use the enum, and `TranscriptRow.role` is
`TranscriptRoleValue`. Specs and gates: `web/views/__tests__/record_folds.spec.ts` (downstream), `golden_master.ts`,
`reply_interleave.ts`.

**Card 15. Defect and rewrite: one Follower, by record root.** This is synthesis 7, defect 1. A
run's pane, a record opened from the dialog and a deep link are followed by path with no cursor:
`attach.ts:181` passes `-1`. They do not reconnect: `onError` (`attach.ts:185`) sets
`RECONNECTING` and stops. A drop is also recorded as `RECORD_OPENED` refused if it comes first. Needs card 4a: the Follower is written in the owners that card 4a fills, not beside `stream_fold.ts`.

`Follower.follow(recordRoot)` replaces `StreamFold.attachStream` and `attachRecordRoot`'s stream,
with one cursor, one 1 s reconnect and one end. A session resolves to its record root before
following starts. The transport's `streamRecord` and `streamRecordByPath` become
`followRecord(recordRoot, sinceSeq, handlers)`. `pane_port_client.ts`'s `stream` and `stream_path`
ops become one `follow` op. `route_family.ts:115` loses its rule. `RECORD_OPENED` is written from
one place.

This card needs the daemon's one follow route and Electron main's `follow` op (section 5). Spec
first: `stream_resume_controller.ts` (test harness 2e E4 split `stream_resume.ts` in two; the controller's half is this card's) extended to a run's pane, which drops the host's socket mid-record and
asserts the pane resumes past its last seq with no duplicate. Gates: `stream_resume_controller.ts`, `stream_resume_daemon.ts`,
`record_open_signals.ts`, `run_panes.ts`, `delegate_pane.ts`, `resume_ended_session.ts`,
`resume_after_two_ends.ts`, `gate:close-cancel`, `gate:budget`. Check 6.

**Card 16. Defect: the workspace change count counts the wrong events (stage 6, second wave; moved from stage 8 because its needs landed: card 4, window-editor M6 and hosts and workspace H-17, which is itself in the first wave, sprint 234).** This is synthesis 7,
defect 3. `isWrite` (`stream_fold.ts:197`; it counts at 209 and 258) counts every `ToolResult`, reads and greps included, and
every `FileWritten`. It never counts a `HarnessToolResult`. `web/editor/EditorCentre.tsx:115-118` re-reads open files when
`writeCount` moves, so a CLI driver's own edit leaves the editor stale.

`RecordView.workspaceChangeCount` counts the Events that `changesWorkspaceFile` in `web/workspace/file_changes.ts`
(the hosts-workspace plan's module, section 5) names as "a file changed". The field is renamed, and the editor's reader follows. Spec first:
`web/controller/__tests__/workspace_change_count.spec.ts`, a node:test spec (current runner, amended 2026-12-13) that feeds a `HarnessToolResult` of an edit and a `ToolResult` of `read_file`, and asserts the
count moves once. Gates: `editor_follow.ts`, `editor_follow_per_pane.ts`, `gate:write-rate`.

Amended 2026-12-13 during sprint250: both write-rate modes proved that excluding bash results leaves the active editor stale even though disk, tree and search advance. Preserve the bash fixtures and the H-17 rule. `web/editor/centre/use_shown_file.ts` also invalidates its active file from the existing filesystem-watch events, with the subscription held in that same shown-file owner. Filter active paths, coalesce notifications, clean up on rebind/unmount and preserve dirty-buffer/in-flight-write protections. This filesystem input does not change `workspaceChangeCount`. The atomic field rename also updates the write_rate header; integrate its already-reviewed F17 split first, then this card, so the shared-file ordering preserves the first-wave move. Re-run both unchanged write-rate gates and focused dirty-buffer preservation coverage.

**Card 17. Rewrite: one Catalog per window.** `Catalog` leaves `RunController`, and `PaneRegistry`
holds one per window. Its nine fields leave `PaneView` for a `CatalogView` that the registry
publishes. Today each pane fetches `/api/models` and `/api/bundles` into its own snapshot
(`catalog_reads.ts:18–25`, `132–145`). Specs and gates: `no_default_model.ts`,
`model_chip_indicator.ts`, `cli_version_picker.ts`, `cli_discovery.ts`, `bundle_picked.ts`,
`workspace_card.ts`, `records_workspace_box.ts`, `assay_page.ts`, `studio_page.ts`,
`gate:fanout`, `gate:budget`.

**Card 18. Rewrite: the language view and the topology graph requested by record root.** `KernelProjections` fetches both by record root instead of session id. Today `loadLanguage` returns early when `sessionId` is null (`web/controller/projections/kernel_projections.ts:44-46`), so a pane opened by path never has a language view, and `loadTopologyGraph` is keyed by record name (line 58); both read daemon DM26's route by root. The card no longer fetches the record's turns or run graph and no longer makes `record_index_view.ts` and `stream_index_view.ts` deletable. `PaneView` has no field for either (`pane_view.ts:60` holds the topology graph and the language view only), no page code reads a run graph, DM26 serves neither, and the two Views hold what the daemon's Views do not: `record_index_view.ts:8-13` answers the turn of a seq and the result of a call over an array that grows in place, and `stream_index_view.ts:11-22` keeps rows, spans, lanes, the seq-to-row map and find's match count between frames. Ruling 12 keeps them, and the flat-cost gate at 193,605 envelopes holds. Specs and gates: `structure_lists_producers.ts`, `language_lens_views.ts`, `gate:language-load`; a pane opened by path has a language view and a topology graph. A review run's pane loads its topology graph, and no `API_REFUSED` is written: today `attach.ts:257` asks `/api/records/<run id>/topology_graph` by session id, the id of a review run (`r_<hex>-defects`) does not match the catalog's `^s_[0-9a-f]{8,32}$`, and the route answers 404 (found in the packaged trace of sprint 228).

**Card 19. Defect and rewrite: the registry keyed by record root.** This is synthesis 7, defect 6.
The registry's header says "one SessionController per session" (`pane_registry.ts:5`), but its map
is keyed by pane (`pane_registry.ts:43`), so two panes on one record open two streams. The new
registry keeps `recordRoot → RunController` and `paneId → recordRoot`. `bind(paneId, recordRoot)`
returns the existing controller or makes one. `unbind(paneId)` disposes the controller when its
last pane leaves (card 8). An unbound pane, a form, has its own controller under a pane key until
its session opens, then rebinds under the record root. `active()` no longer spawns pane 1 silently
(`pane_registry.ts:97–101`); an empty registry returns null. Spec first: a vitest that binds two
panes to one root and asserts one `followRecord` call. Gates: `editor_one_session_two_panes.ts`,
`editor_two_panes.ts`, `pane_grid.ts`, `split_returns_to_panes.ts`, `delegate_pane.ts`,
`pane_signals.ts`, `gate:windows`. Check 7.

**Card 20. Rewrite: the proxy methods go.** The 23 forwarding methods (`pane_registry.ts:125–147`)
go once the harness and the window call `registry.active()` (section 5). Gates: `vm_smoke.ts`,
`golden_master.ts`.

**Card 21. Rewrite: the bound RunRecord is one field.** `PaneView.runRecord: RunRecord | null` replaces three things:
`sessionId` as the pane's identity; `viewOnly`, which becomes `!runRecord.writable` plus a line the
window words (`attach.ts:130`); and `sessionName = recordRoot` (`attach.ts:146`). `attachRun`,
`attachRecordRoot`, `attachExisting` and `openRecord` become `SessionLifecycle.bind(runRecord)` plus
`open(request)`. `openRecord`, an alias kept for a parity harness (`attach.ts:189–191`), is
deleted. This card needs orchestration's `RunRecord` on the wire: daemon DM27 (with orchestration O-34), which makes `RunListing` read the one route, and so is its need (sprint 234). Gates: `run_panes.ts`,
`delegate_pane.ts`, `record_open_signals.ts`, `both_session_shapes.ts`, `vm_smoke.ts`.

**Card 22. Defect check: the four-windows stall (stage 2; master section 8's defect table).** The
gate's header says it exits 1 at four windows of three panes because every window shares Chromium's
six connections per origin, and twelve streams and twelve held turns fill them
(`harness/shakeout/four_windows_load.ts:3-5, 14-17, 54-55`). That header was written at sprint 664
(`git log -L54,55`: `6ed9afe0`, 2026-12-05), before the connection refactor moved the page's traffic
off the renderer. In the Electron shell today the renderer opens no socket of its own:
- each pane's client is `ElectronSubstrateClient` over the window link (`web/reveal.ts:45`); record
  streams and requests go to the window host as port messages (`electron_client.ts:46, 315-336, 391`);
- the file watches and the sign-in terminal use `WindowEventSource`, fed by a stream the window host
  opens (`web/vm/daemon.ts:10-12, 48, 131-132`);
- the page's other requests use `windowFetch` (`daemon.ts:18`, `window_link.ts:287`);
- `fetch` and `new EventSource` appear only in `client.ts`, and only on the browser path
  (`client.ts:43-51, 68, 117`; `reveal.ts:46`).
Held requests run in the window host's own lane, apart from its 16 request sockets
(`electron/window_host/requests.ts:40-48`). What still comes from the daemon's origin over Chromium's
pool is the page load itself: the page, its module script and its stylesheet (gate header 13-15).
So no long-lived socket is left in the renderer to move, and the master's defect row rests on a
comment older than the fix. The card: run `npm run gate:windows` at `WINDOWS=4 PANES=3`.
- If it passes, rewrite the header's "today it exits 1" (54-55) to say what the gate holds, and add
  the gate to `gates:electron`.
- If it fails, the failing request it names is the finding. If that request is the page load
  behind long streams, the fix is the page's assets served by `app://` and not by the daemon's
  origin. That was Electron main's card M16, struck: this card passed in sprint 182 (`four_windows_load` at
  4 x 3 in both turn modes, `e8765afb`).
Gate: `four_windows_load` at 4 x 3, alone. Needs no other layer.

**Card 23. Every name in `web/controller/` and `web/transport/`, with their specs, is a full word (rename; stage 8, after card 21; added 2026-12-13).** `names.json` allows 48 names under `web/controller/` and 2 under `web/transport/`. Each becomes a full word with its callers in the same commit; the entries leave `scripts/baselines/entries/controller-23.json`. Gate: `check_names.py` names no file under either folder; `npx tsx harness/golden_master.ts --compare` identical.

## 5. What this layer needs from other layers

- **Daemon.**
  - Before card 15: one follow route keyed by record root, with the session route's resume cursor
    (`since_seq` and `Last-Event-ID`; see `client.ts:111–116`) and its `end` event.
  - The record root in the manifest and in the open's ack.
  - Before card 18: a View route that serves the language view and the topology graph by record
    root (daemon DM26).
- **Orchestration.**
  - Before card 21: the `RunRecord` and `ParentLink` wire shape (record root, starter, writable, parent
    root).
  - One listing of the RunRecords under a RunRecord (orchestration O-34, daemon DM27, stage 8): DM27 makes `RunListing` read it and deletes the `/children` and `/runs` routes in the same commit, so `RunListing`'s children and runs polls become one read; `/tasks` stays.
- **Hosts and workspace.** Before card 16: `web/workspace/file_changes.ts`, whose
  `changesWorkspaceFile` says whether an Event changed a Workspace file (a `FileWritten`, or the
  result of a call that `harnessFiles` or the kernel's `edit_file`/`write_file` names; today those
  shapes sit at `web/app/derive/follow.ts:23-56`). It sits below the controller, so check 1's
  `below-controller-imports-no-controller` names `web/workspace/`. The message shapes of the page's
  ports in `electron/link/host_protocol.ts`, free of runtime `node:` and `electron` imports, for
  `window_link.ts` and `pane_port_client.ts` to import as types.
- **Hosts and workspace.** Card 15: the window host's `stream` and `stream_path` ops become one
  `follow` op (hosts H-11; the ops live in `electron/window_host/`, not in main, which relays no
  stream). `paneLink` stays per pane.
- **Electron main.** Card 22's fix, if the gate fails: Electron main M16 (stage 9).
- **Window and editor.**
  - Read the controller only through `web/controller/index.ts`.
  - Take `Surface`, `GraphMode`, `RevealLevel` and `GraphDirection` (card 1).
  - After card 2, rename `useController.ts`'s snapshot copy and `app_inputs.spec.ts`'s literal
    snapshot (`app_inputs.spec.ts:23`, `useController.ts:64`), both of which repeat the field
    list.
  - `record_index_view.ts` and `stream_index_view.ts` stay (ruling 12); card 18 does not delete them.
  - With card 16, rename the `writeCount` reader (`web/editor/EditorCentre.tsx`, today `Centre.tsx:72`).
  - With card 19, call `bind(paneId, recordRoot)`.
  - Register the before-send save through `Input.setBeforeSend`. Today
    `web/app/editor/save_for_send.ts` and `web/reveal/__tests__/before_turn.spec.ts` call
    `setBeforeTurn`.
- **Test harness.**
  - Move `check-vocabulary-parity.ts` and update its paths.
  - Replace the `window.__vm.<action>` calls before card 20.
  - Move `signals.gen.ts`'s generator output.
  - Add `model_switch_mid_session.ts` (card 6).

### Where the full read contradicts the master plan

*Items 1, 2, 4, 5 and 7 are settled in the master text and kept as the record of why; items 3 and 6 stand as this plan's own rules.*

1. *Settled:* master stage 2 now lists "controller cards 1–14" (`PLAN-2026-12-10-master-refactor.md:143`). **Stage 2's card numbers.** Master section 8 lists "controller 1–8" as work that needs no other
   layer. After the full read, cards 1–14 need none. That set adds three defects the signature read
   missed (cards 6, 7 and 9) and moves the dispose defect (card 8 here, card 14 in the draft) out of
   stage 8. The defect table's "the polls outlive a closed pane → controller card 14" should read
   card 8. Its rows for `writeCount` (card 10 → 16) and two panes (card 13 → 19) change number
   only.
2. *Settled:* master section 7 now reads "only `Input` writes per-Input state" (`PLAN-2026-12-10-master-refactor.md:129`). **"Only `RecordView` writes per-record state"** (master section 7) is wrong for three fields.
   `turnIndex`, `parkReason` and `turnFailure` are written by the Input side as well
   (`turns.ts:68`, `99`, `106`; `rows_turn.ts:38`; `stream_fold.ts:280`). Card 13 splits `turnIndex`
   into `Input.nextTurnIndex` and `RecordView.recordTurnIndex`, and gives `turnFailure` to `Input`.
   The check should read "per-record state is written only by `RecordView`; per-Input state only by
   `Input`."
3. **"Snapshot" names a projection** (master section 4): the earlier draft's `PaneSnapshot` breaks
   the ruling, and this plan names it `PaneView`. The window-editor plan's readers follow.
4. *Settled:* the master chain now ends "transport, vocabulary, instrumentation, display settings" (`PLAN-2026-12-10-master-refactor.md:116`). **Master section 7's TypeScript chain** ("window → editor → views → surface → controller →
   transport, vocabulary") has no place for `web/instrumentation/` or `web/display_settings/`. Both sit below
   the controller: everything in `web/` emits signals, and the transcript and `/fold` both read the
   tool-output setting (`slash.ts:200–201`). The chain should end in "transport, instrumentation,
   display settings, vocabulary".
5. *Settled by the master's ruling on generated files* (generated files are exempt from the size and width checks; check 3 applies it). **"Every file is under 500 lines at 100 columns"** (master section 7) fails for one generated
   file. `language_measures.gen.ts` is 125 lines and 292 at 100 columns, because each measure is one
   line of 200–400 columns. `signals.gen.ts` is 1,141 lines raw and exceeds 500 by length alone. Check 3
   excludes `*.gen.ts` from both the size and width tests, which is wider than master sections 1
   and 7 allow: the master plan must state that generated files are exempt, or the generators split
   and wrap their output. The test-harness plan, which owns the generators, does the work.
6. **The seventeen controller specs (master ruling 14).** The specs in `web/reveal/__tests__` that
   test controller code, and `web/app/__tests__/sdd_send_loss.spec.ts`, move to
   `web/controller/__tests__/` in card 2, with their imports, and check 4 covers their paths. Each
   later card names those among them that drive the code it rewrites (for example
   `echo_identity.spec.ts` and `before_turn.spec.ts` for card 13, `batch_fold.spec.ts` and
   `fold_cost_flat.spec.ts` for card 4). `record_folds.spec.ts` and `stream_index.spec.ts` are not
   controller specs: they sit at `web/app/__tests__/` and import only Views
   (`record_folds.spec.ts:15-21`: `activity_fold`, `follow_fold`, `inspector_fold`, `record_index`;
   `stream_index.spec.ts:13-15`) plus the controller's types. The window-editor plan moves them to
   `web/views/__tests__/record_folds.spec.ts` and `web/views/__tests__/stream_index_view.spec.ts`
   (its M2, stage 2). Cards 9, 11, 14 and 18 run them at those paths as downstream checks: a change
   to the row or the record arrays that breaks a View shows there.
7. *Settled.* **The window-editor plan reads the controller by private path.** Applied in the window-editor plan on 2026-12-10 (its section 1 now reads through `web/controller/index.ts` and names `PaneView`). Its `editor/save_before_turn.ts`
   imports `vm/controller/turns` (window-editor plan line 139), and its `surface/` holds "a RunRecord's
   snapshot" (line 57). This plan's check 1 requires reading through `web/controller/index.ts` and
   the word `PaneView`. This plan's rule stands (one public face, master principle 5); the
   window-editor plan's rows follow it.
