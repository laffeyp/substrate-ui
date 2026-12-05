# RESEARCH — the browser/server connection architecture, round 2

*2026-12-02. Supersedes `RESEARCH-2026-11-30-connection-architecture-r1.md`, now in `superseded/`. Round 1 found the mechanism and measured it well. It then treated the remedy as a design question for the Architect, with six candidate fixes, and asked for two rulings. That framing was wrong. The app's networking sits in the Chromium renderer because the app began as a browser page and was wrapped in Electron afterward; the networking never moved. Electron documents where it belongs. VS Code ships that shape. The remedy is a lookup, not a search. This round re-verifies every measured claim of round 1 against today's tree, corrects the three it got wrong, names the cause, and states the shape the app has to take. The repro scripts stay in `repro/`.*

## 1. Summary

substrate-ui is an Electron app whose every network call runs in the renderer. `grep` over `web/` finds 29 `fetch` call sites and 5 `new EventSource` sites; `electron/preload.ts` exposes six bridge entries and none carries network traffic; `electron/main.ts` makes one HTTP call of its own, a 500 ms liveness probe to `/` at startup. The backend is stdlib `ThreadingHTTPServer`, HTTP/1.1 without TLS, on one origin `127.0.0.1:<port>` (and a Unix socket at `$SUBSTRATE_HOME/daemon.sock`, which nothing in the window uses). Chromium budgets six connections per origin. Each long-lived Server-Sent Events stream holds one for its life. With an editor open and three sessions attached, five of six are held before any click, and the editor's reads queue inside the browser against nothing visible. Re-run today, the round 1 repro reproduces: six streams held, three same-origin GETs never settle; close two and they settle in 71 ms.

That mechanism is correct. The cause behind it is not a design the project chose. The window was a read-only browser console in June 2026 (kit `ADDENDUMS.md`, Addendum A); the browser path was retired on 2026-10-08 and Electron became the only shell; the per-component EventSource pattern a web page is forced into stayed, and each feature since copied it. The BLACKBOARD holds no `user` or `agent-resolved` entry choosing renderer-owned sockets. `client.ts` reserved an adapter seam for "a different shell — Electron in-process" on the day it was written and nothing ever filled it.

Electron's process model puts privileged, long-lived I/O in the main process or a utility process and leaves the renderer to draw. Frames reach a renderer over a `MessagePort`, which never touches Chromium's network stack. VS Code moved its extension host into exactly such a utility process in 2022 and relays a `MessagePort` to each window's renderer through main and the preload script. That is the shape. Section 5 maps it onto this app. Two server-side defects found in round 1 stand regardless of transport and are confirmed here with corrected numbers: the watch walk's 20,000-file cap is spent on `node_modules` and build output before the first `web/` file, and a session stream reattached at or past the record's tail never closes. One round 1 defect claim is withdrawn: the by-path record route already closes on a caught-up cursor.

## 2. Round 1's measurements, re-verified 2026-12-02

