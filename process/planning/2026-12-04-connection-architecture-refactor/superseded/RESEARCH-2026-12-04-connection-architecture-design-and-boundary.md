# substrate-ui process design review: what runs where

2026-12-04. Subject: which process in substrate-ui owns which job, measured against Electron's documented process model, and the published refactoring technique that moves each job to its owner. This paper plays the part for the connection-architecture refactor that `../../../../substrate/process/planning/substrate-boundary-and-runbook-2026-11-09/RESEARCH-2026-11-09-substrate-design-and-boundary-r4.md` played for the kernel refactor: the patterns, the forms and the target. `SEQUENCE-2026-12-04-connection-architecture-refactor.md` in this folder holds the order. `RESEARCH-2026-12-04-refactor-breakdown-workflow.md` holds the planning levels between the sequence and a sprint card.

## Main finding

substrate-ui is a browser page inside Electron. Every network connection the app makes runs in the Chromium renderer: 29 `fetch` sites and 5 `new EventSource` sites under `web/`. The Python process does two programs' work in one 7,346-line `server.py`: the kernel's daemon, and an HTTP backend for jobs a sandboxed page cannot do itself (read files, watch a folder, spawn a pty, probe Ollama, serve the page).

One fact produces most of the distance between the code and Electron's documented shape: **the network layer never left the renderer when the browser path was retired on 2026-10-08.** Because it never left, long-lived Server-Sent Events streams sit in Chromium's six-connection-per-origin pool, an open editor and three attached sessions hold five of the six slots, the editor's reads queue behind them, and every app concern that needs the file system or a child process has to be an HTTP route in Python. The record shows no decision choosing this shape (`DIAGNOSIS-2026-12-02-connection-architecture-r2.md`: no `user` or `agent-resolved` BLACKBOARD entry chooses renderer-owned sockets). `web/vm/client.ts` reserved an adapter seam for "Electron in-process" on the day it was written, and nothing filled it.

The target is the shape Electron documents and VS Code ships: a utility process forked by main holds every long-lived connection and every app-side service; each pane receives its frames over a `MessagePort`; the renderer draws; the Python process is the kernel's daemon and nothing else. The refactor reaches it without changing what the window shows, what the record holds, or what any window signal means.

Each part below takes one job, says what is there, what replaces it, why the replacement beats the alternatives, and which published technique gets there. The exact steps for a part are written from the code when that part's stage starts.

## Sources and scope

Read in full on 2026-12-04 for this paper: `DIAGNOSIS-2026-12-02-connection-architecture-r2.md`, `TARGET-2026-12-02-connection-architecture-r3.md`, `TARGET-2026-12-02-connection-architecture-language-stage.md` and `OVERVIEW-2026-12-02-substrate-ui-current-architecture-r3.md`, all in `../2026-11-30-connection-architecture/`; `RUNBOOK-2026-12-04-project-r11.md`; the kernel refactor's four current documents; `sdd-kit-3` in full. The code was not re-read for this paper. Every count and line number below comes from those documents, which read and measured the code on 2026-12-02. The breakdown workflow requires each epic to re-take its counts from the code when it starts.

External sources are of two kinds and labelled where used. Electron's and MDN's documentation is vendor or standards documentation: reliable for what an API does. VS Code's engineering blog is a first-party account of the same migration on a larger codebase, cited as an example of the pattern.

## Refactoring method

A refactor is a series of small changes, each leaving behaviour the same and the checks passing. A fault found during a change is written down and fixed in its own change. The techniques are the ones the kernel refactor used, from the same sources.

