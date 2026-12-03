# DESIGN — the app's architecture, and the path to it

*2026-12-02. Companion to `RESEARCH-2026-12-02-connection-architecture-r2.md`, which settled the transport. This document widens the frame to the whole app: what each process is for, where the record is read, where it is written, and what order the work goes in. The four research documents in `../2026-11-29-record-read-stalls/` measured the symptoms; this document states the shape that removes their class. Every number below was re-measured on 2026-12-02 unless a line says otherwise.*

## 1. What the app is

Four processes, one file tree.

| Process | Today | Source |
| --- | --- | --- |
| Electron main | Spawns the Python server, parses its port from the `server bound port=` log line, manages the window, writes the window's signal trace from IPC. Makes one HTTP call of its own, a 500 ms liveness probe. | `electron/main.ts` |
| Chromium renderer | Draws. Also owns every network connection: 29 `fetch` sites and 5 `new EventSource` sites under `web/`. | `web/` |
| Python server | stdlib `ThreadingHTTPServer` on `127.0.0.1:<port>` and a Unix socket at `$SUBSTRATE_HOME/daemon.sock`. 7,346 lines. Builds session topologies, runs turns, serves request/response and Server-Sent Events. | `server.py` |
| The kernel's producers | Run inside the server process. Write the session record: append-only, segmented, payloads over 64 KiB as blob claim checks. | `../substrate/src/substrate/` |

The record on disk is the product. Everything the window shows is, or should be, a projection of it. The kernel's own design says so: a topology's unit is the finished turn and its record (BLACKBOARD, 2026-11-23 user decision), and the transcript is a fold over record frames delivered by a follower.

## 2. The one rule, and the four places it is broken

**The record is the event log. Every read is a projection of it, built as frames arrive or materialised at write time. Nothing scans the whole record on a request thread, and nothing re-derives from text what a frame already states.**

