# substrate-ui process design review: what runs where (round 2)

2026-12-04, round 2. Round 1 is in `superseded/`. Round 1 took every count and line number from the 2026-12-02 documents in `../2026-11-30-connection-architecture/`. This round re-read the code on `main` at `3e49e4a` and replaces those figures with what the code holds today. Eleven facts changed; "What the re-read changed" lists them. The paper's role is unchanged: it plays the part for the connection-architecture refactor that `../../../../substrate/process/planning/substrate-boundary-and-runbook-2026-11-09/RESEARCH-2026-11-09-substrate-design-and-boundary-r4.md` played for the kernel refactor. `SEQUENCE-2026-12-04-connection-architecture-refactor-r2.md` holds the order; `RESEARCH-2026-12-04-refactor-breakdown-workflow-r2.md` holds the planning levels.

## Main finding

substrate-ui is a browser page inside Electron. The renderer opens every connection the window makes to the daemon: 25 `fetch` sites and 4 `new EventSource` sites under `web/`. Twenty-four of the `fetch` sites and three of the `EventSource` sites sit in nine React and helper files outside the `SubstrateClient` port. The Python process, `server.py` at 7,376 lines, does two programs' work: the kernel's daemon, and an HTTP backend for jobs a sandboxed page cannot do (read and watch files, spawn a pty, probe Ollama, serve the page).

The network layer never left the renderer when the browser path was retired on 2026-10-08. Long-lived Server-Sent Events streams therefore sit in Chromium's six-connection-per-origin pool, and every app concern that needs the file system or a child process has to be an HTTP route in Python. No BLACKBOARD decision chose this shape. `web/vm/client.ts` reserved an adapter seam for "Electron in-process" on the day it was written; nothing filled it.

The target is the shape Electron documents and VS Code ships: a utility process forked by main holds every long-lived connection and every app-side service; each pane receives its frames over a `MessagePort`; the renderer draws; the Python process is the kernel's daemon. The refactor reaches it without changing what the window shows, what the record holds, or what any window signal means.

## What the re-read changed

| Round 1 said (from the 2026-12-02 documents) | The code on 2026-12-04 | Effect on the plan |
|---|---|---|
| 29 `fetch` sites, 5 `EventSource` sites | 25 `fetch` (1 in `client.ts`, 24 elsewhere) and 4 `EventSource` (`client.ts:105`, `FileTree.tsx:91`, `Search.tsx:107`, `AuthPromptCard.tsx:110`). The controller's 29 calls go through `client.fetchJson`. | Stage 0 has nine files to move, listed under "The client seam" |
| The preload exposes six entries | Two values (`platform`, `isElectron`) and seven functions (`onMenuCommand`, `onDeepLink`, `closeWindow`, `pickFolder`, `openRecordDialog`, `signal`, `signalBatch`) | The target preload has eight functions |
| Main reads the port from the `server bound port=` log line | Main matches `^substrate-ui port=(\d+)$` on the server's stdout (`main.ts:415`, `:639`); `server bound port=` is main's own log line (`:981`) | None; recorded so the bridge mapping cites the right line |
| Main makes one HTTP call, a liveness probe | The probe (`pollHealth`, `main.ts:680–697`) GETs `/`, which is the static page route | Moving the page needs a health route first |
| Main is idle enough to keep ⌘Q near 1.0 s | Main reads `server.jsonl` synchronously before every record it checks and on a 250 ms timer (`main.ts:144–171`), and checks and writes every window record it receives over IPC (`:329–352`) | The host must not add work to main; main's own trace load is measured in the safety net |
| Four renderer timers poll the daemon | The polls are conditional re-reads started by frames: tasks every 3 s only while a task runs (`session_controller.ts:710`), runs every 2 s while a run runs (`:728`), children every 500 ms while a delegate call is open (`:750`), language 200 ms after attach or `Returned` (`:789–795`, `:1069`, `:2074`) | The folds replace frame-triggered re-reads; the equality test is unchanged |
| Six request-time caches in `App` | Seven: `language_cache`, `responder_cache`, `model_thinking_cache`, `version_cache` (with `version_cache_at`), `record_summary_cache`, `assay_cache`, `driver_context_cache` (`server.py:161–182`) | Two stay with the daemon: `responder_cache` and `driver_context_cache` |
| Four whole-record reads on request threads | A fifth: `_api_record` (`server.py:6991–7033`) reads the whole record with blobs resolved for every `/api/records/<name>[/<projection>]` request, and the controller fetches `/api/records/<name>/topology_graph` (`session_controller.ts:448`) | A defect, fixed before the refactor |
| The turn-index scan runs on each turn POST | It runs once per session per daemon life: `next_turn_index` caches its first answer (`substrate/.../topologies/session/registry.py:1240–1252`; the scan at `:2047`) | The fix stands; its cost is the first turn after each boot |
| Electron 44.4.5 | `package.json` asks for `^44.9.1`; `node_modules` holds 44.4.5 | `npm ci` before any bridge mapping reads Electron's typings |
| Vite 5 | `vite` 8.4.1 | None for this refactor |

