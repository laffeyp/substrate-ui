# Connection-architecture refactor: sequence

2026-12-04. The order of work that turns the process layout described in `RESEARCH-2026-12-04-connection-architecture-design-and-boundary.md` into the standard implementation that paper ends with. The paper holds the patterns and forms for each part. This document holds the order, the reason for it, and what each stage does to the daemon, the renderer and the kernel. The exact plan for a stage is written when that stage starts, from the code.

## Scope

The refactor covers the moves in `TARGET-2026-12-02-connection-architecture-r3.md` stages 3 and 5: the transport out of the renderer, and the app's own services out of the daemon. Both preserve behaviour. Two pieces of that plan are defect fixes, not refactoring, and land first in their own changes as preconditions (stage P below): the target's stage 1, the daemon's read path, and its stage 2, the language projection. The target's stage 4, the live path, adds behaviour (streamed model calls, a row per running producer, a `TURN_QUEUED` state) and runs on its own roadmap once the transport milestone is reached.

## Running the refactor alongside other work

substrate-ui's `main` keeps taking feature work while the refactor runs. On 2026-12-04 the repository is on branch `analysis-tooling` (runbook r11, "Last run end to end"). The kernel refactor's verdict carries over: one long branch for the whole refactor is rejected, because feature work keeps touching `session_controller.ts`, `server.py` and the editor components the refactor moves; and landing every stage straight on `main` is rejected, because a half-moved stream would break the installed app's daily use.

**Use: one short branch per stage, each in its own git worktree, merged to `main` when its checks pass.** A stage branch merges `main` into itself before it lands. The stage-0 boundary makes most merges mechanical, because feature work calls the client module and the stages change what is behind it.

The two installs separate the risk further. Each card's build installs as `/Applications/Substrate.app` (runbook chapter 5); a stage reaching a milestone rolls into Substrate Next (chapter 5A), the build the work happens in.

## Ordering constraints

**The door before the transport.** A transport cannot change behind `SubstrateClient` while five sites reach the daemon around it. Stage 0 comes first.

**Fixes before moves.** The method fixes a fault in its own change. The watch walk's exclusions, the session stream's end on a caught-up cursor, the turn-index scan and the stream's blob redemption are daemon defects; the host would inherit them. They land in stage P, before the host connects to those endpoints.

**The host before anything moves into it.** Stage 3 forks the host and relays one port with its first consumer. Every later stage adds a job to that host.

**Record streams before the services.** The record streams are the cause of the measured slot starvation and the walking skeleton for the relay. The file service, the pty and the folds reuse the port the streams proved.

**Moves before deletions.** A daemon route is removed only after its gate runs against the host path (Parallel Change: expand, migrate, contract).

**Kernel untouched by the refactor proper.** The moves change substrate-ui only. The kernel changes once, in stage P's language work, which is a fix with its own cards in substrate's `process/sprints/`. `substrate_boundary.py` and substrate's contract test stay as they are.

## Checks at each stage

Every stage ends with commands 1 to 7 of runbook r11 chapter 5: ruff check, ruff format, `gen_kinds.py --check`, `npm run build`, `npm run test:unit`, `harness/vm_smoke.ts`, `npm run test:py`, and the pre-commit list (`uvx pre-commit@4.7.0 run --all-files`, chapter 8A.1). Every stage that touches `electron/` also runs `npm run gates:electron`, which includes `csp_holds` and `electron_security`, and redoes the Electron checklist review when `main.ts` or `preload.ts` changed. At each milestone the stage also runs commands 8 to 16 and 17a against the packaged app (smoke, shakeout axes A and C, lifecycle gates, transcript follow, tasks gate, resume, two installs) and the W1 long-session gate (`long_session_open`, 37,603 rows). Every card that moves code carries its baseline entries to the new paths in the same commit, and no baseline total rises (chapter 8A.4).

## Stages

### P. Preconditions: the daemon's defects

**Reason.** The host connects to the daemon's endpoints and would inherit their faults. A fault is fixed in its own change.

