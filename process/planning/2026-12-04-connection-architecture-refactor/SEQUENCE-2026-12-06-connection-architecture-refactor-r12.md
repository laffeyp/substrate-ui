# Connection-architecture refactor: sequence (round 12)

2026-12-06, round 12. Round 11 is in `superseded/`. Change from round 11: stage 9 dropped (no removal removes a stall); the refactor's build work ends, and landing remains. Round 11's header follows. Round 11: Change from round 10: stage 7 closed (milestone 2, `MILESTONE2-2026-12-06.md`); stage 8 dropped on measurement (design paper round 9). Round 10's header follows. Round 10: Change from round 9: stage 7 is rewritten from measurement (design paper round 8): three cards, each removing a measured stall; the derivation move and the four folds wait on a measurement after them. Round 9's header follows. Round 9: Change from round 8: stage 6 is dropped. The CLI sign-in pty stays in the daemon: since card 691 its stream and stdin reach the daemon from the window host over the daemon's socket, not from the page, so the daemon holding the pty can stall no window and holds no pool connection; moving it would add a native dependency or a helper process to replace working code, for no gain against the rule (BLACKBOARD 2026-12-05 decision). Stage 9 no longer removes the pty routes. Stages 4 and 5 are closed. Round 8's header follows. Round 8: Change from round 7: stage 4 gains card 684, before card 675, which moves the daemon to HTTP/1.1 so hosts can reuse connections (design paper round 6, "The daemon's protocol"); cards 677, 678 and 680 are built. Round 7's header follows. Round 7: Change from round 6: stage 7 gains card 676, because card 667 measured that a transcript's first mount draws every row (`Transcript.tsx:250–257`), blocking the drawing thread 474 ms at 37,606 envelopes and 8.4 s at 225,000; milestone 2 judges every long task on the drawing thread at 50 ms, the view switch included. Round 6's header follows. Round 6: Change from round 5: hosts reuse connections through a keep-alive agent per host, sized from measurement by card 675 in stage 4, and retry a refused connect with backoff within the request's deadline (design paper round 5, "How a host connects to the daemon"); card 674 is built. Round 5's header follows. Round 5: Change from round 4: stage 2a's prototype ran (card 661 r2, `prototype/RESULTS.md`), and stage 3 gains card 674, which raises the daemon's listen queue to `socket.SOMAXCONN` on both listeners, because the prototype saw about 30 of 50 simultaneous connects refused at the default of 5. Otherwise round 4's text, which orders the work in `RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md`, which states the rule. The window draws and speaks only through ports. Main manages windows and input. Network, files, child processes and heavy computation run in a window host (one per window) or the shared service host.

Changes from round 3:
- Every request leaves the renderer, not only the streams.
- One record host became a window host per window plus one service host.
- Derivation leaves the drawing thread.
- The trace and the daemon's liveness leave main.
- Stage P ends with its behaviour-changing cards dropped.
- Stage 1 gains the load tests that prove the rule.

The Architect's ruling of 2026-12-05 is the bar: no limit is left.

## Scope

The refactor covers the moves in `../2026-11-30-connection-architecture/TARGET-2026-12-02-connection-architecture-r3.md` stages 3 and 5, carried to the whole app by the design paper's round 3. It preserves behaviour: what the window shows, what the record holds, and what each window signal means. That target's stage 4, the live path, adds behaviour and runs on its own roadmap after milestone 1.

## Running the refactor alongside other work

`main` keeps taking feature work. The refactor runs on branch `connection-refactor` in `worktrees/connection-refactor/`, beside a kernel worktree at the kernel's `main`. It merges `main` into itself before it lands. A milestone rolls into Substrate Next (runbook r11 chapter 5A).

## Ordering constraints

- **The door before the transport.** Stage 0 put every daemon call behind `web/vm/daemon.ts` and `client.ts`.
- **Proof before the hosts.** The prototype shows a window host per window and the service host, ports to each, and requests and streams over Node `http`, delivering what today's path delivers.
- **A host before anything moves into it.** Stage 3 lands both hosts, each with its first consumer.
- **Moves before deletions.** A daemon route goes only after its gate runs against the host.
- **Tests before the claim.** Each milestone names the load gates that must pass there. Each gate is written in stage 1, or in the stage that first makes it possible, and fails today for the stated reason.

## Checks

Builders run only their own card's tests. The full checks run once per stage, by the Supervisor, never two at once:
- runbook r11 chapter 5 commands 1 to 7;
- the pre-commit list;
- `npm run gates:electron`;
- the Electron checklist review when `main.ts` or `preload.ts` changed.

A milestone adds the packaged commands 8 to 16 and 17a, plus the milestone's load gates. Baseline entries follow moved code in the same commit, and no baseline total rises.