Two defects the 2026-12-02 documents did not name were found in the re-read. The controller posts to `/api/validate` and `/api/build` (`session_controller.ts:1190`, `:1209`, `:1215`), and `server.py` routes neither, so both answer 404 "no control endpoint". The by-path record stream's docstring lists `/tmp` and `/var/folders` among its allowed roots, and the code allows only `_runs_dir()` and `~/.substrate/sessions` (`server.py:5885–5915`). Both are fixed in their own changes, outside the refactor.

Confirmed unchanged: the session stream ends only when the newest batch's last frame is a `RunFinalised` past the cursor, so a caught-up reattach never ends (`server.py:6069–6077`); the watch walks with `.git` the only exclusion, a 20,000-file cap and a 0.5 s poll (`:3482–3510`, `:5178–5226`); `_session_language` caches by record size with no single-flight (`:5942–5987`); `FileTree` and `SearchTab` are both mounted, the inactive one at `display: none` (`EditorView.tsx:288–289`), and each holds a watch stream; the CSP allows `'self'` for connections (`web/reveal.html:13`).

## Sources and scope

Read in full for this round: `electron/main.ts`, `electron/preload.ts`, `web/vm/client.ts`, `web/reveal.html`, the four repro scripts in `../2026-11-30-connection-architecture/repro/`, the eight files in the kernel refactor's `evidence-topology-value/`, and `process/planning/README.md`. Read in the regions cited: `server.py` (the `App` dataclass, the route tables of `do_GET`, `do_POST`, `do_PUT`, `do_PATCH`, `do_DELETE`, and each handler named below), `web/vm/session_controller.ts` (the polls, the stream attach, the language flag), `EditorView.tsx`, `FileTree.tsx`, `Search.tsx`, `AuthPromptCard.tsx`, and the kernel's `registry.py` and `language_view.py`. Inventories by `grep` over `web/` excluding tests and `dist/`. Round 1's reading of the kit, the runbook and the kernel refactor documents stands.
## Refactoring method

The techniques and standing rules are round 1's: Fowler's catalog moves, Characterization tests, a Golden Master, Branch by Abstraction, Strangler Fig, Parallel Change, the Mikado Method, and an Anti-Corruption Layer on the renderer side. A new primitive names its production consumer in the same card; the canonical home registry changes with every move; baseline entries follow moved code and no total rises (runbook r11 chapter 8A.4); the Electron checklist review is redone when `main.ts` or `preload.ts` changes (last review: 13 of 20 met, 5 gaps).

One method step the kernel refactor took is added here. Before its sequence, the kernel refactor rewrote one real topology in the target design in a throwaway copy (`evidence-topology-value/`: 142 lines of declaration types, a 55-line topology, a comparison script that ran both on the real `Runtime` and found zero differences, and files of deliberate mistakes that the type checker rejected). The same proof is owed here: a throwaway prototype outside `electron/` that forks a utility process, relays one `MessageChannelMain` port to a window, streams one committed record's envelopes from the daemon through Node `http`, and compares the sequence with what today's `EventSource` path delivers. The sequence runs it before stage 3's cards are written.

