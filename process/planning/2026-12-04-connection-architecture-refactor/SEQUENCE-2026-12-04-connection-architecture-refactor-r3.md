# Connection-architecture refactor: sequence (round 3)

2026-12-04, round 3. Rounds 1 and 2 are in `superseded/`. Change from round 2: stage 1's Golden Master is captured after stage P's changes to `_session_events`, because stage P changes the `PromptComposed` payloads the stream sends, and a master captured before then would report that change as a difference in stages 2a, 3 and 4. Round 2 takes its facts from the code re-read on `main` at `3e49e4a`, recorded in `RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md`. Changes from round 1: stage P gains three fixes the re-read found and an `npm ci`; stage 0's inventory is nine named files; a prototype runs before stage 3's cards; stage 8 needs a health route and a navigation filter before the page moves; the conditional re-reads replace "timers". The exact plan for a stage is written when that stage starts, from the code.

## Scope

The refactor covers the moves in `TARGET-2026-12-02-connection-architecture-r3.md` stages 3 and 5: the transport out of the renderer, and the app's own services out of the daemon. Both preserve behaviour. The target's stages 1 and 2 are defect fixes and land first, in stage P. Its stage 4, the live path, adds behaviour and runs on its own roadmap after milestone 1.

## Running the refactor alongside other work

`main` keeps taking feature work. One short branch per stage, each in its own git worktree, merged to `main` when its checks pass; a stage branch merges `main` into itself before it lands. Each card's build installs as Substrate (runbook r11 chapter 5); a milestone rolls into Substrate Next (chapter 5A).

## Ordering constraints

**The door before the transport.** Nine files reach the daemon around `SubstrateClient`. Stage 0 moves them first.

**Fixes before moves.** A fault is fixed in its own change, and the host inherits whatever the daemon's endpoints do. Stage P lands before stage 3 connects to them.

**Proof before the host.** The prototype shows the fork, the port relay and Node `http` over the daemon's socket deliver the same envelope sequence as the `EventSource` path, before stage 3's cards are written.

**The host before anything moves into it.** Stage 3 lands the host with its first consumer.

**Moves before deletions.** A daemon route is removed only after its gate runs against the host.
## Checks at each stage

Every stage ends with runbook r11 chapter 5 commands 1 to 7 and the pre-commit list (`uvx pre-commit@4.7.0 run --all-files`). A stage that touches `electron/` also runs `npm run gates:electron` (with `csp_holds` and `electron_security`) and redoes the Electron checklist review when `main.ts` or `preload.ts` changed. A milestone also runs commands 8 to 16 and 17a against the packaged app and the W1 gate (`long_session_open`, 37,603 rows). Every card that moves code carries its baseline entries in the same commit, and no baseline total rises.

## Stages

### P. Preconditions

**Reason.** The host connects to the daemon's endpoints and would inherit their faults. Each fault is fixed in its own change.

**Work.**
- `npm ci`, so `node_modules` holds the Electron `package.json` names (`^44.9.1`; 44.4.5 is installed).
- `_session_events` ends on a `RunFinalised` at or before `since_seq` (`server.py:6069–6077`).
- `_workspace_snapshot` excludes generated directories and the watch's `truncated` reaches the tree (`:3482–3510`).
- `_session_events` attaches raw and redeems every kind except `PromptComposed` (`:6036`).
- `_next_turn_index_from_record` reads with `resolve_blobs=False` (kernel `topologies/session/registry.py:2047`).
- `_session_language` is single-flight (`:5942–5987`); the language producer writes the window and `language_view` folds, per `TARGET-2026-12-02-connection-architecture-language-stage.md` steps 1 to 3.
- `_api_record` stops reading the whole record with blobs resolved for each projection request (`:6991–7033`).
- `/api/validate` and `/api/build`, which the Studio posts to and the daemon does not route, are either routed or removed from the controller.
- The by-path stream's docstring states the roots the code allows.

**Done when.** Each fix's own test passes; `/language` on the 559 MB record answers in under one second with lanes equal to today's; the watch sees `web/` in this repository.

### 0. The renderer's one door

**Work.** One card per file moves its calls into the client module, under today's names and transport: `reveal.ts`, `FileTree.tsx`, `Centre.tsx`, `Search.tsx`, `LinesView.tsx`, `QuickOpen.tsx`, `BytesView.tsx`, `links.ts`, `AuthPromptCard.tsx`. A last card adds the ESLint `no-restricted-globals` rule on `fetch` and `EventSource` outside the client module, with an empty baseline.

**Done when.** `fetch(` and `new EventSource` appear only in the client module; commands 1 to 7 and `gates:electron` pass.

### 1. Safety net

**Work.** A Golden Master of the envelope sequence (seq, kind, payload) each pane receives for each committed record the harness uses, captured through today's `EventSource` path after stage P's two `_session_events` changes (the end rule and the raw attach that leaves `PromptComposed` unredeemed) have landed. Characterization tests of each route that will move: the file routes on a fixture workspace, the pty routes on a scripted child, the four re-read endpoints on committed records, the health probe, the navigation filter. The window trace of a scripted session: the order and payloads of `STREAM_*` and the editor signals. A gate in the Electron shell, built from `repro/repro_budget.cjs`, that attaches six panes and an editor and asserts a file read settles; it fails today. Baselines: ⌘Q time on a busy page (1.0 s measured), W1 open time, and main's own load (records checked per second and time in `readServerRecords`).