This is the event-sourcing discipline as Fowler states it: application state is rebuilt by replaying the log, and because full replay is slow, systems keep projections and snapshots and replay only what came after ([Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html), [Memory Image](https://martinfowler.com/bliki/MemoryImage.html)). The kernel already follows it for the transcript (the follower delivers frames; the controller folds them) and for language measurement (a producer writes `LanguageProfile` frames per turn). It is broken in four places, each measured:

| Break | Where | Cost, measured 2026-12-02 on the 559 MB installed record (12,303 frames) |
| --- | --- | --- |
| The turn-index scan redeems every blob to read one integer | `../substrate/.../session_registry.py` `_next_turn_index_from_record`, `resolve_blobs=True` | Whole-record read: 1.27 s resolved against 0.25 s raw. `UserMessage` is never blobbed (0 of 51). Runs on the turn POST before `TURN_ACCEPTED`. |
| The session stream redeems and ships every `PromptComposed` blob | `server.py` `_session_events`, `api.attach(record_root, resolve_blobs=True)` | 581 `PromptComposed` frames, all blobbed, 500 M characters of prompt text shipped to a renderer that marks the kind `ignored` (`session_controller.ts` `KIND_DISPOSITION`). |
| The language view re-profiles every text of the record on each request | `../substrate/.../language_view.py`, `language_lines` over `resolve_blobs=True` | 128.5 s on the 370 MB dev record today (109.9 s on 2026-11-29). The window reads only the user, model and relation streams; 500 M of the ~500.1 M characters profiled are the composed stream it never draws. Companion document: `DESIGN-2026-12-02-language-architecture.md`. |
| The renderer holds the long-lived sockets | `web/vm/client.ts`, `FileTree.tsx`, `Search.tsx`, `AuthPromptCard.tsx` | Five of Chromium's six per-origin slots held with an editor open and three sessions attached; the repro re-run today: six held, GETs never settle; two closed, 71 ms. `RESEARCH-2026-12-02-connection-architecture-r2.md`. |

The first three convoy on the server's request threads under the GIL (the 2026-11-29 freeze: six request threads each inside a whole-record read, `take_gil` dominating every stack). The fourth queues inside the browser. They are one failure class in two processes: long work occupying a bounded pool that short requests share.

The Python documentation says `http.server` "is not recommended for production" and "only implements basic security checks" ([http.server](https://docs.python.org/3/library/http.server.html)). As a local sidecar on a Unix socket, with handlers that only read manifests and projections, it serves. The convoy was CPU-bound work inside handlers, not the server library; the rule above is what makes the library adequate.

## 3. The target topology

| Process | Responsibility | What leaves it |
| --- | --- | --- |
| Electron main | Lifecycle: spawn the server, fork the record host, create windows, hand each pane a `MessagePort`, the menu, ⌘Q. | Nothing new. Main must stay idle enough that ⌘Q on a busy page stays near the measured 1.0 s. |
| Record host (new; `utilityProcess.fork`) | Holds every long-lived connection: record streams, workspace watches, pty streams. Connects with Node `http` to the server's existing SSE endpoints over `daemon.sock` or the TCP port. Node's `http.Agent` has no per-origin cap. Folds per-session projections as frames arrive (the language lanes first) and answers the renderer from memory. Posts envelopes to each pane's port in order. | Every `EventSource` in `web/`. |
| Renderer | Draws. Keeps `fetch` for short request/response; six slots are ample once no stream holds one. `SessionController` unchanged behind an `ElectronSubstrateClient` that implements the existing three-method `SubstrateClient` over the port. | Every socket. |
| Python server | Request/response, SSE for the host and outside consumers, topology build and turn execution. Handlers read manifests and projections; none reads a whole record. Anything that must compute on demand is single-flight: one computation, concurrent callers wait on it. | Whole-record scans in handlers. Blob redemption of kinds the consumer ignores. |
| Kernel producers | Write the record, and write the projections the window needs at write time: the turn index on the manifest, the language profiles with their window values. The model call streams, and its deltas land as frames. | Nothing. The record format and the vocabulary grow only through proposals. |

Electron's own documentation is the authority for the split: the renderer has no Node; the utility process "runs in a Node.js environment" and "can establish a communication channel with a renderer process using MessagePorts"; it exists for "untrusted services, CPU intensive tasks or crash prone components" ([Process Model](https://www.electronjs.org/docs/latest/tutorial/process-model), [utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process), [MessagePorts](https://www.electronjs.org/docs/latest/tutorial/message-ports)). VS Code moved its extension host to exactly this in 2022 and relays a port per window through main and the preload ([Migrating VS Code to Process Sandboxing](https://code.visualstudio.com/blogs/2022/11/28/vscode-sandbox)).

## 4. The live path

What the user sees during a turn is also a projection of the record, so the record has to hold what happens while it happens.

- **The model call streams.** Ollama's REST `/api/chat` streams by default ([openapi.yaml](https://docs.ollama.com/openapi.yaml): `stream` default `true`); the kernel's single-shot path hardcodes `"stream": False` (`adapters/models.py` line 385). `astream_chat` (sprint 554a) exists and nothing in the session topology calls it; `_streams(driver)` narrows only harness CLIs. `ModelThinking` frames land today from the single-shot `message.thinking` (sprint 554, kernel `3d6d0fd5`, window `836ed98`). The remaining step is the streaming read on the native tool path, with deltas coalesced to frames at a fixed cadence (the thinking research measured ~250 ms as the cadence that doubles the frame count and loses nothing). Median call 4.9 s to 43 s, p90 126 s (the latency research): that wait becomes visible work.
- **The running step is drawn.** `ProducerStarted`, `TriggerFired`, `ProducerCompleted` are on the record and marked `ignored` by the renderer (`KIND_DISPOSITION`). A running model step and a dead one look the same from outside. One transcript row per running producer, from frames that already exist.
- **Admission is a frame.** A message typed mid-turn is admitted to the queue (`try_enqueue_turn`) and nothing says so until the running turn's lock releases; `TURN_ACCEPTED` fires at hand-off to the kernel. The vocabulary has `TURN_SUBMITTED`, `TURN_ACCEPTED`, `TURN_ACK`, `TURN_PARKED`, `TURN_INTERRUPTED`, `TURN_REFUSED` and no queued state. A `TURN_QUEUED` tag (position) at admission, proposed through the taxonomy, closes the T6 disagreement the stalls research named.

## 5. The path

Four stages. Each is one roadmap of normal-sized sprints (the 2026-11-29 cadence ruling). Stages 1 and 2 are server- and kernel-side and do not wait on the transport; stage 3 is the transport; stage 4 builds on the host.

**Stage 1 — the server's read path.** Done when: `_next_turn_index_from_record` reads with `resolve_blobs=False` and its test pins that a blobbed `UserMessage` reads as "no turn index"; `_session_events` attaches raw and redeems per frame every kind except `PromptComposed` (every frame still on the wire, seqs contiguous, blobbed `ToolProgress` still redeemed); `_session_events` ends on a `RunFinalised` at or before `since_seq`, matching `_record_events_by_path`; `_workspace_snapshot` excludes generated directories (today 29,267 files with `web/` from index 28,800; 2,770 with the exclusions) and the watch's `truncated` reaches the tree; `_session_language` is single-flight. Measured on the 559 MB record: the attach ships kilobytes of claim checks instead of 500 M characters; the turn POST's scan drops from 1.27 s to 0.25 s.

**Stage 2 — the language projection.** `DESIGN-2026-12-02-language-architecture.md`. Done when `/language` on the 559 MB record answers in under one second with lanes equal to today's.

**Stage 3 — the transport.** `RESEARCH-2026-12-02-connection-architecture-r2.md` §5. Done when no `EventSource` remains under `web/`, every pane receives its envelopes over a `MessagePort` from the record host, the controller's `STREAM_ATTACHED`/`STREAM_RECONNECTING`/`STREAM_CLOSED` signals fire at the same points, `gates:electron` passes, and the W1 long-session gate (37,603 rows) passes through the host. The host's own vocabulary (`RECORD_HOST_STARTED`, `RECORD_PORT_OPENED`/`CLOSED`) is ratified in this stage.

**Stage 4 — the live path.** §4. Done when a thinking-capable model's call shows deltas while it runs, a running producer has a transcript row, and a message typed mid-turn draws its queued state at admission. The host carries the deltas; the record holds them.

## 6. What does not change

The record format. The server's HTTP endpoints, which the harness, `vm_smoke`, `curl` and the kernel CLI use. The kernel's producer model. `SessionController` and the window's fold. The browser client, which stays as the harness adapter. Every vocabulary change named above (the `LanguageProfile` window fields, `TURN_QUEUED`, the host's tags) enters as a typed proposal and bumps the version; none is made inline.

## 7. Sources

- Fowler, [Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html); [Memory Image](https://martinfowler.com/bliki/MemoryImage.html).
- Electron, [Process Model](https://www.electronjs.org/docs/latest/tutorial/process-model); [utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process); [MessagePorts in Electron](https://www.electronjs.org/docs/latest/tutorial/message-ports); [net](https://www.electronjs.org/docs/latest/api/net). Fetched 2026-12-02.
- VS Code, [Migrating VS Code to Process Sandboxing](https://code.visualstudio.com/blogs/2022/11/28/vscode-sandbox).
- Python, [http.server](https://docs.python.org/3/library/http.server.html).
- Ollama, [openapi.yaml](https://docs.ollama.com/openapi.yaml) (`/api/chat` `stream` default `true`); [Streaming](https://docs.ollama.com/capabilities/streaming).
- This workspace, read and measured 2026-12-02: `server.py`, `electron/main.ts`, `electron/preload.ts`, `web/vm/client.ts`, `web/vm/session_controller.ts`, `web/vm/signals/versions/current.json`; kernel `adapters/models.py`, `topologies/session/__init__.py`, `session_registry.py`, `language_view.py`, `language_lines.py`, `language_producer.py`; records `s_5c3366c20c6443a88dc2e3ec` (559 MB, 12,303 frames) and `s_71722d3e901144b58b55783d` (370 MB, 22,134 frames).
- `../2026-11-29-record-read-stalls/` (four research documents, 2026-11-29) and `RESEARCH-2026-12-02-connection-architecture-r2.md`.