Three changes alter what a reader sees, so each lands by itself: deleting the `interrupted` session status, deleting the `/language off|on` display flag (`session_controller.ts:1353–1360`), and deleting `/api/agent`.

## Process responsibilities

Electron's process model: "The main process' primary purpose is to create and manage application windows." Renderers have "no direct access to `require` or other Node.js APIs." A utility process "runs in a Node.js environment," exists for "untrusted services, CPU intensive tasks or crash prone components," and "can establish a communication channel with a renderer process using MessagePorts" ([Process Model](https://www.electronjs.org/docs/latest/tutorial/process-model), vendor documentation).

| Job | Owner today | Owner in the documented shape |
|---|---|---|
| Windows, menu, deep links, ⌘Q, spawning the daemon, the trace | main | main |
| Long-lived connections to the daemon | renderer (4 `EventSource` sites) | utility process |
| Short request/response to the daemon | renderer (25 `fetch` sites, 29 `fetchJson` calls) | renderer, through the client module, for sessions, turns, records, assays, workspaces, bundles |
| Workspace files, watch, search, diff | Python, 10 HTTP routes and 1 SSE | utility process |
| CLI sign-in ptys | Python, 4 routes, a table and drain threads | utility process |
| Model discovery | Python, `/api/models` | utility process |
| Serving the page | Python, `/` | main, `win.loadFile` |
| Per-session projections re-read after frames (tasks, runs, children, language) | Python, re-derived per request | utility process, folded from the frames it forwards |
| Sessions, turns, record writing, topology runs, MCP back-channel | Python with the kernel in-process | unchanged |
| Drawing | renderer | renderer |

## The client seam

`SubstrateClient` (`client.ts:36–40`) has three methods: `fetchJson`, `streamRecord`, `streamRecordByPath`. `SessionController` depends only on it. Nine files reach the daemon around it:

| File | Sites |
|---|---|
| `web/reveal.ts` | `fetch` at 124 |
| `web/app/editor/FileTree.tsx` | `fetch` at 66, 73, 112; `EventSource` at 91 |
| `web/app/editor/Centre.tsx` | `fetch` at 594, 633, 860, 861, 993 |
| `web/app/editor/Search.tsx` | `fetch` at 82, 144, 154, 170; `EventSource` at 107 |
| `web/app/editor/LinesView.tsx` | `fetch` at 83, 176 |
| `web/app/editor/QuickOpen.tsx` | `fetch` at 55, 56 |
| `web/app/editor/BytesView.tsx` | `fetch` at 123 |
| `web/app/editor/links.ts` | `fetch` at 55 |
| `web/reveal/transcript/AuthPromptCard.tsx` | `fetch` at 103, 129, 153, 170, 178; `EventSource` at 110 |

The replacement makes the seam the one door: each site moves into a client module under `web/vm/`, and an ESLint `no-restricted-globals` rule forbids `fetch` and `EventSource` everywhere else, with an empty baseline. This is the Anti-Corruption Layer move the kernel refactor made at its stage 0 with `substrate_boundary.py` and an import contract.

**Refactoring.** Move Function, one file per card, under today's names and transport. The lint rule lands last.

## Per-pane record streams

`BrowserSubstrateClient._openSse` (`client.ts:98–123`) opens one `EventSource` per call and closes it on the server's `end` event. `SessionController.attachStream` (`session_controller.ts:1612–1626`) resumes with `since_seq`, and `handleStreamError` (`:1636–1645`) reconnects after 1,000 ms. `attachRecordRoot` uses `streamRecordByPath` from seq -1 (`:961`). Each attached pane holds one of Chromium's six per-origin slots while its session runs. MDN: "When not used over HTTP/2, SSE suffers from a limitation to the maximum number of open connections … This limit is per browser + domain" ([Using server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events)).

The repro scripts measure the pool in Playwright's own Chromium (builds 1228, 1223 or 1148 from `~/Library/Caches/ms-playwright`) against `server_pool.py`, a stdlib server that speaks HTTP/1.0 unless `PV=HTTP/1.1` is set. `repro_budget_queue.cjs` shows a seventh `EventSource` stays `CONNECTING` until one of six closes. None of them runs in the Electron shell. The safety-net gate that replaces them runs there.