## Stages

### P. Preconditions — closed 2026-12-05

Built: 644 (kernel `8bb9c4c9`, turn index read raw), 648 (`/language` single-flight), 649 (record projections read raw where they read no payload), batch MP. Dropped as behaviour changes: 641, 642, 643, 662, 645, 646, 647 (`BLACKBOARD.md`). Check: pytest 500 passed, 5 skipped. Every Electron gate passed except `editor_follow`, which failed on one live-model reply.

### 0. The renderer's one door — closed 2026-12-05

Batch M0 (`8583435`).

### 1. Safety net and load tests

**Work.**
- Built: 651 (Golden Master, `npm run golden-master`), 657 (many sessions and two editors, `npm run gate:budget`; fails today).
- Characterization of what moves: 652 (file routes and watch), 653 (pty routes), 654 (the four re-read endpoints), 655 (health probe, navigation filter, CSP), 656 (the window trace of a scripted session).
- 658: baselines for ⌘Q, W1 open and main's own load.
- The load gates the milestones need, each failing today for its stated reason:
  - 663, the language view under real load;
  - 664, four windows each with panes and an editor;
  - 666, main stays free: flood window signals and grow `server.jsonl` while measuring main's input latency and ⌘Q;
  - 667, the drawing thread stays free: open the long-session gate's record in one pane while measuring frame times and input latency in another.
- 665: the inventory of every connection the window opens, with the gate that loads each. Its gaps become cards here.

**Done when.**
- Altering one envelope makes 651 report it.
- 652 to 656 pass today.
- 657, 663, 664, 666 and 667 fail today for their stated reasons.
- 665 has no row without a gate or a card.

### 2. Vocabulary and documents

**Work.**
- Typed proposals for the hosts' tags: window host started and stopped, service host started and stopped, port opened and closed, request timed out and cancelled.
- Proposals for each `emit_site` that moves: the trace writer, the liveness signals.
- A version bump from 0.76 and the rationale entry.
- Canonical home rows for `electron/window_host/`, `electron/service_host/` and `web/vm/electron_client.ts`.
- Bridge mappings for `utilityProcess`, `MessageChannelMain`, `MessagePortMain`, `webContents.postMessage` and Node `http.Agent` over a Unix socket, read from the installed versions.

**Done when.** The bumped vocabulary passes the parity gate; the rows and the mappings exist.

### 2a. The prototype

**Work.** A throwaway copy outside `electron/`, kept in this folder:
- main forks a service host and two window hosts for two windows;
- each window host serves one pane's record stream and a burst of 50 short requests over its port, by Node `http` on the Unix socket;
- a script compares the envelopes with 651's capture;
- killing one window host leaves the other window streaming;
- a request past its deadline returns a typed timeout.

**Done when.** Zero envelope differences; the 50 requests settle with six streams open in each window; the kill and timeout results are written into stage 3's requirements.

### 3. The hosts and their ports

**Work.**
- 674 first: both daemon listeners set `request_queue_size = socket.SOMAXCONN`; a test opens 200 simultaneous connects to each and none is refused. Card 674 is built. Hosts reuse connections (design paper round 5).
- `electron/window_host/` forked per window and `electron/service_host/` forked at start, both inheriting `STORE_ENV`.
- A `MessageChannelMain` per link, posted only to windows main created.
- The preload receives ports.
- The walking skeleton: one newly attached pane's `streamRecord` through its window host.
- Restart rules: the service host restarts on exit; a window host restarts for its window only.
- The hosts' tags emit.
- 668, written here because it needs the hosts: one window host's crash harms no other window.

**Done when.**
- A pane attached through its window host receives the Golden Master sequence.
- The `STREAM_*` trace matches 656's.
- Killing a window host yields `STREAM_RECONNECTING` and recovery in that window only, and 668 passes.
- ⌘Q stays within 658's baseline; `gates:electron` passes; the checklist review is redone.

### 4. Every request and stream over the port — closed 2026-12-05 (milestone 1, `MILESTONE1-2026-12-05.md`)

**Work.**
- `ElectronSubstrateClient` implements every method behind the door over the pane's port: `streamRecord`, `streamRecordByPath`, `fetchJson`, `daemonFetch`, `daemonEvents`. Moved one family at a time under Branch by Abstraction.
- Every request carries a deadline and is cancelled when its pane or window closes.
- 684 first: the daemon answers HTTP/1.1, a `Content-Length` on every non-stream answer and `Connection: close` on record streams; 652, 653, 654 and the window trace unchanged; the host retries once on `ECONNRESET` before any byte.
- Each host sends requests through one keep-alive `http.Agent` with a fixed socket count; a refused connect retries with backoff within the request's deadline. 675 measures the peak in-flight requests per window under 657, 663, 664 and 669 to 673, sets the count at twice that, and checks the sum across hosts stays under the daemon's queue of 128 and no request waits in its host's queue over 50 ms.
- The lint rule forbids `fetch` and `EventSource` in every module under `web/`.
- The CSP sets `connect-src 'none'`, and `csp_holds` asserts a `fetch` from the window is refused.