**Work.** From `DIAGNOSIS-2026-12-02-connection-architecture-r2.md` and `TARGET-2026-12-02-connection-architecture-r3.md` stage 1: `_session_events` writes `event: end` when the record's last frame is a `RunFinalised` at or before `since_seq`, matching `_record_events_by_path`; `_workspace_snapshot` excludes generated directories and the watch's `truncated` reaches the tree; `_next_turn_index_from_record` reads with `resolve_blobs=False`; `_session_events` attaches raw and redeems every kind except `PromptComposed`; `_session_language` is single-flight. Then `TARGET-2026-12-02-connection-architecture-language-stage.md` steps 1 to 3 in the kernel: the `LanguageProfile.window` proposal, the producer writing it, and `language_view` folding the frames.

**Done when.** Each fix's own test passes; `/language` on the 559 MB record answers in under one second with lanes equal to today's; the watch sees `web/` in this repository.

### 0. The renderer's one door

**Reason.** Every later stage changes a transport behind `SubstrateClient`. The calls that bypass it have to come through it first.

**Work.** Every `fetch` and `EventSource` outside `web/vm/client.ts` moves behind the client module under today's names and transport: `FileTree.tsx` line 91, `Search.tsx` line 107, `Centre.tsx` lines 860–861, `AuthPromptCard.tsx` line 110, and every other site the inventory finds among the 34. An ESLint `no-restricted-globals` rule forbids `fetch` and `EventSource` outside the client module, with an empty baseline.

**Daemon.** No change. **Kernel.** No change.

**Done when.** `grep` finds `fetch(` and `new EventSource` only in the client module, the lint rule passes, and commands 1 to 7 and `gates:electron` pass.

### 1. Safety net

**Reason.** Later stages claim to preserve behaviour. These tests check the claim.

**Work.** Golden Master: for each committed record the harness uses, the sequence of envelopes a pane receives (seq, kind, payload), captured through today's SSE path and committed. Characterization tests for each daemon route that will move: the file routes' answers on a fixture workspace, the pty route's byte stream on a scripted child, the four polled endpoints' answers on committed records. The window trace of a scripted session: the order and payloads of `STREAM_ATTACHED`, `STREAM_RECONNECTING`, `STREAM_CLOSED` and the editor signals. `repro/repro_budget.cjs` becomes a gate that opens the Electron shell with six attached panes and an editor, and asserts a file read settles; it fails on today's tree. Baselines recorded: ⌘Q time on a busy page (1.0 s measured), W1 open time.

**Daemon.** No change. **Kernel.** No change.

**Done when.** Altering one envelope in a committed capture makes the comparison report it, every characterization test passes on today's code, and the budget gate fails on today's code for the stated reason.

### 2. Vocabulary and documents

**Reason.** The window's vocabulary is the contract. Moving emitters changes `emit_site`, and the host adds events.

**Work.** Typed proposals in the window vocabulary: `NEW_TAG_PROPOSED` for `RECORD_HOST_STARTED`, `RECORD_PORT_OPENED`, `RECORD_PORT_CLOSED`; the `emit_site` changes for the editor, pty and discovery signals, ratified per stage or batched here with the stage named. Version bump and rationale entry. Canonical home registry rows in `WORKING_AGREEMENT.md` for `electron/record_host/` and `web/vm/electron_client.ts`. Bridge mappings in `WORKING_AGREEMENT.md` for `utilityProcess`, `MessageChannelMain` and `MessagePortMain`, read from Electron 44's installed typings and documentation, and for the pty module chosen.

**Done when.** The bumped vocabulary passes the parity gate, and the registry and bridge mappings exist.

### 3. The record host and the port relay

**Reason.** Every later stage moves a job into this process. It lands with its first consumer.

**Work.** `electron/record_host/main.ts`, forked by main after `app` is ready with `serviceName: "substrate-record-host"`, inheriting `SUBSTRATE_HOME`. Main creates a `MessageChannelMain` per pane and sends the ends to the host and the window. The preload gains its seventh entry. `ElectronSubstrateClient.streamRecord` subscribes over the port; the host connects with Node `http` to `/api/session/<id>/events`. One pane path switches: a newly attached pane in the Electron shell. Host restart on exit, with the pane's stream reconnecting through the controller's existing path. `RECORD_HOST_STARTED` and the port tags emit.