The replacement is a record host, a utility process forked by main with `utilityProcess.fork` and `serviceName: "substrate-record-host"`, connecting with Node's `http` module to `/api/session/<id>/events` over the daemon's Unix socket (`server.py:7181`: `SUBSTRATE_DAEMON_SOCK` or `<SUBSTRATE_HOME>/daemon.sock`) or its TCP port. Main creates a `MessageChannelMain` per pane, posts one end to the host and the other to the window with `webContents.postMessage('port', null, [port])`; the preload receives it as `e.ports[0]` ([utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process), [MessagePorts in Electron](https://www.electronjs.org/docs/latest/tutorial/message-ports)). `ElectronSubstrateClient` implements the same three methods over the port. `SessionController` does not change, and `STREAM_ATTACHED`, `STREAM_RECONNECTING` and `STREAM_CLOSED` fire at the same points.

The host speaks to the session stream as the browser does: it sends `since_seq`, honours the `end` event, and reconnects after a drop. The server's `id:` lines and `Last-Event-ID` support (`server.py:6023–6028`, `:6049–6055`) serve the browser's built-in retry; the host resumes through `since_seq` alone.

The alternatives are round 1's: one multiplexed SSE in the renderer keeps every byte in Chromium's stack; HTTP/2 or WebSocket from the renderer needs TLS the backend lacks; streams in main put the parsing beside ⌘Q on a thread that already carries the trace; Electron's `net` module "uses Chromium's native networking library" ([net](https://www.electronjs.org/docs/latest/api/net)) and shares its pools. VS Code made the same move in 2022 ([Migrating VS Code to Process Sandboxing](https://code.visualstudio.com/blogs/2022/11/28/vscode-sandbox)).

**Refactoring.** Branch by Abstraction. `BrowserSubstrateClient` stays as the adapter for `vm_smoke.ts` and the harness.

## The watch and the file service

Ten routes (`/files`, `/file` GET, `/file` PUT, `/files/list`, `/files/find`, `/lines`, `/bytes`, `/diff`, `/search` GET and POST, `/search/replace`) and the watch stream are handled at `server.py:5178–5600` and routed at `:6809–6842`, `:4379–4397` and `:6729`. The watch handler re-walks the workspace every 0.5 s per stream, and each change it reports makes `FileTree` re-read every folder it has read plus the diff (`FileTree.tsx:91–96`).

These routes exist because a sandboxed page cannot read a file. The host serves them as `fs` and `git` calls, with one `fs.watch` per workspace shared by every subscriber and change frames on the pane's port. Twelve of the 37 editor signals change emit site; none changes meaning. The walk's exclusions and its `truncated` flag are a defect fixed on the daemon first, so the host inherits a watcher that sees `web/`.

**Refactoring.** Strangler Fig, route by route, under Parallel Change. The daemon routes are removed after their gates run against the host.

## CLI sign-in

`AuthPromptCard.tsx` starts a pty with a POST (103), reads its base64 bytes and its `exit` event from an `EventSource` (110), writes stdin (170) and closes it (153, 178). The daemon side is `_cli_pty_start_endpoint` and `_cli_pty_stream_endpoint` (`server.py:4473`, `:4484`), the stdin and close endpoints, and `App.cli_pty_lock` and `App.cli_pty_sessions` (`:173–174`). The host spawns the pty and carries its bytes and stdin over the port. A pty from Node needs a native module: a dependency decision recorded `agent-resolved` with the permitted list updated, and a bridge mapping read from the installed module before the card that imports it.

**Refactoring.** Move Function behind the client module's pty methods; Remove Dead Code for the table, lock and threads.

## Projections re-read after frames

The controller re-reads four daemon endpoints when frames say something changed, and keeps re-reading while work is open (see the table above). Each answer is already derivable from frames the host will forward: `BackgroundTaskEnded`, `TopologyRunStarted` and `TopologyRunEnded`, the delegate child's `parent_session_id`, `LanguageProfile` and `LanguageDrift`. The host folds them as frames arrive and answers from memory (Fowler, [Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html)). Behaviour is preserved when each fold equals its endpoint's answer on the same record; the endpoints stay on the daemon as reference implementations.

**Refactoring.** Combine Functions into Class per fold; Substitute Algorithm at each controller call site; Remove Dead Code for the re-read timers.

## Request-time caches

Of the seven caches in `App`, five leave with the jobs that fill them: `language_cache` and `record_summary_cache` become host folds or go with their routes, `assay_cache` stays only if the assays route stays, and `version_cache` and `model_thinking_cache` move with discovery. `responder_cache` and `driver_context_cache` are the daemon's own and stay.

## The page

The daemon serves `/` from `web/dist/` (`_static`, `server.py:7057–7081`). Three things in main depend on that: `pollHealth` GETs `/` to learn the daemon is up (`main.ts:680–697`); `createWindow` loads `http://127.0.0.1:<port>/?atom-transcript=1&electron=1` (`:882`), and the rapid-crash reopen loads the same origin (`:788`); and `isExternal` treats any origin but the daemon's as external (`:862–868`), which drives `setWindowOpenHandler` and `will-navigate`. Moving the page to `win.loadFile` needs a health route on the daemon, a navigation filter keyed to the `file://` origin, a CSP `connect-src` naming the daemon's origin, and `_origin_ok` accepting the page's new origin. The checklist review's open "navigation filter" gap is in the same code.

**Refactoring.** Characterization tests of the health probe, the navigation filter and the CSP first; then Move Function.

## The preload and main

The preload gains one function: receive the pane's port. Electron transfers ports only through `postMessage` methods, never `send` or `invoke`. Main gains the fork, a `MessageChannelMain` per pane, and host restart; its `child-process-gone` handler (`main.ts:319`) already records a utility process's exit as `CHILD_PROCESS_GONE`. The checklist review's open "IPC sender validation" gap applies to the new port handshake: main posts ports only to windows it created.

## The daemon

After the moves, `server.py` serves sessions, one record stream, topologies and applications, MCP, and the read-only record, assay, bundle and workspace routes the controller calls through `fetchJson`. The by-path stream (`:5877–5940`) differs from the session stream in how the root is named, in its end rule, in carrying no `id:` lines and in sending no keep-alive; it folds into one route that takes a session id or a record root.
**Refactoring.** Mikado Method for the deletions; Remove Dead Code per route.

## Vocabulary and signals

The window's vocabulary is `web/vm/signals/versions/current.json`, version 0.76, 167 tags, locked 2026-11-20. Each tag carries an `emit_site`, so moving an emitter is a typed proposal and a version bump. The host adds `RECORD_HOST_STARTED`, `RECORD_PORT_OPENED` and `RECORD_PORT_CLOSED`. No tag changes meaning.

## Existing code to imitate

`SubstrateClient` is a correct port with one supplier. `SessionController` is a Presentation Model that needs no change. `substrate_boundary.py` and its import contract are the boundary-module pattern this refactor repeats in the renderer. `electron/identity.json` and `STORE_ENV` (`main.ts:370–371`) already give a child process the right `SUBSTRATE_HOME` for each install. The kernel refactor's `evidence-topology-value/` is the shape of the prototype owed before stage 3.

## The standard implementation

```
electron/
  main.ts            windows, menu, deep links, ⌘Q, the trace; spawns the daemon; forks the host;
                     a MessageChannelMain per pane; loadFile for the page
  preload.ts         today's two values and seven functions, plus one: receive the pane's port
  record_host/       the utility process
    main.ts          entry; parentPort; one subscription table per pane
    streams.ts       Node http to the daemon's record stream, over daemon.sock or TCP
    folds.ts         tasks, runs, children, language
    files.ts         list, read, write, lines, bytes, diff, find, search, replace; fs.watch
    pty.ts           CLI sign-in
    discovery.ts     Ollama tags and show; CLIs on PATH
web/vm/
  client.ts          SubstrateClient; BrowserSubstrateClient for the harness and vm_smoke
  electron_client.ts ElectronSubstrateClient over the port; the only module allowed fetch and
                     EventSource (lint-enforced)
server.py            the kernel's daemon
```