| Technique | Use here | Source |
|---|---|---|
| Moves: Move Function, Extract Class, Combine Functions into Class, Remove Dead Code, Remove Middle Man | Every route that leaves `server.py`; every fetch site that leaves a React component | [Fowler, *Refactoring* catalog](https://refactoring.com/catalog/) |
| Characterization test | Pins what a route answers today before its job moves, and what the window traces today before its transport moves | [Feathers](https://michaelfeathers.silvrback.com/characterization-testing) |
| Golden Master | The envelope sequence a pane receives for a committed record, compared before and after the transport change | Feathers, via a secondary summary |
| Branch by Abstraction | `SubstrateClient` is the abstraction; `ElectronSubstrateClient` is the new supplier beside `BrowserSubstrateClient` | [Fowler](https://martinfowler.com/bliki/BranchByAbstraction.html) |
| Strangler Fig | Streams and routes move to the host one at a time while the old ones keep serving | [Fowler](https://martinfowler.com/bliki/StranglerFigApplication.html) |
| Parallel Change | Expand (host serves a job), migrate (callers switch), contract (daemon route removed) | [Fowler](https://martinfowler.com/bliki/ParallelChange.html) |
| Mikado Method | Orders the route deletions in the contract phase | [Authors' site](https://mikadomethod.info/) |
| Anti-Corruption Layer | One renderer module owns every network call, as `substrate_boundary.py` owns every kernel import | [Microsoft's description of Evans's pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/anti-corruption-layer), vendor documentation |

Standing rules bind the work. A new primitive names its production consumer in the same card. The canonical home registry in `WORKING_AGREEMENT.md` changes with every move. A card that moves code carries the moved code's baseline entries (ESLint suppressions, complexity, dead code, duplicate-code threshold, dependency-cruiser known violations) to the new paths in the same commit, and no baseline total rises (runbook chapter 8A.4). The Electron checklist review is redone when `electron/main.ts` or `electron/preload.ts` changes (runbook chapter 8A.4; last review 13 of 20 items met, 5 gaps).

Three changes alter what a reader sees, so each is stated and lands by itself, outside the behaviour-preserving cards: the deletion of the `interrupted` session status, the deletion of the client-side `/language off|on` display flag, and the deletion of `/api/agent`.

## Process responsibilities

Electron's process model: "The main process' primary purpose is to create and manage application windows." Renderers have "no direct access to `require` or other Node.js APIs." A utility process "runs in a Node.js environment," exists for "untrusted services, CPU intensive tasks or crash prone components," and, unlike a `child_process` fork, "can establish a communication channel with a renderer process using MessagePorts" ([Process Model](https://www.electronjs.org/docs/latest/tutorial/process-model), vendor documentation).

| Job | Owner today | Owner in the documented shape |
|---|---|---|
| Windows, menu, deep links, ⌘Q, spawning the daemon | main | main |
| Long-lived connections to the daemon | renderer (5 `EventSource` sites) | utility process |
| Short request/response to the daemon | renderer (29 `fetch` sites) | renderer, for create, turn, interrupt, end, patch, list |
| Workspace files, watch, search, diff | Python, as 10 HTTP routes and 1 SSE | utility process, as `fs` and `git` calls |
| CLI sign-in ptys | Python, as 4 routes, a table and drain threads | utility process |
| Model discovery (Ollama tags and show, CLIs on `PATH`) | Python | utility process |
| Serving the page | Python, `/` → `web/dist/reveal.html` | main, `win.loadFile` from the bundle |
| Per-session projections the window polls (`/tasks`, `/runs`, `/children`, `/language`) | Python, re-derived per request; 4 renderer timers | utility process, folded from frames it already forwards |
| Sessions, turns, record writing, topology runs, MCP back-channel | Python with the kernel in-process | Python with the kernel in-process |
| Drawing | renderer | renderer |

The rows that change are the refactor. The last two rows do not move.

## The client seam

`web/vm/client.ts` defines `SubstrateClient`, three methods: `fetchJson`, `streamRecord`, `streamRecordByPath`. Its header says a browser shell plugs in `BrowserSubstrateClient` (fetch and EventSource), and "a different shell — Electron in-process, a test harness — plugs in its own adapter without touching the controller." `SessionController` depends only on the interface.

The seam is right and half-used. The editor does not use it: `FileTree.tsx` line 91 and `Search.tsx` line 107 each construct an `EventSource`, `Centre.tsx` lines 860–861 issue two `fetch` calls, and `AuthPromptCard.tsx` line 110 opens a pty stream. Those sites reach the daemon around the seam, so a transport change would have to find each one.

The replacement first makes the seam the one door: every renderer network call goes through a client module under `web/vm/`, and a lint rule (ESLint's `no-restricted-globals` on `fetch` and `EventSource` outside that module) fails a commit that adds a site elsewhere. This is the Anti-Corruption Layer move the kernel refactor made at its stage 0 with `substrate_boundary.py` and an import contract. With the door in place, the transport changes behind it.

**Refactoring.** Move Function for each direct site into the client module, under today's names and transport. The lint rule lands in the same card as the last move, with its baseline at zero.

## Per-pane record streams

`BrowserSubstrateClient._openSse` opens one `EventSource` per call (`client.ts` lines 86–122); `SessionController.attachStream` reconnects every 1,000 ms through `handleStreamError` (`session_controller.ts` lines 1612–1645). Each attached pane holds one of Chromium's six per-origin slots for the life of a running session. MDN states the limit: "When not used over HTTP/2, SSE suffers from a limitation to the maximum number of open connections … This limit is per browser + domain" ([Using server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events), standards documentation). The repro re-run on 2026-12-02: six streams held, three same-origin GETs never settle; two closed, the GETs settle in 71 ms.

The replacement is a record host, a utility process forked by main with `utilityProcess.fork` and `serviceName: "substrate-record-host"`. It connects with Node's `http` module to the daemon's existing `/api/session/<id>/events` endpoint, over `$SUBSTRATE_HOME/daemon.sock` or the TCP port. Main creates a `MessageChannelMain` per pane, gives one end to the host with `postMessage(message, [port])`, and the other to the window with `webContents.postMessage('port', null, [port])`; the preload receives it as `e.ports[0]` ([utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process), [MessagePorts in Electron](https://www.electronjs.org/docs/latest/tutorial/message-ports), vendor documentation). `ElectronSubstrateClient` implements the same three methods: `fetchJson` stays a renderer `fetch`; `streamRecord` and `streamRecordByPath` subscribe over the port and translate port messages into the same `StreamHandlers` calls. `SessionController` does not change. `STREAM_ATTACHED`, `STREAM_RECONNECTING` and `STREAM_CLOSED` fire at the same points.

VS Code made the same move in 2022: "we contributed a new utility process API to Electron. This API enabled us to move the extension host away from the renderer process and into a utility process," relaying one port per window through main and the preload ([Migrating VS Code to Process Sandboxing](https://code.visualstudio.com/blogs/2022/11/28/vscode-sandbox), first-party engineering blog).

| Alternative | What it fixes | What it costs | Verdict |
|---|---|---|---|
| One multiplexed SSE in the renderer | Five slots to one | Every byte stays in Chromium's network stack; the ceiling moves from six streams to one | Rejected |
| HTTP/2 or WebSocket from the renderer | The per-origin cap | The backend has no TLS, and Chromium speaks HTTP/2 only over TLS; keeps networking in the page | Rejected |
| Streams in main | No new process | The host parses and re-posts every frame of every attached session, the 37,603-row W1 session several times over; on main's event loop that work sits beside the menu and ⌘Q, measured at 1.0 s on a busy page | Rejected |
| Electron's `net` module in the host | Built-in | `net` "uses Chromium's native networking library" ([net](https://www.electronjs.org/docs/latest/api/net)) and shares Chromium's pools | Rejected; Node `http` |
| Utility process, Node `http`, a `MessagePort` per pane | A port is IPC, not a socket; Node's `http.Agent` has no per-origin cap; a host crash costs streams that reconnect | One new process and one relay | **Use this** |

**Refactoring.** Branch by Abstraction. `SubstrateClient` is the abstraction. `ElectronSubstrateClient` is added beside `BrowserSubstrateClient`; panes switch to it in the Electron shell; the browser client stays as the adapter for `vm_smoke.ts` and the harness, which run without Electron.

## The workspace watch and the file service

`EditorView.tsx` lines 286–287 render `FileTree` and `Search` together, the inactive one at `display: none`, and each holds its own `/files/watch` stream. On the daemon, `_workspace_snapshot` re-walks the workspace every 0.5 s per stream, with `.git` the only exclusion and a 20,000-file cap (`server.py` lines 3446–3453). In this repository on 2026-12-02 the walk spent the cap on `node_modules`, `captures`, `dist-electron*` and `build` before reaching `web/`, the first `web/` file sitting at index 28,800 of 29,267. The other ten editor routes (`/files`, `/files/list`, `/files/find`, `/file` GET and PUT, `/lines`, `/bytes`, `/diff`, `/search`, `/search/replace`, `server.py` lines 5144–5459) are request/response file and git calls behind HTTP.

These routes exist because a sandboxed page cannot read a file. A Node process can. The replacement is a file service in the host: direct `fs` and `git` calls, one `fs.watch` per workspace shared by every subscriber, the generated directories excluded, and change frames on the pane's port. Twelve of the 37 editor signals change emit site; none changes meaning.

The walk's exclusion list and the `truncated` flag are a defect in today's code (the watcher sees no `web/` file). The fault is fixed in its own change on the daemon before this move, as the method requires, so the host inherits a watcher that works and the move preserves that behaviour.

**Refactoring.** Strangler Fig, route by route, under Parallel Change. Expand: the host serves the watch, then each file call, and the client module's file methods route to the host. Migrate: the editor's components call the client module, which they already do after the seam work. Contract: the daemon's eleven file routes are removed after their gates move to the host path.

## CLI sign-in

`/api/cli/{name}/pty/{start,stdin,close,stream}`, the `cli_pty_sessions` table, its lock and one `cli-pty-{sid}` drain thread per pty (`server.py` lines 4439–4537, 1732–1776) carry a child process's bytes through Python to an `EventSource` in `AuthPromptCard.tsx`. A pty is a child process with a file descriptor. The host spawns it and posts its bytes on the pane's port; stdin goes back the same way.

Spawning a pty from Node needs a native module. Adding it is a dependency decision recorded as `agent-resolved` with `WORKING_AGREEMENT.md`'s permitted list updated in the same turn (AGENTS.md "What you should never do"), and the module's real API and its packaging under electron-builder are written as a bridge mapping before the card that imports it (TECHNIQUES #46).

**Refactoring.** Move Function, behind the client module's pty methods. Remove Dead Code takes out the table, the lock and the drain threads.

## Polled projections

The controller polls four endpoints: `/tasks` every 3 s, `/runs` every 2 s, `/children` every 500 ms, and `/language` 200 ms after each `Returned` (`session_controller.ts` lines 710–791; `server.py` lines 5567–5621, 5912). Each fact is already a frame on the record: `BackgroundTaskEnded`, `TopologyRunStarted` and `TopologyRunEnded`, the delegate child's `parent_session_id`, `LanguageProfile` and `LanguageDrift`. A poller substitutes for a frame the reader has not folded. The host forwards every frame of every attached session, so it can fold these projections as frames arrive and answer the renderer from memory, the event-sourcing shape (Fowler, [Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html)).

Behaviour is preserved when each fold's answer equals the endpoint's answer on the same record. The endpoints stay on the daemon as reference implementations for outside consumers, and the equality test runs the two against committed records.

The `/language` endpoint re-profiles every text of the record per request (128.5 s on the 370 MB dev record on 2026-12-02). That is a performance defect, fixed on the kernel side as `TARGET-2026-12-02-connection-architecture-language-stage.md` sets out, before its fold moves to the host.

**Refactoring.** Combine Functions into Class: one fold per projection in the host. Substitute Algorithm at each controller poll site. Remove Dead Code for the four timers.

## Request-time caches

`App` holds six caches (`server.py` lines 153–171): `language_cache`, `record_summary_cache`, `version_cache`, `model_thinking_cache`, `responder_cache`, `assay_cache`. A cache keyed on a request is a projection that was never written down. The record-derived ones become host folds; the Ollama probes move with model discovery; `responder_cache` is the daemon's own and stays.

**Refactoring.** Remove Dead Code, each cache in the card that removes its last reader.

## The page

The daemon serves `/` from `web/dist/` (`server.py` lines 3738–3743, 7027–7040), so the window cannot paint until the Python port is known. `win.loadFile` loads the page from the bundle. The daemon's Host and Origin checks then guard API calls only. The page's CSP (`web/reveal.html` line 13) allows `'self'` for connections, and the origin changes from `http://127.0.0.1:<port>` to `file://`, so the remaining short `fetch` calls to the daemon need the CSP's `connect-src` and the daemon's `_origin_ok` to name the new origin. The `csp_holds` gate checks it.

**Refactoring.** Move Function, with a Characterization test of the CSP and origin checks first.

## The preload

`electron/preload.ts` exposes six bridge entries; none carries application traffic. The target adds one: receive the pane's port and hand it to the page. Electron's MessagePorts tutorial gives the form: only `postMessage` methods transfer ports, never `send` or `invoke`. The preload change triggers the Electron checklist review.

**Refactoring.** Add the entry in the card that first consumes it, the first pane attached through the host.

## The daemon

After the moves, `server.py` serves four route families: sessions (`POST /api/session`, `/turn`, `/interrupt`, `/end`, `GET`, `PATCH`, `DELETE`), one record stream, topologies and applications, and MCP. Its listeners, `_Trace`, the boot scan, the shutdown waiter and the watchdog stay. Python's `http.server` "is not recommended for production" ([http.server](https://docs.python.org/3/library/http.server.html)); as a local sidecar whose handlers read manifests and projections, it serves, and no handler reads a whole record.

The by-path record stream (`/api/records/by-path/events`, line 5847) differs from the session stream only in how the root is named, and already disagrees with it on when to end. It folds into one route that takes a session id or a record root.

**Refactoring.** Mikado Method orders the deletions: attempt a removal, note what breaks (a gate, a harness, a test), revert, move that dependent first. Remove Dead Code takes each route when nothing calls it.

## Vocabulary and signals

The window's locked vocabulary is `web/vm/signals/versions/current.json` (v0.76, 167 tags on 2026-12-02), and every tag carries an `emit_site`. Moving an emitter between processes changes that field, so each move is a vocabulary change: a typed proposal, a version bump, a rationale entry (`grammar/PRINCIPLES.md` commitment 3). The host adds its own events, proposed for the transport stage in the diagnosis: `RECORD_HOST_STARTED` (pid, service name), `RECORD_PORT_OPENED` and `RECORD_PORT_CLOSED` (pane, session id, reason). No tag changes meaning.

## Existing code to imitate

`SubstrateClient` is a correct port with one supplier. `SessionController` is a Presentation Model with no DOM and no framework, folding envelopes once per animation frame, and it does not need to change. `substrate_boundary.py` and its import contract are the boundary-module pattern this refactor repeats on the renderer side. `electron/identity.json` already separates the two installs' names, stores and logs, so a host process inherits the right `SUBSTRATE_HOME` from main.

## The standard implementation

```
electron/
  main.ts            windows, menu, deep links, ⌘Q; spawns the daemon; forks the host;
                     creates a MessageChannelMain per pane; loadFile for the page
  preload.ts         today's six entries, plus one: receive the pane's port
  record_host/       the utility process
    main.ts          entry; parentPort; one subscription table per pane
    streams.ts       Node http to the daemon's record stream, over daemon.sock or TCP
    folds.ts         tasks, runs, children, language
    files.ts         list, read, write, lines, bytes, diff, find, search, replace; fs.watch
    pty.ts           CLI sign-in
    discovery.ts     Ollama tags and show; CLIs on PATH
web/vm/
  client.ts          SubstrateClient; BrowserSubstrateClient for the harness and vm_smoke
  electron_client.ts ElectronSubstrateClient over the port
                     (the one module allowed fetch and EventSource; lint-enforced)
server.py            the kernel's daemon: sessions, one record stream, topologies, MCP
```

The renderer holds no long-lived socket. Main stays idle enough that ⌘Q stays near 1.0 s. The host holds every stream and every app-side service, and a crash in it costs streams that reconnect. The daemon is one program. The record format, the kernel, `SessionController`, and the meaning of every window signal are as they were.
