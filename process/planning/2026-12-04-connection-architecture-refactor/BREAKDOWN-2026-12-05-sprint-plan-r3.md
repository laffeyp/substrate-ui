# Connection-architecture refactor: sprint plan (round 3)

2026-12-05, round 3. Round 2 is in `superseded/`. Change from round 2: card 665's inventory (`INVENTORY-2026-12-05-window-connections.md`) added cards 669 to 673 and new rounds of 657, 663 and 664; 652, 659 r2, 660 r2, 664 and 665 are built. Round 2 followed round 1, which is also in `superseded/`. Built from:
- `SEQUENCE-2026-12-05-connection-architecture-refactor-r6.md`;
- `RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r5.md`;
- `RESEARCH-2026-12-05-refactor-breakdown-workflow-r3.md`.

Code on branch `connection-refactor`.

Changes from round 1:
- Stage P closed with seven cards dropped.
- Stage 0 and cards 651 and 657 built.
- Cards 663 to 668 added.
- 659 to 661 rewritten for two kinds of host.

## The rule this plan applies

Only logic work gets a sprint card: a change to what the code computes, decides or proves. That covers a fix, a fold, a new process, a test that pins behaviour, and a measurement.

Moving, renaming and splitting files, and deleting routes whose replacements have passed their gates, are mechanical batches, done in bulk (the Architect, 2026-12-04):
- one commit per batch;
- the batch's checks recorded in a `built` entry;
- each batch logged in `WORKING_AGREEMENT.md`'s hand-author log.

Builders run only their own card's tests. The Supervisor runs the full checks once per stage, never two at once (the Architect, 2026-12-05).

## Stage P. Preconditions — closed

| Card | State | Where |
|---|---|---|
| 644 | built | kernel `8bb9c4c9`: the turn-index scan reads the record raw |
| 648 | built | `aeedfb8`: `/language` single-flight |
| 649 | built | `0e7361b`: record projections that read no payload read raw |
| batch MP | built | `b73c5cb` |
| 641, 642, 643, 662 | dropped | each changed what the window relies on (`BLACKBOARD.md` 2026-12-04, 2026-12-05) |
| 645, 646, 647 | dropped, 645 and 646 reverted | they changed what the record holds and what the lens draws; the language view's cost is removed in stage 7 instead |
| 650 | dropped before writing | outside the refactor |

## Stage 0 — closed

Batch M0, `8583435`: `web/vm/daemon.ts` and `web/vm/client.ts` are the only modules under `web/` that call `fetch` or `EventSource`; lint enforces it.

## Stage 1. Safety net and load tests

| Card | State | Concept | Points |
|---|---|---|---|
| 651 | built, `96cf4dc` | Golden Master of the envelopes each pane receives; `npm run golden-master` | 5 |
| 657 | built, `d620870` | many sessions and two editors; fails today with 24 requests pending behind six streams; `npm run gate:budget` | 5 |
| 652 | being built | characterization of the file routes and the watch | 3 |
| 653 | being built | characterization of the pty routes | 3 |
| 654 | being built | characterization of the four re-read endpoints | 3 |
| 655 | pending | characterization of the health probe, the navigation filter and the CSP | 3 |
| 656 | pending | the window trace of a scripted session | 3 |
| 658 | pending | baselines: ⌘Q (four windows quit in 1.3–2.2 s, card 664), W1 open, main's own load | 3 |
| 663 | pending | the language view under real load, switch on and off | 5 |
| 663 r2 | pending | the language triggers the inventory found (lens open, `/language open`) and the missing in-flight guard | 3 |
| 664 | built, `4e3f2eb` | four windows each with three panes and an editor; fails today: 6 streams across all windows, 45 requests pending up to 77 s; `npm run gate:windows` | 5 |
| 664 r2 | pending | window open and reload under other windows' streams; turns sent from the window | 3 |
| 657 r2 | being built | turns sent from the window (each running turn holds a connection until it parks); page assets and editor grammar chunks tracked | 3 |
| 665 | built, `4e3f2eb` | the inventory: 58 call sites, each with trigger, lifetime, concurrency, owner and gate | 3 |
| 666 | pending | main stays free under a signal flood and a growing `server.jsonl` | 3 |
| 667 | pending | the drawing thread stays free while a long session opens in another pane | 5 |
| 669 | pending | the editor's re-reads follow the session's write rate | 3 |
| 670 | pending | the tasks, runs and children polls, delegate and run panes, by-path streams under load | 3 |
| 671 | pending | the sign-in card under load | 3 |
| 672 | pending | controls and catalogs under load | 3 |
| 673 | pending | no request has a deadline or cancel today; a pane or window close cancels its requests | 3 |

The stopped builds of 664 and 665 (2026-12-05) are kept, unreviewed, in the session scratchpad. Their cards are rebuilt from the card, not resumed from those files.

**Done when** (sequence r4):
- 651 reports one altered envelope.
- 652 to 656 pass today.
- 657, 663, 664, 666, 667 and 669 to 673 fail today for their stated reasons, or the card states plainly that one passes today and at what load it first fails.
- 665 has no row without a gate or a card.

## Stage 2. Vocabulary and documents

| Card | State | Concept | `pass_kind` | Points |
|---|---|---|---|---|
| 659 r2 | built, `b105589` | the hosts' tags and the moved `emit_site`s; version bump from 0.76 | docs | 2 |
| 660 r2 | built, `4e3f2eb` | bridge mappings for `utilityProcess`, `MessageChannelMain`, `MessagePortMain`, `webContents.postMessage`, Node `http.Agent` over a Unix socket; canonical-home rows for both hosts | bridge | 2 |

Round 1's 659 and 660 named one record host; their r2 files replace them.

## Stage 2a. The prototype

| Card | State | Concept | Points |
|---|---|---|---|
| 661 r2 | pending | two windows, a window host each and the service host; a stream and 50 requests per window over the port; kill one window host; a request past its deadline | 5 |

## Stages 3 to 9, at epic level

Detailed when each starts.

| Stage | Logic cards | Mechanical batches |
|---|---|---|
| 3. The hosts and their ports | the window host per window; the service host; the per-link `MessageChannelMain` and the preload's port receipt; the walking skeleton (one pane's `streamRecord`); restart rules; 668, one window host's crash harms no other window; integration card | none |
| 4. Every request and stream over the port | each method family behind the door, one card each: record streams, `fetchJson`, `daemonFetch`, `daemonEvents`; deadlines and cancellation; the lint rule tightened; CSP `connect-src 'none'`; integration card. Milestone 1 | none |
| 5. Files and the watch to the service host | one card per route group: the shared watch; read, lines, bytes; list, find; diff; search, replace; write | none until stage 9 |
| 6. CLI sign-in to the service host | the pty dependency and its bridge mapping; the pty over the port | none |
| 7. Derivation into the window host | extracting the derivation free of the DOM; moving it to the window host; one fold each for tasks, runs, children, language; the controller reading host state. Milestone 2 | moving the extracted modules' files, once extracted |
| 8. Main keeps only windows and input | the trace to the service host; liveness and the daemon's health route; discovery; the navigation filter; `loadFile`. Milestone 3 | none |
| 9. Removal | one card per stated behaviour change: `/api/agent` with `demo_topologies.py`; the `/language off|on` display flag; the `interrupted` status | the route and cache deletions in Mikado order, one batch per route family |

## Order and branches

Stage 1's pending cards and stage 2 run in parallel when they do not both run Electron: one Electron builder at a time. 661 r2 needs 651 and stage 2. Everything runs on branch `connection-refactor` in `worktrees/connection-refactor/`.
