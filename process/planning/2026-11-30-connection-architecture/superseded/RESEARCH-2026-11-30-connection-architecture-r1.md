# RESEARCH — the browser/server connection architecture

*2026-11-30, round 1. The Architect's ask: the substrate-ui editor intermittently fails — the file tree lists a top level and nothing beneath, a document opens as a blank tab — and the failure is to be diagnosed not as a bug patch but as an interrogation of the fundamental design of the browser/server connection: what pattern this is, whether it is best practice, and what the honest alternatives are. Companion finding: `../2026-11-29-record-read-stalls/` names the same failure class one layer down (convoy under the GIL). Repro scripts live beside this document in `repro/`.*

## 1. Summary

The browser talks to the backend over one HTTP origin, `http://127.0.0.1:<port>`. Chromium budgets **six concurrent connections per origin** in HTTP/1.x. Every long-lived Server-Sent Events stream holds one full connection slot for its lifetime. The app holds several at all times — one record stream per attached session pane (by design), and, while an editor is open, **two** workspace watch streams per editor (FileTree and Search each mount their own, whether or not their tab is showing) — so ordinary `fetch`es (folder listings, file reads, diffs, turn POSTs) share whatever is left, which is often one or zero. When they do not fit, the browser queues them — against nothing visible — and the editor reads as broken: the listing never arrives, the tab stays blank.

The backend is not the problem: probed from the terminal against the live installed backend *while the editor was failing on the other side of the glass*, every editor endpoint answered in milliseconds (`files?dir=web` 200 in 2.5 ms; `file?path=…` 200 in 1.3 ms; `diff` 200 in 187 ms). The failing requests never reached the server. Proven by reproducing the exact shape in a standalone Chromium (Playwright 1.61.0, Chromium 1228) against a stdlib server mirroring the app's: **five SSE streams held, three same-origin GETs settle in ~110 ms; six held, the same GETs never settle**; the seventh EventSource sits at `readyState 0` (CONNECTING) until a held one closes, then opens in under a second and a half. The number is exactly six, it is client-side, and the HTTP protocol version of the server is irrelevant (verified against both an HTTP/1.0 and an HTTP/1.1 stdlib server).

Two further defects found alongside, both real, one of them making the editor's live watcher deterministically dead in this repository:

1. **The watch-stream walk is capped at 20,000 files and this repo holds 28,742** under the `.git`-only exclusion; in the walk's sorted order the `web/` tree begins at file 28,276 — so the first 20,000 (what the watcher ever sees) contain **zero `web/` files**. Every watch stream in this workspace burns a re-walk of ~28.7k files every 0.5 s (129 ms warm, 402 ms cold, measured) to watch a view that cannot include the directory the work happens in. The `truncated` flag the server reports is consumed nowhere in `web/`.
2. **A record SSE reattached at or past the record's tail is held open forever** — probed with `curl ...since_seq=999999999`, which sat 25 s to timeout having received only `: ping`, against `since_seq=0` on the same ended record, which closed cleanly at its backlog's final envelope. A caught-up reconnect parks a connection and a server thread indefinitely.

The abstract concepts the failure instantiates are named in §6; the pattern verdict and the industry's answers are in §7; the fix ladder with per-item verdicts is in §8. Two rulings are the Architect's before fix work is planned (§10): whether the per-pane stream model itself survives, and whether the three small defects are patched as a standalone round first.

## 2. The failure, as recorded on this session (the live case)

The session under diagnosis is `s_791bb81b4f234dcbaadd03e5` (glm-5.3-flash:cloud, workspace this repo, created 18:18:44Z). Its editor was opened twice (⌘⇧E, pane 14) and failed both times; the traces record the whole shape. `server.jsonl` and `window-1.jsonl` from the boot `20261129-202240-416866`:

| t (UTC) | event | what it shows |
| --- | --- | --- |
| 18:18:44.962 | `STREAM_ATTACHED` pane 14 | The pane's record stream opens (held thereafter; the record's last envelope is `ProducerStarted`, no trailing `RunFinalised` — a running session's stream is held by design). |
| 18:19:02.373 | `FILES_LISTED` entries=50 | The editor opened (18:19:02.374 `EDITOR_OPENED`); the tree's root listing answered. The top level is all that ever drew. |
| 18:19:02.638 | `DIFF_READ` files=3 | The tree's second initial read; answered. |
| 18:19:03.136 | `FILES_WATCH_OPENED` files=**20000** truncated=**true** | FileTree's watch stream: the cap cut this repo's 28,742 files (§5). One watch open + one close all boot for this session. |
| 18:19–18:20 | (silence) | The user expanded folders and opened a document: **nothing reached the server**. The fetches sat in Chromium's queue behind the held streams. |
| 18:20:56.687 | `EDITOR_CLOSED` (tab_count 0) | The editor unmounts; the watch `EventSource` closes; socket capacity frees. |
| 18:20:56.697–.705 | **six** `FILES_LISTED` in an 8 ms span | The queued folder expansions drain at once when a slot frees — onto a component that no longer exists. Six fetches answered within 8 ms of each other: they were issued minutes apart by six separate clicks and held the whole while. |
| 18:40:18.358 | `EDITOR_OPENED` pane 14 | The second open. The tree's own **initial** reads — `read("")` and `readDiff`, issued at mount — queue this time. |
| 18:40:29.834 | `EDITOR_CLOSED` | Eleven seconds; the user saw nothing and closed it. |
| 18:42:54.167 | `FILES_LISTED` entries=50, then `DIFF_READ` at .367 | The two initial reads of the 18:40 open, answered **two minutes after the editor closed**, when capacity next freed. The blank tab the user reported is exactly this: the file read queued behind the pool and the window was gone by the time it ran. No `FILES_WATCH_OPENED` exists for this open at all: its watch `EventSource` never connected — it sat CONNECTING in the browser's queue the entire time (the §3 queue observation, seen server-side as the absence of the open). |
| 19:01:04 | `FILES_LISTED` entries=8, `FILE_READ` bytes=17229, `DIFF_READ` files=15 | My own probes from the terminal (outside Chromium): `files?dir=web` (8 entries), `file?path=web/app/editor/FileTree.tsx` — 17,229 bytes, exactly the file's size — and the diff. Same server, same minute, millisecond answers. |

Six other panes held attached sessions across the boot (panes 1, 4, 5, 7, 8, 9, 10, 11, 12); at the failing window, panes 4 and 11 held attached sessions whose record streams were live (both sessions running at that hour). The lsof census taken later (19:1x–20:0x) showed four held connections — three running-session record streams plus one watch — and the server's thread census grew 13 → 20 while my probe connections were held. One unrecorded holder at 18:40 is likely the language-view recompute (`refreshLanguage` re-fires after every `Returned`; the turn was generating through this window; on this 14 MB record each compute holds its slot for seconds, chained without in-flight coalescing — the exact behaviour `../2026-11-29-record-read-stalls/` measured as a 176.59 s convoy on the installed 345 MB record): named, correct in kind, not pinned to the second — the traces record no client-side fetch lifetimes (a vocabulary gap noted in §9).

The intermittency is arithmetic, not mystery. While an editor is open on this workspace with three sessions attached and running: 3 record streams + 2 editor watch streams (FileTree *and* Search mount their watch unconditionally, and both stay mounted hidden when the other tab is shown — `EditorView.tsx` keeps files and search mounted so their state survives) = **5 of 6 slots held as a steady state**. One free slot. A single file open issues two fetches in parallel (`Centre.tsx`: `fileRead` and `diffRead` together) — already one over. Add the burst of a folder expansion or a language recompute and the pool is over for seconds to minutes. Low occupancy: everything works. High occupancy: the editor reads as dead. That is the intermittency signature of a queueing system, and it matches every appearance in the wild of this defect.

## 3. The browser's connection budget, proven