**Daemon.** No change. **Kernel.** No change.

**Done when.** A pane attached through the host receives the Golden Master envelope sequence for each committed record; `STREAM_*` signals match the stage-1 trace; killing the host makes the pane emit `STREAM_RECONNECTING` and recover; ⌘Q stays within the baseline; `gates:electron` passes; the checklist review is redone.

### 4. Record streams

**Reason.** The record streams hold the slots. Branch by Abstraction finishes here for the record path.

**Work.** Every pane in the Electron shell uses `ElectronSubstrateClient` for `streamRecord` and `streamRecordByPath`. `BrowserSubstrateClient` remains the adapter for `vm_smoke.ts` and axis-A shakeout.

**Done when.** No record `EventSource` opens in the Electron shell; the Golden Master comparison is clean for every committed record; the W1 gate passes through the host.

### 5. The watch and the file service

**Reason.** The editor's reads are the daily cost of the queue, and its routes exist only because the page could not read files.

**Work.** Strangler Fig in this order: the watch (one `fs.watch` per workspace, shared by subscribers, generated directories excluded), then read, lines and bytes, then list and find, then diff, then search and replace, then write with `base_sha256`. Each step routes the client module's method to the host and runs that route's characterization test against the host.

**Daemon.** Routes still served; removed in stage 9.

**Done when.** No editor gate issues an HTTP request for a file, and every file characterization test passes against the host.

### 6. CLI sign-in

**Work.** The host spawns the pty and carries its bytes and stdin over the port; `AuthPromptCard` uses the client module's pty methods.

**Done when.** No `EventSource` remains under `web/` in the Electron shell; the pty characterization test passes against the host.

**Milestone 1: the renderer holds no long-lived socket.** Packaged commands 8 to 16 and 17a, and the budget gate from stage 1, which now passes.

### 7. Polled projections become folds

**Work.** One fold each in the host for tasks, runs, children and language, fed by the frames the host forwards. The controller reads them over the port; the four timers go.

**Daemon.** The four endpoints stay as reference implementations for outside consumers.

**Done when.** On every committed record each fold equals its endpoint's answer, and the controller holds no timer that polls the daemon.

**Milestone 2: the renderer polls nothing.** Packaged commands 8 to 16.

### 8. Discovery and the page

**Work.** Model discovery (Ollama `/api/tags` and `/api/show`, `claude`, `codex`, `cursor-agent` on `PATH`) moves to the host; the daemon keeps the adapter table it needs to build a driver. Main loads the page with `win.loadFile`; the CSP's `connect-src` and the daemon's `_origin_ok` name the new origin.

**Done when.** The model picker's roster matches the daemon's on the same machine, `csp_holds` passes, and the window paints before the daemon's port is known.

### 9. Removal

**Reason.** The contract phase. Every moved job's old path is unused.

**Work.** Mikado order. The eleven file routes and the watch, the four pty routes with their table and threads, the roster route, the static route, the by-path stream (folded into the session stream route, which takes a session id or a record root), five of the six request caches. Then the three stated changes, each in its own card: `/api/agent` and `demo_topologies.py`, the `/language off|on` display flag, the `interrupted` status.

**Done when.** `server.py` serves four route families, `App` holds one cache (`responder_cache`), and every gate passes.

**Milestone 3: one job per process.** Packaged commands 8 to 16 and 17a; Substrate Next rolled to this build.

## Stages that can overlap

Stage P runs in parallel with stages 0 to 2; stage 3 needs P's stream fixes. Stage 2's vocabulary proposals for a later stage can be ratified in that stage instead. Stages 5 and 6 touch different code and can overlap. Stage 7 needs stage 4. Stage 8's page move needs nothing after stage 0 and can run early. Stage 9 runs last.