**Done when.** Altering one envelope in a committed capture makes the comparison report it; every characterization test passes today; the budget gate fails today for the stated reason.

### 2. Vocabulary and documents

**Work.** Typed proposals: `NEW_TAG_PROPOSED` for `RECORD_HOST_STARTED`, `RECORD_PORT_OPENED`, `RECORD_PORT_CLOSED`, and the `emit_site` changes, ratified here or in the stage that moves each emitter. Version bump from 0.76 and rationale entry. Canonical home registry rows for `electron/record_host/` and `web/vm/electron_client.ts`. Bridge mappings for `utilityProcess`, `MessageChannelMain`, `MessagePortMain` and `webContents.postMessage`, read from the installed Electron's typings after `npm ci`.

**Done when.** The bumped vocabulary passes the parity gate; the registry rows and bridge mappings exist.

### 2a. The prototype

**Reason.** The kernel refactor proved its target on one real topology before planning stages (`evidence-topology-value/`). This refactor proves its transport the same way.

**Work.** A throwaway copy outside `electron/`, kept in this folder: main forks a utility process, relays one port to a window, and the host streams one committed record from the daemon over Node `http` and the Unix socket; a script compares the envelope sequence with the Golden Master. It also kills the host mid-stream and records what the window sees.

**Done when.** The comparison shows zero differences, and the kill's effect is written down. Its results go into stage 3's requirements.

### 3. The record host and the port relay

**Work.** `electron/record_host/main.ts`, forked after `app` is ready, inheriting `STORE_ENV`. A `MessageChannelMain` per pane, ports posted only to windows main created. The preload's new function. `ElectronSubstrateClient.streamRecord` over the port, for a newly attached pane. Host restart on exit; the pane reconnects through the controller's existing path. The host's tags emit.

**Done when.** A pane attached through the host receives the Golden Master sequence for each committed record; the `STREAM_*` trace matches stage 1's; killing the host yields `STREAM_RECONNECTING` and recovery; ⌘Q stays within its baseline; `gates:electron` passes; the checklist review is redone.

### 4. Record streams

**Work.** Every pane in the Electron shell uses `ElectronSubstrateClient` for `streamRecord` and `streamRecordByPath`. `BrowserSubstrateClient` stays for `vm_smoke.ts` and axis-A shakeout.

**Done when.** No record `EventSource` opens in the Electron shell; the Golden Master comparison is clean for every committed record; the W1 gate passes through the host.

### 5. The watch and the file service

**Work.** Strangler Fig: the watch, then read, lines and bytes, then list and find, then diff, then search and replace, then write with `base_sha256`. Each step routes the client module's method to the host and runs that route's characterization test against it.

**Done when.** No editor gate issues an HTTP request for a file; every file characterization test passes against the host.

### 6. CLI sign-in

**Work.** The pty dependency decision and bridge mapping; the host spawns the pty and carries bytes and stdin over the port.

**Done when.** No `EventSource` remains under `web/` in the Electron shell; the pty characterization test passes against the host.

**Milestone 1: the renderer holds no long-lived socket.** Packaged commands 8 to 16 and 17a; the budget gate passes.

### 7. Folds

**Work.** One host fold each for tasks, runs, children and language. The controller's re-read call sites read the folds over the port.

**Done when.** On every committed record each fold equals its endpoint's answer; the controller starts no re-read of the daemon after a frame.

**Milestone 2: the renderer re-reads nothing after frames.** Packaged commands 8 to 16.

### 8. Discovery and the page

**Work.** Model discovery moves to the host. A daemon health route replaces `pollHealth`'s GET of `/`. The navigation filter keys to the page's origin. Main loads the page with `win.loadFile`; the CSP's `connect-src` and `_origin_ok` name the new origin; the rapid-crash reopen loads the same file.

**Done when.** The model picker's roster equals the daemon's on the same machine; `csp_holds` passes; the navigation characterization tests pass; the window paints before the daemon's port is known.

### 9. Removal

**Work.** Mikado order: the file routes and watch, the pty routes with their table, lock and threads, the roster route, the static route, the by-path stream folded into the session stream route, five of the seven caches. Then the stated changes, one card each: `/api/agent` and `demo_topologies.py`, the `/language off|on` display flag, the `interrupted` status.

**Done when.** The daemon serves sessions, one record stream, topologies and applications, MCP, and the read routes the controller calls; `App` holds `responder_cache` and `driver_context_cache`; every gate passes.

**Milestone 3: one job per process.** Packaged commands 8 to 16 and 17a; Substrate Next rolled to this build.

## Stages that can overlap

P runs beside 0 and 2, and beside 1's characterization tests and budget gate. 1's Golden Master needs P's two `_session_events` changes. 2a needs 1's Golden Master. 3 needs 2 and 2a. 5 and 6 can overlap. 7 needs 4. 8's page move needs only 0 and 1 and can run early. 9 runs last.