**Done when.** No renderer network event occurs in the Electron shell; the Golden Master is clean; the W1 gate passes.

**Milestone 1: the window opens no connection.** 657, 664 and 668 pass and join `gates:electron`. The 665 inventory has no row left in the renderer. Packaged commands 8 to 16 and 17a.

### 5. Files and the watch to the service host — closed 2026-12-05 (cards 712–719)

**Work.** Strangler Fig, route group by route group:
- the watch, as one `fs.watch` per workspace shared by every subscribing window;
- read, lines and bytes;
- list and find;
- diff;
- search and replace;
- write with `base_sha256`.

Each window host forwards the pane's file calls to the service host over its port. Each route's 652 characterization runs against the service host.

**Done when.** Every file characterization passes against the service host; no editor gate issues a daemon file request.

### 6. CLI sign-in to the service host — dropped 2026-12-05

The pty stays in the daemon (round 9's header gives the reason). Card 653's characterization stays as the guard on the daemon's pty routes.

### 7. The drawing thread and the daemon stay free at any record size — closed 2026-12-06 (milestone 2)

**Work.** One card per measured stall (design paper round 8):
- The language view's computation runs in a separate Python process the daemon starts (same `language_lines` function, same single-flight, same answers, card 654's characterization and card 663's gate unchanged); the daemon's interpreter stays free while it runs.
- 676: a transcript's first mount draws only the rows in view (view switch: 462 ms, 2.7 s, 6.6 s today at 37,606, 100,106, 193,605 envelopes).
- The controller's per-frame fold cost stops growing with the record: no whole-record copy per frame, no `shift()` on the envelope queue, and any per-frame whole-record work downstream that a profile shows.
- Then card 667's gate at 193,605 envelopes again. If keypress p99 or any long task still grows with the record, the derivation move to the window host is carded with that measurement; otherwise it is recorded as not needed.

**Done when.**
- Card 667's gate at 37,606, 100,106 and 193,605 envelopes: no long task over 50 ms through open, view switch and typing; keypress p99 within 5 ms across the three sizes.
- Card 663's gate with the switch on: no other request in any window slowed by the language computation beyond its idle time plus 50 ms.
- The window trace (656) and the Golden Master (651) unchanged.

**Milestone 2: the drawing thread only draws what it shows, at any size.** 663 and 667 (at 193,605 envelopes, the view switch judged at 50 ms) pass and join `gates:electron`. Packaged commands 8 to 16.

### 8. Main keeps only windows and input — dropped 2026-12-06

Measured (2026-12-06, `runs/packaged/milestone-2/cmd-gates-rest.log`, `runs/packaged/stage-8-measure/`): card 666's gate (four windows of three streaming panes, signal flood, `server.jsonl` grown to 65 MB) shows main's input latency p99 1.1 ms, max 5.6 ms (bounds 50, 200) with the trace and checker in main; the packaged app opens its first window 591–607 ms after `APP_BOOTED`, of which the daemon's spawn to the window is about 270 ms, once, at launch; liveness is one `http.get`; model discovery answers within the controls gate's bound at six streaming panes. No move in this stage removes a stall. Card 666's gate stays in `gates:electron` as the guard on main.

### 9. Removal — dropped 2026-12-06

No removal in this stage removes a stall. The daemon's file routes still answer every refusal, fault and input the service host hands back (cards 713–717), so they are live code; the roster and static routes keep their users (stage 8 dropped); folding the by-path stream and clearing caches is tidying. The three behaviour changes listed here since design paper round 2 (deleting the `interrupted` status, the `/language off|on` display flag, `/api/agent` with `demo_topologies.py`) change what a reader sees and remove no stall; they are product decisions outside this refactor (BLACKBOARD 2026-12-06).

## The refactor's end

The rule holds at milestones 1 and 2 with every stage that removes a measured stall built. What remains is landing: merge `main` into `connection-refactor`, run the full checks on the merge, land it on `main`, and run runbook commands 17 and 17a (they quit the installed Substrate and Substrate Next).

## Stages that can overlap

- 1's characterization cards, load gates and 665 can run beside 2.
- 2a needs 651 and 2.
- 3 needs 2a.
- 5 ran after 3 (closed).
- 7 needs 4 (closed).
- 9 runs last.