`repro/server_pool.py` is a 60-line stdlib server in the app's exact shape: `ThreadingMixIn` HTTP server, `request_queue_size` at the stdlib default, an `/sse` endpoint that holds the response open writing a comment ping every 200 ms, and an `/api` endpoint that answers a small JSON GET in ~30 ms. `repro/repro_budget.cjs` drives Playwright's Chromium against it. Both an HTTP/1.0 and an HTTP/1.1 variant were run (`PV` env); results identical, which is expected — the budget is the client's.

| fixture held | three same-origin GETs | verdict |
| --- | --- | --- |
| 0 SSE | 109 ms | settle |
| 3 SSE | 108 ms | settle |
| 4 SSE | 106 ms | settle |
| 5 SSE | 114 ms | settle |
| **6 SSE** | **never settled (killed at 3–6 s)** | **starved** |

(`repro/repro_boundary_sweep.cjs`; the budget probe `repro_budget.cjs` independently: six SSEs held → GETs unsettled at 6,003 ms; close two → the same three GETs drain in 67–73 ms.) The seventh EventSource while six are held (`repro_budget_queue.cjs`): `readyState` sampled 0, 0, 0 across five seconds — the browser never issues the request — then 1 (OPEN) 1.5 s after one held stream closes. Two load-bearing corollaries:

- A queued EventSource **never reaches the server**: no socket is opened, so no server-side trace of it exists. A reconnect loop (`session_controller.ts` `handleStreamError` rebuilds every 1 s) that reconnects into a full pool connects nothing and its controller shows `RECONNECTING` indefinitely — a hung stream can hold its neighbours' recovery hostage.
- A queued `fetch` **does** eventually run: when any holder closes, the queue drains in milliseconds (67–73 ms for three). Correctness survives; the user experience does not — and if the component unmounted first (the editor closed), the answers land into a void.

