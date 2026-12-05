# Prototype 2a results (card 661 r2)

Measured 2026-12-05 on branch `connection-refactor`, Electron 44.9.1 (Node 24.22.0, Chromium 152.0.7977.167), the dev daemon from `server.py` over `daemon.sock`, 651's three committed records. The numbers below come from the last full run, `results.json` in this folder (per-request times included); each section says which run a figure came from where it is not that one. Stage 3's cards cite this file.

## What ran

`run.mjs` installs 651's committed records into a fresh state root in the scratchpad, starts the daemon from `server.py` on it (`SUBSTRATE_HOME` set; nothing read from `~/.substrate*`), and starts `main.cjs` under Electron. Main forks the service host (`service_host.cjs`) at start and one window host (`window_host.cjs`) per window, opens two windows with this app's `webPreferences` (`electron/main.ts` `createWindow`: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`; unfocusable and shown inactive, as the gates' windows are), and for each link creates a `MessageChannelMain`, posts one end to the host and one to the window with `webContents.postMessage`. Per window there is one pane link to its window host and one link to the service host. The preload (`preload.cjs`, requires only `electron`) hands each port to the page with `window.postMessage`. The page opens no connection: its CSP is `connect-src 'none'`, and a `fetch` from it was refused in both windows. Each window host reaches the daemon with Node `http` over the Unix socket, parses the SSE frames, and sends the page `open`, `envelope`, `close` and `error` events in the shapes 651 records.

Throwaway files (outside `electron/`, nothing in the app changed): `main.cjs`, `window_host.cjs`, `service_host.cjs`, `preload.cjs`, `page.html`, `page.js`, `run.mjs`, `compare.mjs`, `backlog_probe.mjs`. Output: `results.json`, `captures/w1` and `captures/w2` (each window's streams in 651's capture format, with the committed records beside them), `runs/` (the first run's raw-mode data, and the backlog probe's output).

Rerun: `node run.mjs <work-dir>` then `node compare.mjs`, from this folder; `<work-dir>` must give a socket path under 100 bytes.

Eight full runs were made (work directories `w` to `w8`). Runs 2 and 3 stalled in the kill step with no log of where; runs 4 and 5 stalled there at a ping the driver sent to the host it had just killed (found by logging each phase); run 7's second kill scenario was contaminated by the page's live-stream state from the first. All were faults of the prototype's driver. The figures below are from run 8, except where a section names another run; run 1's raw-mode record is kept in `runs/run1-raw-results.partial.json`.

## 1. Envelope differences per window

Both windows opened all six streams (each record's session stream and by-path stream, `since_seq=-1`) at once, at the same time.

| Window | Record | Stream | Events | Differing from 651's capture | Ends |
|---|---|---|---|---|---|
| w1 and w2, each | scripted-session | session | 166 | 0 | close |
| w1 and w2, each | scripted-session | by_path | 166 | 0 | error |
| w1 and w2, each | shape-new | session | 18 | 0 | close |
| w1 and w2, each | shape-new | by_path | 18 | 0 | error |
| w1 and w2, each | shape-old | session | 18 | 0 | close |
| w1 and w2, each | shape-old | by_path | 18 | 0 | error |

The by-path stream ends in `error` in 651's capture because the route sends no `end` event; the host reproduces that by posting `error` when the socket ends without one.

Checks run on the captures (`captures/w1`, `captures/w2`):
- `node compare.mjs`: 0 differing events in 12 stream comparisons (3 records, 2 streams, 2 windows; 404 events per window), and each of the six capture files is byte-identical to the committed file in `harness/fixtures/golden_master/`. Exit 0.
- `npx tsx harness/golden_master.ts --compare --dir <prototype>/captures/w1`: "ok — 3 records, every stream identical to its capture", exit 0. The same command on `captures/w2`: exit 0.
- Planted alteration: one envelope's `seq` changed from 7 to 77 in a copy of w1's `shape-new.json`; the same command exits 1 and names "record shape-new, session stream, event #8, seq 77 kind ToolResult: the seq differs".

The zero holds only with the pacing and retry of sections 2 and 4. With the host as first written (every request and stream attempts one connect, no retry, no pacing), 2 or 3 of the 12 stream opens were refused with `ECONNREFUSED` in each of the four runs read (runs 1, 2, 6 and 8): in run 8, w1's `shape-old` by-path stream and w2's `shape-old` session and by-path streams ended with one `failed` event, 17 events short each. The envelopes that did arrive were identical.

Port round trip, page to host and back (200 pings per link per window, `performance.now()` in the page, which has 0.1 ms resolution): median below the timer's 0.1 ms resolution, maximum 0.4 ms (host) and 0.2 ms (service host). The service host's liveness probe (`GET /` on the socket) answered 200 in 4.0 ms.

## 2. The burst: 50 requests per window, six streams open in each window

Each window holds six session streams open (`since_seq` at each record's last seq, so the daemon keeps them open with its 15 s keep-alive; two per record), then sends 50 `GET`s at once, round-robin over `/api/bundles`, `/api/workspaces`, `/api/records` and `/api/session/<id>`. Both windows burst at the same time. Times are the page's round trip from posting the request to receiving the reply.

Run with the host as first written (no retry, no pacing):

| Window | 200 | `ECONNREFUSED` | Streams opened of 6 | Round trip, median / p95 / max (ms) | Whole burst (ms) |
|---|---|---|---|---|---|
| w1 | 4 | 46 | 3 | 2.1 / 31.7 / 82.2 | 82 |
| w2 | 2 | 48 | 3 | 2.3 / 2.5 / 35.4 | 35 |

All 100 requests settled, and 94 of them settled as a refusal. Three of each window's six streams were refused at open; the three that opened stayed open through the burst.

Run with each connect paced 2 ms apart in a host and a refused connect retried after a 10 to 100 ms backoff inside the request's deadline (the configuration the envelope captures in section 1 used; in this table `ECONNREFUSED` attempts are counted per attempt):

| Window | 200 | `ECONNREFUSED` attempts retried | Most attempts for one request | Streams opened of 6, still open after | Round trip, median / p95 / max (ms) | Whole burst (ms) |
|---|---|---|---|---|---|---|
| w1 | 50 | 0 | 1 | 6, 6 | 96.1 / 171.5 / 171.9 | 172 |
| w2 | 50 | 2 | 2 | 6, 6 | 97.0 / 188.8 / 191.6 | 192 |

All 100 requests answered 200. Each request's time in ms, in send order (`!` marks a failed one):

Host as first written, w1: `43 32 82 28 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2!`
Host as first written, w2: `35 25 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2! 2!`
Paced and retried, w1: `35 11 138 8 61 22 146 16 73 34 154 22 97 41 160 32 96 49 166 41 98 59 168 48 125 71 170 57 134 76 170 65 137 90 171 71 147 95 172 80 147 110 172 90 148 117 172 95 148 118`
Paced and retried, w2: `46 25 129 18 55 29 143 101 163 27 151 22 65 33 162 30 82 48 176 38 97 53 173 46 122 63 181 57 130 76 185 64 135 88 186 72 145 94 189 79 143 106 191 87 158 115 192 94 152 122`

Every mode, both windows at once, then one window alone with its six streams, then one window with no streams (`results.json`, `steps.burst`):

| Mode | w1 and w2 at once: 200 / refused | Whole burst (ms) | w1 alone: 200 / refused | Whole burst (ms) | No streams: 200 / refused | Whole burst (ms) |
|---|---|---|---|---|---|---|
| none (first written) | 4/46 and 2/48 | 82, 35 | 5/45 | 31 | 20/30 | 52 |
| retry only (backoff 10 to 100 ms) | 50/0 and 50/0 | 363, 263 | 50/0 | 268 | 50/0 | 269 |
| pace 2 ms only | 45/5 and 45/5 | 184, 184 | 50/0 | 99 | 50/0 | 99 |
| pace 2 ms and retry | 50/0 and 50/0 | 172, 192 | 50/0 | 101 | 50/0 | 100 |

Retry alone made 145 and 122 refused attempts in the two windows (up to 7 attempts for one request); pacing alone left 5 refusals in each window because two hosts pace independently.

With the host's agent open: 6 sockets for the six streams (`new http.Agent({ keepAlive: true })`, `maxSockets` left at its default, which is `Infinity`; it prints as `null` in the JSON). No cap came from the host.

## 3. Killing one window host

`kill` ran twice, each on a fresh live session (the deterministic driver; a bash call that writes 80 lines at 100 ms). Both windows streamed it with `since_seq=-1`. When window 1 had 31 envelopes (seq 0 to 30; window 2 also 31) the driver killed window 1's host: first `utilityProcess.kill()` (SIGTERM), then in the second run `process.kill(pid, 'SIGKILL')`.

What each saw:

| | Window 2 (its host not killed) | Window 1 (its host killed) |
|---|---|---|
| Streaming | Kept receiving: 12 envelopes in the next 1.5 s after the SIGTERM kill, 13 after the SIGKILL kill. Largest gap between consecutive envelopes within 300 ms before to 1,500 ms after the kill: 212 ms (SIGTERM run), 211 ms (SIGKILL run), the same 0 or 202 to 212 ms cadence as before the kill. | The last envelope arrived 10 to 11 ms before the kill; none after, until the host was restarted. No `error` or `close` event on the stream. |
| The port | Unaffected. | A `close` event fired on the page's pane `MessagePort` within 1 ms of the kill (`closeEvents` 0 ms after SIGTERM, 1 ms after SIGKILL). The page's 50 ms heartbeat logged no pong after the kill (its last was 33 to 36 ms before it). |
| The other link | | The link to the service host answered 3 pings at 0.1 to 0.3 ms and a liveness probe (200) right after each kill. |
| End | 133 envelopes, seq 0 to 132, ended on `close`. | After the restart below: 133 envelopes, seq 0 to 132, no gap, no duplicate, and the 133 envelopes equal window 2's one for one (JSON-identical), in both runs. |

What main saw: the `UtilityProcess` `exit` event fired with code 0, 9 ms after the SIGTERM kill, and code 9, 7 ms after the SIGKILL kill. The app's `child-process-gone` event fired for the SIGKILL kill only (`type: 'Utility'`, `reason: 'killed'`, `exitCode: 9`, `name: 'proto-window-host-w1b'`, the `serviceName` passed to `fork`; its own `serviceName` field read `node.mojom.NodeService`), and not for the SIGTERM exit. No `error` event fired in either run.

Restart: main forked a new window host for window 1 only, posted a new pane port, and the page resumed with `since_seq` = its last seq (30). The new host was ready 47 to 49 ms after the fork call; the stream was open 53 to 55 ms after it. The first resumed envelope arrived about 1.64 s after the kill, because the driver sampled for 1.5 s before it began the restart; the restart itself is the 55 ms. The daemon answered 200 afterwards in both runs.

The port's `close` event was the only signal the window had that its host was gone. A window that drew `STREAM_RECONNECTING` on a dead host must key it to that event (or to a heartbeat), not to a stream error.

## 4. A finding the card did not ask for: the daemon's listen queue refuses a burst

Over the Unix socket, simultaneous connects beyond the daemon's listen queue fail at once with `ECONNREFUSED` (connect(2) on a full Unix-socket queue). Raw, one window host, N requests at the same time, no retry (`results.json`, `steps.burst.connectScan`):

| N at once | 5 | 10 | 20 | 30 | 40 | 50 | 100 |
|---|---|---|---|---|---|---|---|
| answered 200 | 5 | 7 | 10 | 12 | 15 | 18 | 31 |
| refused | 0 | 3 | 10 | 18 | 25 | 32 | 69 |

Cause, from the code and a stand-alone check: `server.py`'s `_UnixHTTPServer` is a `socketserver.ThreadingUnixStreamServer` and sets no `request_queue_size`, so it keeps `socketserver`'s default of 5 (`grep -n request_queue_size server.py`: no match). `backlog_probe.mjs` runs two stand-alone servers of that class shape and opens N connections at once from Node (`runs/backlog_probe.txt`):

| `request_queue_size` | N=10 | N=20 | N=50 | N=100 | N=200 |
|---|---|---|---|---|---|
| 5 | 10 ok | 14 ok, 6 refused | 31 ok, 19 refused | 49 ok, 51 refused | 96 ok, 104 refused |
| 128 | 10 ok | 20 ok | 50 ok | 100 ok | 200 ok |

Chromium's six-connection pool kept bursts from reaching this queue; a host with no per-origin cap does reach it. A held-open stream or a slow request uses no queue slot once the daemon has accepted it, so a limiter that holds a slot until the response head would stall on a slow route; the measured options above (retry, pacing) hold no slot. A fix at the daemon (a larger `request_queue_size`) is not part of this prototype and was not tried against the real daemon.

## 5. The typed timeout

A request with a 100 ms deadline to a route held 1,500 ms by a relay in front of the daemon's socket (`/api/bundles`, which answers in about 5 ms unrelayed; the relay holds each connection 1,500 ms before forwarding it; no real daemon route could be made slow without editing `server.py`). The host runs the request with an `AbortController` aborted from a 100 ms timer with a `DeadlineExceeded` reason.

Five requests, page round trip: 102.6, 102.7, 101.7, 103.1 and 102.0 ms (host side 101.4 to 102.7 ms). Each came back as one typed message: `{ ev: 'timeout', deadlineMs: 100, errName: 'AbortError', errCode: 'ABORT_ERR', causeName: 'DeadlineExceeded' }`. The control on the same route with a 10 s deadline answered 200 at 1,507 ms. A cancel posted 50 ms after the request came back as `{ ev: 'cancelled', why: 'pane closed', causeName: 'Cancelled' }` at 52.1 ms. The same route unrelayed, with a 100 ms deadline, answered 200 in 4.8 ms.

## 6. Bridge items card 660 marked unverified

- **`path` with `socketPath`: works.** `http.request({ socketPath, path: '/api/bundles?probe=1' })` reached the route: `req.path` was `/api/bundles?probe=1`, status 200, `application/json`, 1,149 bytes. No `host` or `port` is set; the request's `Host` header was `localhost`. The daemon accepts it (`_host_ok` returns true for the Unix socket). `agent.getName({ socketPath, path })` returned `localhost:::<socketPath>`, and `agent.sockets` keyed the open sockets `localhost:80::<socketPath>`; a TCP request's name is `127.0.0.1:1234:`. Two socket paths do not share sockets.
- **`AbortSignal.timeout(100)` as `signal`: works.** The request was destroyed at 102.3 ms (`req.destroyed` true); its `error` event had `name: 'AbortError'`, `code: 'ABORT_ERR'`, `message: 'The operation was aborted'`, and `cause` a `DOMException` with `name: 'TimeoutError'`, `code: 23`, `message: 'The operation was aborted due to timeout'`. With an `AbortController` aborted with a custom reason, `error.cause` is that reason (section 5), so `error.cause` tells a deadline from a cancel in both forms.
- **The `timeout` option is not a deadline, as the docs say.** With `timeout: 100` the `timeout` event fired at 101.4 ms, the request was not destroyed, and the response completed 200 at 1,509 ms.
- **The preload handing a port to a sandboxed, context-isolated page with `window.postMessage`: works.** With `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, a preload that requires only `electron`, and `ipcRenderer.on('host-port', (event, meta) => window.postMessage({ hostPort: meta }, '*', event.ports))`, the page received for each link `ev.ports.length === 1` with `ports[0] instanceof MessagePort` true, `ev.source === window`, and `ev.origin` `'null'` for a `file://` page and `'http://127.0.0.1:<port>'` for a page served over http (as the app's page is today); messages went both ways. `MessagePort` supports the `close` event in this Chromium, and it fired when the host died (section 3). The page's CSP `connect-src 'none'` did not affect port traffic and did refuse a `fetch` (`TypeError: Failed to fetch`). The page had no `window.native` and no `process`.

## Not covered

- The records are small (at most 166 envelopes, 424 KB). No large record, no throughput, no memory.
- The page was loaded with `loadFile` in both measured windows, and over http in one extra window that only checked the port handoff, one request and the CSP; stage 8's `loadFile` move and today's http-served page both hand the port over, but the per-window numbers were taken on the `file://` page.
- The slow route is a relay in front of the real socket, not a slow daemon route.
- One machine, one run of each scenario; the burst's refusal counts vary run to run (for the unpaced host: 44 to 50 of 50 requests refused at once, across the runs read), and the times above are those of the last run.
- `relay.json` is the relay's connection log; the relay pauses each client socket, so it cannot see a client close until it resumes it, and it is not evidence of when the host closed a socket.
