# substrate-ui process design review: what runs where (round 4)

2026-12-05, round 4. Round 3 is in `superseded/`. Change from round 3: the daemon's listen queue, found by the prototype (card 661 r2), is raised at the source; the window host neither paces nor retries connects. Round 3's text follows with that section added. Round 3 itself replaced round 2: Round 2 stopped the pattern at the record streams. It left short requests in the renderer, trace reading and the daemon's health check in main, and all derivation from envelopes on the drawing thread. Each of those keeps a way for the app to stall. Round 3 applies the pattern to the whole app. Round 2's re-read of the code at `3e49e4a` stands: its counts, line numbers and the table "What the re-read changed" are not repeated here. The sequence that orders this work is `SEQUENCE-2026-12-05-connection-architecture-refactor-r5.md`.

## The rule

The window draws and speaks only through ports. Main manages windows and input. Network, file access, child processes and heavy computation run in other processes.

The Architect's ruling of 2026-12-05 sets the bar: after the refactor no request, stream or computation can stall the app because of how the work is placed. The refactor removes the limit; it does not narrow it.

The sources for the shape:
- Electron's process model: a utility process is for "untrusted services, CPU intensive tasks or crash prone components" and "can establish a communication channel with a renderer process using MessagePorts" ([process model](https://github.com/electron/electron/blob/main/docs/tutorial/process-model.md)).
- Ports reach a window only through `postMessage`: "the usual IPC methods like send and invoke cannot be used to transfer MessagePorts" ([MessagePorts in Electron](https://www.electronjs.org/docs/latest/tutorial/message-ports)).
- VS Code's sandboxing migration ([blog, 2022-11-28](https://code.visualstudio.com/blogs/2022/11/28/vscode-sandbox)):
  - On main: "it is critical to not overload the main process with too much work because it is also the process that is responsible for processing user input … A busy main process can result in an unresponsive user interface."
  - On ports: "Using message ports, we can communicate directly between the renderer and extension host without impacting any other process, such as the main process handling all user input."
  - VS Code runs "one extension host process per window". Its terminals and file watching are child processes of one shared process, which "all workbench windows and the main process can communicate with".

VS Code's account does not say whether its renderer makes network requests. That the window here makes none is this project's own decision. It rests on the measurement in the next section, not on VS Code.

## Main finding

substrate-ui is a browser page inside Electron. The page opens every connection the window makes to the daemon, and it does every derivation from the record on the thread that draws. All windows share one network session: `new BrowserWindow` (`electron/main.ts:727`) names no `partition`. Chromium's limit of six connections per origin is therefore one pool for every window together.

Card 657's gate measured the result in the running app on 2026-12-05:
- With six streaming session panes and two editors, 24 requests stayed pending for 15 to 56 s. They were both editors' file listing, diff, line, byte and search requests, the seventh session's `/api/session`, `/api/models`, `/api/bundles` and `/api/workspaces`, and the controllers' own `/language` and `topology_graph` reads. The editors' watch streams never opened.
- With three panes, every step settled in under 400 ms.
- Five panes also failed, because each open editor holds two watch streams.

The same placement costs time in two other processes:
- **Main.** It reads and parses the daemon's `server.jsonl` with synchronous calls every 250 ms and before each record it checks (`readServerRecords`, `electron/main.ts:145–171`). It receives every window signal over IPC and writes and checks it (`:339–354`). Both grow with the trace, on the process that handles input and ⌘Q.
- **The renderer.** It turns every envelope into rows and folds on its one thread (`SessionController.drainBatch`, `web/vm/session_controller.ts:1694`). The work is time-sliced per frame but never leaves that thread, and no Web Worker exists under `web/`. The long-session gate (`harness/shakeout/long_session_open.ts`, 20,000+ envelopes, a 1.5 GB working-set budget) exists because a long session can kill the page. Its header records that it failed when it was written.

## Process responsibilities

| Job | Owner today | Owner after the refactor |
|---|---|---|
| Windows, menu, deep links, input, ⌘Q, spawning the daemon | main | main, nothing else |
| Long-lived record streams | renderer (`EventSource`) | the window host |
| Every short request to the daemon (`fetchJson`, `daemonFetch`) | renderer | the window host, over the pane's port |
| Derivation from envelopes: transcript rows, folds, lanes, the stream lens, tasks, runs, children, language | renderer's drawing thread, and the daemon by re-read | the window host; the renderer receives drawn-ready state |
| Workspace files, watch, search, diff | Python daemon, 10 routes and one SSE | the shared service host |
| CLI sign-in ptys | Python daemon | the shared service host |
| Model discovery | Python daemon | the shared service host |
| The daemon's liveness | main (`pollHealth`, `http.get`, `:683`) | the shared service host, reported to main |
| The trace: window signals, reading `server.jsonl`, the invariant checker | main | the shared service host; the window posts signals on its port |
| Serving the page | Python daemon, `/` | main, `win.loadFile` |
| Sessions, turns, record writing, topology runs, MCP | Python daemon with the kernel | unchanged |
| Drawing | renderer | renderer |

## Two kinds of host process

**The window host, one per window.** A utility process main forks when it creates a window, and kills when the window closes. It holds that window's panes:
- one port per pane;
- every request and stream the pane makes, sent to the daemon with Node `http` over the daemon's Unix socket (`server.py:7181`);
- the pane's derivation, folded from the envelopes as they arrive.

One window's host crashing affects only that window's panes, as VS Code's per-window extension host does. Node's `http.Agent` defaults `maxSockets` to `Infinity` (Node.js `http` documentation), so no per-origin cap applies. Each request carries a deadline and is cancelled when its pane or window closes. The caller receives a typed timeout or cancellation rather than a request left pending.

**The service host, one for the app.** A utility process main forks at start. It holds what windows share:
- the file service and one `fs.watch` per workspace;
- CLI ptys;
- model discovery;
- the daemon's liveness;
- the trace writer and invariant checker.

This mirrors VS Code's shared process for terminals and file watching. Main hears from it over IPC only what main must act on: daemon up or down, a fault to report, quit.

**The daemon's listen queue.** Both of the daemon's listeners keep socketserver's default `request_queue_size` of 5 (`_UnixHTTPServer`, `server.py:120`; `AppHTTPServer`, `:275`; Python `socketserver` documentation, `BaseServer.request_queue_size`). Chromium's six-connection pool hid this. The prototype (card 661 r2, `prototype/RESULTS.md`) measured what a host with no cap meets:
- 50 simultaneous connects to `daemon.sock` saw about 30 refused with `ECONNREFUSED`;
- a stand-alone server of the same class refused 19 of 50 at a queue of 5, and 0 of 200 at 128.

This machine's maximum is 128 (`socket.SOMAXCONN`, `sysctl kern.ipc.somaxconn`). The fix is at the source: both listeners set `request_queue_size = socket.SOMAXCONN`. The window host neither paces nor retries connects. Pacing would be a limit, and retry would hide a refusal behind a delay. A refused connect after the fix is a fault the host reports as a typed error.

**Ports.** Main creates a `MessageChannelMain` for each pane–window-host link and each window–service-host link. It posts one end to the host and one to the window with `webContents.postMessage`, only to windows it created. The preload receives the port and exposes a narrow surface to the page. Main relays no traffic.

**The renderer.** Its CSP sets `connect-src 'none'`, so a request from the page cannot start. `SessionController` keeps its role as the Presentation Model of a pane. It reads state that the window host derived, instead of deriving it from envelopes itself. `BrowserSubstrateClient` stays for `vm_smoke.ts` and the axis-A harness, which run outside Electron.

## The client seam

Stage 0 (batch M0, `8583435`) made one door: `web/vm/daemon.ts` and `web/vm/client.ts` are the only modules under `web/` that call `fetch` or `EventSource`, and lint enforces it. Each method behind that door moves to the window host's port, one family at a time, under Branch by Abstraction. The lint rule then tightens to forbid them everywhere, and the CSP forbids them at run time.

## Derivation in the window host

Today the pane's controller receives envelopes and builds `transcript`, `rawEnvelopes`, `progressByCallId`, the batch folds and the lens rows (`session_controller.ts`, `web/app/derive/stream.ts`, `web/app/derive/app_inputs.ts`, `web/reveal/activity.ts`). The window host already receives the same envelopes. It runs the same derivation code, which is TypeScript with no DOM dependency where it derives and has its DOM uses isolated where it draws. It sends the pane the derived state and its changes.

The move is Extract Module, then Move Function behind the port. The derived state must be equal before and after, checked against stage 1's characterization of the window trace and the Golden Master. The four daemon re-reads (tasks, runs, children, language) become folds in the same place, each equal to its endpoint's answer.

The language view is part of this. Today it re-profiles the record per request: 128.5 s on a 370 MB record. In the window host it is a fold over the `LanguageProfile` frames the producer already writes. Turns the producer never measured show as unmeasured, exactly as today's lens shows a session with the switch off. Card 663's gate loads it.

## The trace off main

Today main reads `server.jsonl`, receives every window signal, writes the window trace and runs the invariant checker (`:145–171`, `:329–354`). All of that moves to the service host:
- the window posts its signal batches on its service port;
- the service host tails `server.jsonl` with non-blocking reads, writes the window files and runs the checker;
- main keeps the parts that are main's own: `APP_*`, `CHILD_PROCESS_GONE`, quit.

Every signal keeps its tag, payload and emit point. Only the writer moves. Each emitter's `emit_site` that changes is a typed proposal and a version bump.

## Liveness off main

`pollHealth` (`:680–697`) moves to the service host. The host reports to main by IPC. The daemon gains a health route before the page moves (round 2 "The page"), and the service host asks that route.

## Tests that prove the rule

A design claim counts only when a gate shows it under the load real use makes:

| Claim | Gate | Must pass at |
|---|---|---|
| No request from any window waits on another's connection | card 657, many sessions and two editors; card 664, four windows each with panes and an editor | milestone 1 |
| The page cannot open a connection | `csp_holds` with `connect-src 'none'` | milestone 1 |
| The language view never stalls a window | card 663, a record large enough that today's view takes at least 10 s, switch on and off | milestone 2 |
| Main stays free | a gate that floods signals and grows `server.jsonl` while measuring main's input latency and ⌘Q | milestone 3 |
| The drawing thread stays free | a gate that opens a long session (the long-session gate's record) while measuring frame times and input latency in another pane | milestone 3 |
| One window's host failing harms no other window | a gate that kills one window host and checks the others keep streaming | milestone 1 |
| The daemon accepts every connection a host opens at once | card 674: 200 simultaneous connects to each listener, none refused | stage 3 |
| Every connection the window makes is placed and loaded | card 665's inventory: every call site, its trigger, its lifetime, its concurrency, its gate | before stage 3 |

## What changed from round 2

- **Short requests leave the renderer.** Round 2 kept them there, so the six-connection pool stayed in the path.
- **One host became two kinds.** Round 2 planned one record host for every window. Round 3 has one window host per window, for isolation, and one shared service host.
- **Derivation leaves the drawing thread.** Round 2 left `SessionController`'s derivation in the renderer and moved only four folds.
- **The trace and liveness leave main.** Round 2 measured main's load but kept the work there.
- **The precondition fixes that changed behaviour are gone.** Cards 641, 642, 643, 662, 645, 646 and 647 were dropped (`BLACKBOARD.md`, 2026-12-04 and 2026-12-05). Each changed what the window shows or what the record holds. The language view's cost is removed by the fold in the window host instead.

## The standard implementation

```
electron/
  main.ts            windows, menu, deep links, input, ⌘Q, the daemon's spawn; forks the service host at
                     start and one window host per window; a MessageChannelMain per link; loadFile
  preload.ts         today's two values and seven functions, plus: receive ports
  window_host/       one utility process per window
    main.ts          entry; parentPort; one entry per pane
    requests.ts      every request and stream, Node http over daemon.sock; deadlines; cancellation
    derive.ts        the pane's derivation, moved from web/vm and web/app/derive
    folds.ts         tasks, runs, children, language
  service_host/      one utility process for the app
    files.ts         list, read, write, lines, bytes, diff, find, search, replace; fs.watch per workspace
    pty.ts           CLI sign-in
    discovery.ts     Ollama tags and show; CLIs on PATH
    liveness.ts      the daemon's health route
    trace.ts         window traces, server.jsonl tail, the invariant checker
web/vm/
  client.ts          SubstrateClient; BrowserSubstrateClient for the harness and vm_smoke
  electron_client.ts ElectronSubstrateClient over the pane's port
web/reveal.html      CSP connect-src 'none'
server.py            the kernel's daemon
```