The limit is documented browser behaviour, not an Electron quirk. MDN's SSE guide (Using server-sent events, Warning box): *"When not used over HTTP/2, SSE suffers from a limitation to the maximum number of open connections… the limit is per browser and is set to a very low number (6)."* MDN's Connection management in HTTP/1.x: browsers open several connections per host (six being the widely-enforced figure; Chrome's limit is 6 per origin — scheme + host + port — shared by every tab and every fetch against it). Electron 44 is Chromium; the budget binds the window exactly as it binds a browser tab. The origin here is `127.0.0.1:63120`; dev (a different port) is a separate origin with its own six, which is why dev often looks healthy while the installed app — one origin carrying many live sessions — fails.

## 4. The census: what holds a slot, and for how long

| long-lived consumer | count at steady state | lifetime | notes |
| --- | --- | --- | --- |
| Record stream per attached session (`client.ts` `streamRecord` → `/events`) | one per pane with a session; 5–10 across a working day | **indefinite by design** for a running (or parked-but-resumable) session: the stream closes only on a `RunFinalised` past the client's cursor, a graceful close, or an error | The live feed is the product's spine; each one is a full socket. On this boot: at the failing hour, three running sessions attached (panes 4, 11, 14). |
| Workspace watch per FileTree (`/files/watch`) | one while any editor is open, **regardless of which left tab is shown** | editor's open window | 0.5 s re-walk server-side per stream (§5). |
| Workspace watch per Search (`/files/watch`, second stream) | one while any editor is open, regardless of the search tab | editor's open window | Same endpoint, second connection, second walk. FileTree and Search are both mounted and merely hidden (`display:none`) when inactive — the streams run either way. |
| Language view fetch (`/language`) | one in flight after each attach and each `Returned` | seconds to minutes on the bigger records, chained (no server-side in-flight coalescing) | The client-side half of the convoy `../2026-11-29-record-read-stalls/` measured server-side. |
| Auth pty stream (`AuthPromptCard.tsx`) | during CLI sign-in | sign-in window | |
| Delegate child record stream (`streamRecordByPath`) | while a delegate's record is inspected | inspection window | |
| Turn POST, rosters, tree listings, file reads, diffs | bursts of 1–3 parallel | milliseconds each | The victims: everything that must share the residual budget. |

Steady state while an editor is open with three sessions attached: **five of six slots held before anything user-initiated runs**. The design intent of the transport — one SSE per concern, opened by whichever component needs it — is why the count walks up a slot at a time with every feature added since (the original two panes of sprints 214–349 fit the budget; the editor's watchers and the delegate streams and the multi-pane day push past it).

## 5. The watch walk: bounded, ordered, and starved by its own ordering

`server.py` `_workspace_snapshot` (line 3452) walks the workspace with `os.walk`, sorted, excluding only `.git` and the write-temp prefix, stopping at `WATCH_MAX_FILES = 20_000`, polled every `WATCH_POLL_S = 0.5` by every open watch stream. This repo's numbers:

- Total files under the walk's rules: **28,742** (`.git` excluded). The cap cuts 8,742.
- Composition of the first 20,000 in the walk's order: `node_modules` 12,833, `captures` 2,372, `dist-electron` 1,487, `dist-electron-next` 1,487, `build` 1,099, `harness` 372, `_deprecated` 211, caches, and the repo-root files. First `web/` file: index **28,276**. `web/` files inside the cap: **zero** (466 exist).
- The live trace confirms it landed just so: `FILES_WATCH_OPENED {"files": 20000, "truncated": true}` for this session.
- Walk cost: 402 ms cold, 129 ms warm, **per snapshot, per stream, every 0.5 s** — a standing ~25% of a core with two streams, contending with the same process's request threads under the GIL. With the build directories excluded the walk is 5,449 files in **11 ms**.

So in the repo the team works in, the editor's live watcher is not slow — it is **dead for the tree that matters**: a change under `web/` raises nothing. The tree's freshness in practice rides only its initial reads and the user's own re-clicks. The `truncated` flag is reported and consumed nowhere in `web/` (grepped): the starvation is silent.

The concept is accidental priority inversion: a bounded resource (20,000 entries) allocated in an order chosen for nothing (sorted directory enumeration) hands the budget to whatever sorts first — generated bulk — and starves the working set. The fix direction is exclusion of generated directories (VS Code's watcher ships exactly such a default exclusion list; the server already does this for `.git`, and `_workspace_snapshot`'s comment cites VS Code's `**/.git/objects/**`), with the cap as backstop.

## 6. The beyond-tail hold: a termination rule with a hole

`_session_events` (server.py 5959) closes its stream when the record's last forwarded frame is a `RunFinalised` **past the client's cursor**. A cursor at or past the tail therefore satisfies no exit condition and the stream holds — pinging, holding a socket and a server thread — until the client hangs up. Probed on this boot's ended record `s_5c3366c20c…` (535 MB, seq ends 12302):

- `since_seq=0`: backlog streams, `event: end` at 12302, clean close (curl exits 0).
- `since_seq=999999999`: held 25 s to my timeout, 8 bytes written (`: ping` only), thread retained.

A controller reconnecting with `lastSeq` already at the tail (the normal post-drain state of a reattaching session whose record then ends) parks a connection indefinitely on a record that will never grow. The fix is small and unambiguous: on a record whose last frame is a `RunFinalised` at or before `since_seq`, answer `event: end` immediately — the by-path route (`_record_events_by_path`, line 5847) has the same shape to check.

## 7. What pattern this is

- **Head-of-line blocking through a shared, bounded, scarce resource.** The six-socket pool is the resource; long-lived SSE streams are the occupants; short read requests are the victims. This is the same shape the record-read-stalls research measured one layer down — Python threads parked in SSE handlers while heavy computes convoy the GIL — here transposed to the client: Chromium's pool, occupied by streams, starving fetches. The substrate stack currently convoys twice: on the daemon's interpreter and on the window's socket budget.
- **The HTTP/1.x streaming-vs-pooling mismatch.** HTTP/1.x concurrency is per-origin connections; a push channel (SSE, or a long poll, or an open WebSocket) consumes a whole connection for its life. "Streams + request/response over one origin" is a competition by design of the protocol. This is the known cost the industry answers with HTTP/2 multiplexing (streams become frames on one connection — a stream no longer costs a socket), which this stack cannot adopt as-is: the backend is stdlib `http.server` (plain HTTP/1.1, no TLS), and Chromium speaks h2 only over TLS (and Electron's `net` stack can be coaxed with flags — not a road taken here).
- **Control-plane and data-plane conflation on one channel.** Live record feeds (the data plane: bytes flowing for the transcript's life) and control/read requests (the control plane: file reads, turn posts, rosters) share one six-slot budget with no reservation, priority, or admission control. The failure is not that six is few — it is that nothing distinguishes what must hold from what must be quick.
- **Leak-by-indefinite-hold.** Two shapes: the by-past-tail SSE (a termination rule whose predicate can never fire), and the always-on watchers (a cost paid whether or not the watched state can occur — the walk that watches a view that excludes the working tree).
- **Occupancy-dependent intermittency.** Nothing is wrong until the pool is full; the same click works and fails depending on the count of live streams at click time. This is why the bug reads as flaky and why every single-click reproduction attempt from a cold state will pass.

## 8. Is the pattern best practice?

SSE itself is sound and standard (WHATWG; MDN carries first-class guides; the server's shape — `text/event-stream`, `id:` stamps, keep-alive comments, `Last-Event-ID` resume, sprint 533's dual-cursor resume — is textbook). Three aspects of *this instantiation* are against established practice:

1. **Per-component EventSources, several per view, sharing an origin's budget with request/response traffic on HTTP/1.x.** MDN's own warning names the consequence. Standard mitigations, in ascending invasiveness: open streams only while their consumer is visible; consolidate to one stream that multiplexes channels at the application layer; move to HTTP/2; move long-lived connections out of the renderer. VS Code's comparable architecture funnels its voluminous LSP and extension-host traffic through single connections rather than per-view channels for precisely this reason.
2. **A watcher whose snapshot is capped below the workspace's content, in a fixed naive order.** Generated directories excluded from watch scope is not an optimization nicety — without it the watcher is dead in this repo; VS Code ships such defaults from experience.
3. **A streaming endpoint whose termination predicate cannot fire** for a reachable cursor position (§6). Every real SSE server (per the WHATWG resume contract and common practice in e.g. the event-stream libraries' `stop` semantics) terminates on catch-up-past-end as well as on end-past-cursor.

## 9. Vocabulary gap (observation, Rubber-Duck sense)

The window vocabulary has no tag for an HTTP fetch's start, finish, status or duration. The queue is invisible on our own record: `window-1.jsonl` shows the editor open, the watch stream's server-side absence, and nothing between — the diagnosis was made from socket censuses and a reproced Chromium, not from the app's own signals. A pair (`FETCH_ISSUED`/`FETCH_SETTLED` with `area`, `ms`, `status`) or a batched variant on the sprint-532 model would have made the queue self-evident (`issued` without `settled` for seconds = the pool, immediately). Proposed at vocabulary level for the fix round, not blocking this document.

## 10. Fix directions with verdicts

Ordered small-first. F1–F3 are independent, small, and each defensible on its own; F4–F6 are the structural answers of which **one** is the road (that is the Architect's ruling, §11).

- **F1 — Lazy, visible-only watch streams.** Open FileTree's watch only while the files tab is the shown left tab (and the column unfolded), close on tab switch/unmount; open Search's only while the search tab shows (its current code already re-opens it per `run` identity — note `run` is stable per mount, so it is opened once per mount today); delegate the hidden tabs' freshness to their initial reads. Two held slots → at most one, only while it is useful. Files: `web/app/editor/FileTree.tsx`, `web/app/editor/Search.tsx`. Small, immediate, no server change.
- **F2 — Close a caught-up-past-end record stream immediately** (§6). One predicate per route, server-only (`server.py` `_session_events`, `_record_events_by_path`), plus the test.
- **F3 — Exclude generated directories from the watch walk** (`node_modules`, `build`, `dist-electron*`, `web/dist`, `captures`, `runs`, the tool caches the repo root already carries), keeping the 20,000 cap as backstop and reporting `truncated` to the client (F1's components can badge it). On this workspace the walk drops 28,742 → 5,449 files and 129 → 11 ms, and the watcher begins to see `web/`. Files: `server.py` (+ test).
- **F4 — One multiplexed control stream (application-level fan-in).** A single SSE per *window* (not per pane), frames carrying `{pane|channel, envelope}`, the `BrowserSubstrateClient`'s `streamRecord` re-pointed at subscriptions on the shared stream; watch changes ride the same frame. Keeps stdlib-only, keeps the server's per-record SSE for outside consumers, dissolves the per-pane socket cost entirely (one frame's overhead replaces N sockets). This is the standard "single EventSource, many channels" mitigation and the honest browser-native answer. Touches `server.py` (one wrapper endpoint), `web/vm/client.ts` + `session_controller.ts` (subscription fan-in). A design change; needs its own plan round and the per-pane-stream ruling.
- **F5 — Move the streams to the Electron main process (IPC fan-out).** Node's HTTP client in main carries no six-per-origin budget (the cap is Chromium's); main already reads the server for traces and holds the UDS path the daemon advertises (`daemon.sock`). Main holds every long stream (record feeds, watches), fans envelopes to renderers over the existing `native` IPC bridge (`preload.ts` pattern, sprint 532's batch channel), and the renderer's `client.ts` gains an Electron adapter (`client.ts`'s own header names this seam: *"A different shell — Electron in-process… plugs in its own adapter without touching the controller"*). The browser's budget then serves only short request/response, for which six is ample. No server change at all. The structural fix with the smallest blast radius per unit of benefit; consistent with the app's existing process split.
- **F6 — HTTP/2, or WebSocket.** Rejected for now: h2 needs TLS and a cert story for 127.0.0.1 the app does not have; a WebSocket server is a new dependency or a hand-rolled protocol for a benefit F4/F5 already deliver inside the current stack. Named for completeness.

**Verdicts:** F1+F2+F3 as a small standalone round now (each a defect fix in its own right: an always-on watcher twice over, a thread/socket leak, a dead watcher in the working repo); F5 as the structural round (F4 its fallback if the Architect prefers no main-process transport), which then also dissolves the intermittency class rather than pushing its threshold out. The two user rulings first (§11); the kit's working agreement wants this ask in the roadmap and OPEN-ITEMS (done alongside this document; OPEN-ITEMS item 39) before fix sprints.

## 11. Open questions

- **The per-pane stream model.** The per-pane controller each opening its own stream is the current shape and the one the window was built on. F4/F5 (either) supersede it with fan-in/fan-out; per-pane subscriptions remain, the transport changes. User-only: it is the app's transport architecture, a design commitment, not a bug.
- **Sequencing.** Patch F1–F3 as their own small round immediately, or fold everything into the structural round once the ruling lands. Recommendation on record: patch first; the structural round has its own schedule and the three defects bite daily.
- **The missing-holder census gap.** The exact six socket occupants at 18:40 are not fully reconstructable from today's traces (no client-side fetch-lifetime signal, §9); the language-view recompute is the named candidate. Fixable by the same vocabulary pair, not blocking.

## 12. Sources

- MDN, *Using server-sent events* (the six-connection warning; per browser + domain).
- MDN, *Connection management in HTTP/1.x* (browsers open several connections per host; HTTP/2 dissolves the limit).
- WHATWG HTML, server-sent events (the `id:`/`Last-Event-ID` resume contract; SSE comment framing — the shapes `server.py` and `client.ts` already implement).
- Measured this session: the trace tables of §2; the socket and thread censuses of §2/§4; the walk composition and cost of §5; the beyond-tail probes of §6; and the repro in `repro/` (`server_pool.py` + three `.cjs`, run from the repo root so Playwright resolves; Chromium 1228 from the Playwright cache, the same Chromium generation as Electron 44's renderer).
