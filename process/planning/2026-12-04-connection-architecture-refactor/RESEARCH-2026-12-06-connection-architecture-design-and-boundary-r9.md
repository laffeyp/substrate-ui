# substrate-ui process design review: what runs where (round 9)

2026-12-06, round 9. Round 8 is in `superseded/`. Change from round 8: the trace, the invariant checker, liveness and model discovery stay where they are, and the page stays served by the daemon. Measured (2026-12-06, `runs/packaged/milestone-2/cmd-gates-rest.log`, `runs/packaged/stage-8-measure/`): card 666's gate (four windows of three streaming panes, signal flood, `server.jsonl` grown to 65 MB) shows main's input latency p99 1.1 ms, max 5.6 ms (bounds 50, 200) with the trace and checker in main; the packaged app opens its first window 591–607 ms after `APP_BOOTED`, of which the daemon's spawn to the window is about 270 ms, once, at launch; liveness is one `http.get`; model discovery answers within the controls gate's bound at six streaming panes. None of these moves removes a stall, so none is made (BLACKBOARD 2026-12-06). Round 8's header follows. Round 8: Change from round 7: derivation is settled on measurement (`runs/packaged/stage-7-measure/`, card 667's gate at 37,606, 100,106 and 193,605 envelopes). Opening a session puts no long task on the drawing thread at any of the three sizes; keypress p99 grows 10.3, 27.8, 43.7 ms (bound 50) because `SessionController.flushBatch` copies the whole record every frame (`rawEnvelopes.slice()`, `transcript.slice()`, two map spreads) and `envelopeQueue.shift()` moves the whole queue per envelope; the view switch's first mount blocks 462 ms, 2.7 s and 6.6 s. The language view is not a fold over `LanguageProfile` frames: the producer mis-measures turns that a message interrupts (BLACKBOARD 2026-12-05, card 647: turn 12 `length_ratio` 100.4 recorded, 502.0 recomputed), so a fold would show other and wrong numbers; its cost is that it runs in the daemon's interpreter (19 s on card 663's record, other requests slowed: a watch open 800 ms against about 100, a turn 1,124 ms against 305), so it runs in a separate Python process with the same function and the same answers. The four re-read folds and the move of derivation to the window host are not done until a measurement shows a stall the per-frame fix leaves. Round 7's header follows. Round 7: Change from round 6: CLI sign-in ptys stay in the daemon. The sign-in card's stream and stdin go from the page over the window's port to the window host, and from there over the daemon's socket (card 691), so where the pty lives cannot stall a window or hold a pool connection; Node has no pty in its standard library, and moving it would add a native module or a helper process to replace working code for no gain against the rule. The sequence that orders this work is round 9. Round 6's header follows. Round 6: Change from round 5: the daemon speaks HTTP/1.0 and closes every connection after one answer (card 680 measured 0 of 200 requests on a reused connection), so the reuse round 5 relies on needs the daemon on HTTP/1.1; the item "The daemon's protocol" is added to "How a host connects to the daemon". Round 5's header follows. Round 5: Change from round 4: how a host connects to the daemon. Round 4 had each host open a new connection per request and forbade pacing and retry. Card 674 measured that this cannot hold: the kernel caps the listen queue at 128 (`socket.SOMAXCONN`), and against the running daemon a burst of 200 connects lost 1 to 10 in 13 of 30 runs. Round 5 has hosts reuse connections. The section "How a host connects to the daemon" replaces round 4's rule. Round 4 had raised the daemon's listen queue at the source; that stands (card 674). Round 3's text follows with that section added. Round 3 itself replaced round 2: Round 2 stopped the pattern at the record streams. It left short requests in the renderer, trace reading and the daemon's health check in main, and all derivation from envelopes on the drawing thread. Each of those keeps a way for the app to stall. Round 3 applies the pattern to the whole app. Round 2's re-read of the code at `3e49e4a` stands: its counts, line numbers and the table "What the re-read changed" are not repeated here. The sequence that orders this work is `SEQUENCE-2026-12-06-connection-architecture-refactor-r11.md`.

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
| Derivation from envelopes: transcript rows, folds, lanes, the stream lens | renderer's drawing thread, time-sliced | renderer, with a per-frame cost independent of record size (round 8); the window host only if a later measurement shows the thread held |
| The language view's computation | daemon's interpreter, per request | a separate Python process the daemon runs, same function, same answers (round 8) |
| Tasks, runs, children re-reads | daemon memory, read from the window host | unchanged (round 8): cheap reads, already off the page |
| Workspace files, watch, search, diff | Python daemon, 10 routes and one SSE | the shared service host |
| CLI sign-in ptys | Python daemon | Python daemon, unchanged (round 7): its traffic already leaves the page through the window host |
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
- model discovery;
- the daemon's liveness;
- the trace writer and invariant checker.

This mirrors VS Code's shared process for file watching. Main hears from it over IPC only what main must act on: daemon up or down, a fault to report, quit.

**How a host connects to the daemon.** Every host keeps a small set of open connections to the daemon and reuses them. It does not open a connection for each request. The parts:

- **Streams.** Each open record stream has a connection of its own for as long as it is open. A window has as many as it has attached panes.
- **Requests.** Each host sends its short requests through one Node `http.Agent` with `keepAlive: true` and a fixed socket count. A finished request's connection serves the next one, so in steady use a host opens almost no new connections. A request that finds every socket busy waits in the host's queue in arrival order. It still carries its deadline, and its pane's close still cancels it.
- **Isolation.** The queue belongs to one host. Each window has its own window host, so a slow request in one window cannot make another window wait. The service host's file, pty and discovery work has its own agent.
- **Size.** The socket count is set from measurement, not guessed. Card 664's four-window run left 45 requests pending across three windows, about 15 per window; that is a pending count behind a full pool, not a measured in-flight peak. Card 675 measures the peak per window under cards 657, 663, 664 and 669 to 673, and sets the count at twice the measured peak. Every window host plus the service host, at that count, must open fewer connections at once than the daemon's queue of 128. Card 675 checks that sum.
- **Refused connects.** A refused connect can still happen, for example while the daemon restarts. The host retries it with exponential backoff, starting at 10 ms, within the request's deadline. Each retry is counted on the request's trace. A request whose deadline passes returns the typed timeout. This is TCP's own practice for a lost SYN, kept inside the request's deadline, not a delay that hides the cause.
- **The daemon's protocol.** The daemon's `Handler` sets no `protocol_version`, so `BaseHTTPRequestHandler` answers HTTP/1.0 and closes the connection after each answer (Python `http.server` documentation). A keep-alive agent then reuses nothing: card 680 measured 0 of 200 requests on a reused connection. The daemon moves to HTTP/1.1 (card 684). Every non-stream answer carries a `Content-Length`, and a record stream answers with `Connection: close`, so it holds its own connection to its end as it does today. Every answer's bytes are unchanged; cards 652, 653 and 654 and the window trace prove it. The host retries once a request whose reused socket the daemon closed (`ECONNRESET` before any byte of the answer).
- **The daemon's listen queue.** Both listeners queue `socket.SOMAXCONN` (128) connects (card 674). The default of 5 refused 95 of 100 connects released together. Python `socketserver` documentation: `BaseServer.request_queue_size`.

The claim is not that concurrency has no bound. The bound sits where the measured load never reaches it, and one window's load never makes another wait. Cards 657, 663 and 664 must show no request in any window waiting on another window's work, and no request waiting in its own host's queue longer than 50 ms under the real-use load. The gates measure both.

**Ports.** Main creates a `MessageChannelMain` for each pane–window-host link and each window–service-host link. It posts one end to the host and one to the window with `webContents.postMessage`, only to windows it created. The preload receives the port and exposes a narrow surface to the page. Main relays no traffic.

**The renderer.** Its CSP sets `connect-src 'none'`, so a request from the page cannot start. `SessionController` keeps its role as the Presentation Model of a pane. It reads state that the window host derived, instead of deriving it from envelopes itself. `BrowserSubstrateClient` stays for `vm_smoke.ts` and the axis-A harness, which run outside Electron.

## The client seam

Stage 0 (batch M0, `8583435`) made one door: `web/vm/daemon.ts` and `web/vm/client.ts` are the only modules under `web/` that call `fetch` or `EventSource`, and lint enforces it. Each method behind that door moves to the window host's port, one family at a time, under Branch by Abstraction. The lint rule then tightens to forbid them everywhere, and the CSP forbids them at run time.

## Derivation in the window host (round 8: measured, not moved)

Round 8 replaces this section's plan with the measurements in the header: the per-frame cost is fixed where it runs; derivation moves only if a measurement after that fix shows the drawing thread held. The text below is round 7's, kept for the record.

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
| The daemon accepts every connection the hosts open at once | card 674: 100 connects released together on each listener, none refused at a queue of 128 | stage 3 |
| The daemon keeps a connection open for the next request | card 684: HTTP/1.1; a host's second request on one socket reuses it; characterization 652–654 unchanged | stage 4 |
| Hosts reuse connections and the pool is sized from measurement | card 675: peak in-flight requests per window under the load gates; pool at twice that; total under 128; no queue wait over 50 ms | stage 4 |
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
    discovery.ts     Ollama tags and show; CLIs on PATH
    liveness.ts      the daemon's health route
    trace.ts         window traces, server.jsonl tail, the invariant checker
web/vm/
  client.ts          SubstrateClient; BrowserSubstrateClient for the harness and vm_smoke
  electron_client.ts ElectronSubstrateClient over the pane's port
web/reveal.html      CSP connect-src 'none'
server.py            the kernel's daemon
```