| Claim in round 1 | Checked today | Result |
| --- | --- | --- |
| Six streams held starve same-origin GETs; five do not | `repro/repro_budget.cjs` against `repro/server_pool.py`, `PV=HTTP/1.1`, playwright-core's Chromium, Electron 44.4.5 on the box | Six held: GETs `settled: false`. Two closed: 71 ms for three. Two held: 35 ms. Holds. |
| One record SSE per attached pane, held indefinitely for a running session | `web/vm/client.ts` lines 86–122 (`streamRecord` → `_openSse`, one `EventSource` per call); `web/vm/session_controller.ts` 1612–1645 (`attachStream`, reconnect every 1,000 ms through `handleStreamError`) | Holds. |
| FileTree and Search each open a watch stream and both stay mounted hidden | `web/app/editor/EditorView.tsx` 286–287: both components rendered, the inactive one at `display: none`; `FileTree.tsx` 91 and `Search.tsx` 107 each `new EventSource(.../files/watch)` | Holds. |
| A file open fires two fetches in parallel | `web/app/editor/Centre.tsx` 860–861: `fileRead` and `diffRead` issued together | Holds. |
| Watch walk cap 20,000, poll 0.5 s, `.git` the only exclusion | `server.py` 3446–3453: `WATCH_MAX_FILES = 20_000`, `WATCH_POLL_S = 0.5`, `_workspace_snapshot` | Holds. |
| 28,742 files in this repo; first `web/` file at index 28,276; zero `web/` files inside the cap | Re-walked today with the same rules | **29,267** files; first `web/` file at **28,800**; 467 `web/` files, **zero** inside the cap. First 20,000: `node_modules` 12,827, `captures` 2,372, `dist-electron` 1,490, `dist-electron-next` 1,487, `build` 1,102, `harness` 372, `_deprecated` 211. The tree grew 525 files in two days; the conclusion is unchanged. |
| With generated directories excluded the walk is 5,449 files | Re-walked excluding `node_modules`, `build`, `dist-electron*`, `captures`, `runs`, `dist`, `.venv`, `__pycache__`, `.mypy_cache`, `.ruff_cache`, `.pytest_cache` | **2,770** files. Round 1's set was narrower; either set makes the watcher see `web/`. |
| `_session_events` holds open when the cursor is at or past the tail | `server.py` 6034–6042: the exit fires only when the last frame is `RunFinalised` **and** `seq > since_seq` | Holds. A reconnect carrying the tail's seq never exits. |
| The `truncated` flag is consumed nowhere in `web/` | `grep` today | **Partly wrong.** The find and search summaries read their own `truncated` (`FileTree.tsx` 206, `Search.tsx` 191). The watch stream's `truncated` reaches the window only as the `FILES_WATCH_OPENED` signal payload (`signals.gen.ts` 983); no component reads it. |
| The by-path record route "has the same shape to check" for the beyond-tail hold | `server.py` 5895–5908 (`_record_events_by_path`): `is_final` is set on any `RunFinalised` regardless of `seq`, and the loop exits on it | **Wrong.** The by-path route already closes on a caught-up cursor. Only `_session_events` has the hole. |
| Main "holds the UDS path the daemon advertises (`daemon.sock`)" | `grep daemon.sock electron/main.ts` | **Wrong.** Main parses the TCP port from the server's `server bound port=` log line (`main.ts` 978). The socket path is `$SUBSTRATE_HOME/daemon.sock` by convention (`server.py` 7146–7151); main derives `SUBSTRATE_HOME` and so could derive the path, but holds nothing today. |
| Chromium speaks HTTP/2 only over TLS | Not re-tested; MDN's SSE guide gives HTTP/2 as the standard remedy and the backend has no TLS | Stands as stated. Moot under the shape in §5. |

## 3. What round 1 framed wrongly

Round 1 §11 asked the Architect to rule on "whether the per-pane stream model itself survives" and called it "a design commitment, not a bug." No such commitment exists on the record. The per-pane renderer stream was the only shape a browser page could have. The seam in `client.ts` says the original author knew it was provisional. Each later holder (the editor's two watchers, the auth pty stream, the delegate record stream) copied the neighbouring code. Copying is not deciding. There is nothing to rule on.

Round 1 §10 listed six fixes and weighed them. Three of them should not have been on the list:

- **F4, one multiplexed SSE at the application layer.** This re-invents, in the renderer, what the platform already provides out of it. It keeps every byte in Chromium's network stack and keeps the budget as a ceiling; it moves the ceiling from six streams to one.
- **F6, HTTP/2 or WebSocket.** The industry's answer for a browser that cannot leave the browser. This app can.
- **F1, lazy watch streams.** Correct as a renderer patch; moot once the watcher leaves the renderer. Kept below only as the interim if the transport round does not start at once.

Round 1 §8 did name "move long-lived connections out of the renderer" as a standard mitigation and F5 as "the structural fix with the smallest blast radius." It then set F5 beside F4 as alternatives for the Architect to choose between. The platform documentation settles that choice; §4 and §5 state how.

## 4. The cause

The app is a web page in an Electron wrapper, and its networking never moved.

- Kit `ADDENDUMS.md`, Addendum A (captured 2026-06-17 to 2026-06-23): substrate-ui is "a read-only console that projects a runtime's signal log into a browser UI," verified in headless Chrome under Playwright.
- The browser path was retired on 2026-10-08. Electron became the only shell. `electron/preload.ts` grew six bridge entries after that: platform, menu and deep-link listeners, close-window, pick-folder, open-record, and the two signal writers (`signal`, `signalBatch`). None carries application traffic.
- `web/vm/client.ts` header, unchanged since it was written: "A shell running in a browser plugs in `BrowserSubstrateClient` (fetch + EventSource). A different shell — Electron in-process, a test harness — plugs in its own adapter without touching the controller." `SubstrateClient` is three methods: `fetchJson`, `streamRecord`, `streamRecordByPath`. The Electron adapter was never written.
- The streams added after the retirement (`FileTree.tsx` 91, `Search.tsx` 107, `AuthPromptCard.tsx` 110, `streamRecordByPath` for delegates) each construct an `EventSource` in a React component or in the browser client.

The consequence is the paste the Architect brought to this session, word for word: a web-first app wrapped in Electron keeps every fetch and SSE in the sandboxed renderer and inherits Chromium's six-connection ceiling, because moving the network layer to Node means designing an IPC bridge, and nobody did.

## 5. The shape, from the platform's documentation

Electron's process model: "The main process' primary purpose is to create and manage application windows." Renderers run web pages and have "no direct access to `require` or other Node.js APIs." A utility process "runs in a Node.js environment," and "the primary difference between the utility process and process spawned by Node.js `child_process` module is that the utility process can establish a communication channel with a renderer process using MessagePorts." It is meant for "untrusted services, CPU intensive tasks or crash prone components." ([Process Model](https://www.electronjs.org/docs/latest/tutorial/process-model))

`utilityProcess.fork(modulePath[, args][, options])` returns a `UtilityProcess` with `postMessage(message, [transfer])` where `transfer` is `MessagePortMain[]`, a `'message'` event for what the child posts on `process.parentPort`, `'spawn'`, `'exit'`, `kill()`, and a `serviceName` option that names it in `app.getAppMetrics()`. It can only be called after `app` is ready. ([utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process))

MessagePorts: "only the `postMessage` methods can transfer `MessagePort`s" — `ipcRenderer.postMessage` and `WebContents.postMessage`, never `send` or `invoke`. Main hands a port to a window with `webContents.postMessage('port', null, [port1])`; the preload receives it as `e.ports[0]` on `ipcRenderer.on('port', ...)`. The tutorial's named patterns include "Worker process" and "Reply streams," the latter being one request answered by a stream of messages on a port, closed when done. ([MessagePorts in Electron](https://www.electronjs.org/docs/latest/tutorial/message-ports), [MessageChannelMain](https://www.electronjs.org/docs/api/message-channel-main))

The `net` module is available in Main and Utility processes and "uses Chromium's native networking library instead of the Node.js implementation"; `net.fetch` works "using Chromium's network stack." ([net](https://www.electronjs.org/docs/latest/api/net)) That matters here: the six-per-origin pool is Chromium's, so a host that wants no such cap uses Node's `http` module, which `main.ts` already imports for its liveness probe, not Electron's `net`.

MDN on the budget itself: "When not used over HTTP/2, SSE suffers from a limitation to the maximum number of open connections … This limit is per browser + domain," with six as the figure. ([Using server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events))

The reference implementation is VS Code, 2022: "we contributed a new utility process API to Electron. This API enabled us to move the extension host away from the renderer process and into a utility process that is created from the main process." "There is one extension host per opened window." Port relay: "The shared process creates the message ports P1 and P2 and keeps P1. P2 is sent via Electron IPC to the main process. The main process forwards P2 to the requesting renderer process. P2 ends up in the preload script of that renderer process. The preload script forwards P2 into the renderer main script." Result: "we can communicate directly between the renderer and extension host without impacting any other process, such as the main process handling all user input." ([Migrating VS Code to Process Sandboxing](https://code.visualstudio.com/blogs/2022/11/28/vscode-sandbox)) VS Code's 2026 Agent Host keeps the pattern: "VS Code uses a message port for local IPC and AHP JSON-RPC over WebSocket for remote connections." ([Agent Host architecture](https://code.visualstudio.com/docs/agents/concepts/agent-host))

### 5.1 Mapped onto substrate-ui

| Today | Target |
| --- | --- |
| `BrowserSubstrateClient._openSse` opens an `EventSource` per pane in the renderer | A **record host**, a utility process forked by main (`utilityProcess.fork`, `serviceName: "substrate-record-host"`), holds every record stream. It connects with Node `http` to the server's existing `/api/session/<id>/events` and `/api/records/by-path/events` endpoints, over the Unix socket (`socketPath: $SUBSTRATE_HOME/daemon.sock`) or the TCP port. Node's `http.Agent` has no per-origin cap. The server changes nothing. |
| Each pane's controller parses SSE frames itself | Each pane holds one end of a `MessageChannelMain` pair; the host holds the other. The host posts each envelope on the pane's port as it arrives, in order. The port is a `MessagePort` in the renderer: no socket, no budget. |
| `SessionController` calls `client.streamRecord(sessionId, lastSeq, handlers)` | `SessionController` is untouched. A new `ElectronSubstrateClient` implements the same three-method `SubstrateClient`: `fetchJson` stays `fetch` in the renderer (short, request/response; six slots are ample); `streamRecord` and `streamRecordByPath` ask the host for a subscription over the port and translate port messages into `StreamHandlers` calls. `onOpen`, `onEnvelope`, `onClose`, `onError` keep their meaning; the `end` event and the `since_seq` resume are the host's to honour. |
| The preload exposes `signal`/`signalBatch` and no network | The preload gains one entry: receive the pane's port from main (`ipcRenderer.on('port')`, `e.ports[0]`) and hand it to the page, the VS Code relay in one hop. |
| `FileTree.tsx` and `Search.tsx` each open `/files/watch` | The host holds one watch per session, subscribed by whichever components want it; the renderer receives change frames on the same port. Two renderer streams become zero. |
| `AuthPromptCard.tsx` opens a pty stream | Same host, same port, a channel per pty session. |
| `refreshLanguage` fetches `/language` after each `Returned` | Stays a `fetch`; with the kill switch (sprints 550–552) it answers in milliseconds. Not a stream; not the host's concern. |
| The server's SSE endpoints serve the window | The server's SSE endpoints serve the host, the harness, `curl`, and any outside consumer, unchanged. |

What the move does not touch: `server.py`; the record format; the kernel; the window vocabulary's `STREAM_ATTACHED`, `STREAM_RECONNECTING`, `STREAM_CLOSED` (the controller still emits them at the same points); the gates that assert on them. What it adds: one utility-process entry file under `electron/`, one adapter file beside `client.ts`, a preload entry, a `MessageChannelMain` per pane in `main.ts`, and a host-process vocabulary pair for port open and close (§7).

Why a utility process rather than main itself: the host reads and re-posts every envelope of every attached session, which on a busy day is the 37,603-row W1 session several times over; the process-model page names "CPU intensive tasks or crash prone components" as the utility process's purpose, and a parse error or a hung socket in the host then cannot stall main, which handles the menu, ⌘Q and the window lifecycle (W12 measured ⌘Q at 1.0 s on a busy page; the host must not lengthen that).

## 6. The two server-side defects that stand on their own

These are bugs in `server.py` whatever the transport, and the host in §5 would hit the second one as the browser does.

**6.1 The watch walk spends its cap on generated directories.** `_workspace_snapshot` walks sorted with `.git` the only exclusion and stops at 20,000. In this repo today that is 29,267 files, `web/` beginning at index 28,800, so the watcher's view holds no `web/` file. It re-walks every 0.5 s per stream (round 1 measured 129 ms warm, 402 ms cold). Exclude generated directories (`node_modules`, `build`, `dist-electron`, `dist-electron-next`, `web/dist`, `captures`, `runs`, the tool caches), keep the cap as backstop, and surface `truncated` in the tree (today it reaches the window only inside the `FILES_WATCH_OPENED` payload). With that exclusion the walk is 2,770 files.

**6.2 `_session_events` never ends on a caught-up cursor.** The exit predicate at `server.py` 6034–6042 requires a `RunFinalised` with `seq > since_seq`. A client that reattaches carrying the tail's own seq, the normal state after a drain, holds a socket and a server thread until it hangs up. The by-path route (`_record_events_by_path`, 5895–5908) already treats any `RunFinalised` as final; `_session_events` takes the same rule: when the record's last frame is a `RunFinalised` at or before `since_seq`, write `event: end` and return. One predicate, one test.

## 7. Vocabulary

Round 1 §9 stands: the window has no fetch-lifetime signal, and the queue was diagnosed from socket censuses, not from the record. The host adds its own observable events. Proposed for the transport round, through the proposal taxonomy, not adopted here: `RECORD_HOST_STARTED` (pid, service name), `RECORD_PORT_OPENED` / `RECORD_PORT_CLOSED` (pane, session_id, reason), and a `FETCH_ISSUED` / `FETCH_SETTLED` pair or its batched form for the fetches that remain in the renderer.

## 8. Sequence

1. **Now, server-side, independent of transport:** 6.1 and 6.2. Each is a defect fix with a test. Neither waits on the host.
2. **The transport round, one roadmap:** the record host, the per-pane port, `ElectronSubstrateClient`, the preload relay, the watch and pty channels moved, the vocabulary pair ratified, gates asserting the controller's existing stream signals still pass, and the W1 long-session gate run against the host. The browser client stays as the harness's and `vm_smoke`'s adapter.
3. **Only if the transport round does not start at once:** the round 1 F1 patch (watch streams opened only while their tab shows), to lift the steady-state count from five to four. It is removed again by step 2.

No ruling precedes step 1 or step 2. The per-pane subscription survives; the per-pane socket does not. The question round 1 posed is dissolved, not decided.

## 9. Sources

- Electron, [Process Model](https://www.electronjs.org/docs/latest/tutorial/process-model); [utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process); [MessagePorts in Electron](https://www.electronjs.org/docs/latest/tutorial/message-ports); [MessageChannelMain](https://www.electronjs.org/docs/api/message-channel-main); [Inter-Process Communication](https://www.electronjs.org/docs/latest/tutorial/ipc); [net](https://www.electronjs.org/docs/latest/api/net). Fetched 2026-12-02.
- MDN, [Using server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events). Fetched 2026-12-02.
- VS Code, [Migrating VS Code to Process Sandboxing](https://code.visualstudio.com/blogs/2022/11/28/vscode-sandbox) (2022-11-28); [Agent Host architecture](https://code.visualstudio.com/docs/agents/concepts/agent-host). Fetched 2026-12-02.
- This repo, read 2026-12-02: `web/vm/client.ts`, `web/vm/session_controller.ts`, `web/app/editor/EditorView.tsx`, `FileTree.tsx`, `Search.tsx`, `Centre.tsx`, `web/reveal/transcript/AuthPromptCard.tsx`, `electron/main.ts`, `electron/preload.ts`, `server.py`, `package.json` (Electron 44.4.5).
- `repro/repro_budget.cjs` and `repro/server_pool.py`, re-run 2026-12-02 with `PV=HTTP/1.1`.
- `../../../../sdd-kit-3/ADDENDUMS.md`, Addendum A (the browser-console origin); BLACKBOARD entries of 2026-11-29 and 2026-11-30 (the record-read-stalls and connection-architecture findings).
