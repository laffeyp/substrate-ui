# Connection-architecture refactor: sprint plan (round 4)

2026-12-06, round 4. Round 3 is in `superseded/`. Built from `SEQUENCE-2026-12-06-connection-architecture-refactor-r10.md` and `RESEARCH-2026-12-06-connection-architecture-design-and-boundary-r8.md`. The rule round 3 applied stands: only logic work gets a card; moves, renames, splits and deletions of what a passed gate replaced are mechanical batches. Each stage's moves are tested against the goal first: a move that removes no measured stall is dropped or deferred, with the measurement on the BLACKBOARD (Architect, 2026-12-05).

## Closed

| Stage | Cards | Where |
|---|---|---|
| P, 0, 1, 2, 2a, 3 | 641–686 (dropped: 641–643, 645–647, 650, 662) | BLACKBOARD; `STAGE3-2026-12-05-integration.md` |
| 4 (milestone 1) | 687–710, 675 | `MILESTONE1-2026-12-05.md` |
| 5 | 711–719 | BLACKBOARD 2026-12-05 |
| 6 | 720, 721 dropped | BLACKBOARD 2026-12-05: the pty stays in the daemon |
| 7 (milestone 2) | 722, 723, 676, 724 | `MILESTONE2-2026-12-06.md` |

## Stage 8. Main keeps only windows and input

Each move is measured before its card is written (sequence r10 stage 8): the trace and the invariant checker off main; liveness to the service host; model discovery to the service host; the navigation filter keyed to `file://`; `win.loadFile`. A move whose measurement shows no stall is recorded and dropped, as stage 6 was. Milestone 3: 666 joins `gates:electron`; packaged commands 8–16 and 17a.

## Stage 9. Removal

Mechanical batches in Mikado order, each after its gate moved: the daemon's file routes and watch (stage 5's routes; the refusals the hosts still hand to the daemon must first have a home in the hosts), the static route (after stage 8's `loadFile`), the by-path stream folded into the session stream route, and the caches the moved jobs filled. One card per stated behaviour change: `/api/agent` with `demo_topologies.py`; the `/language off|on` display flag; the `interrupted` status. The pty routes stay (stage 6 dropped).

## Held for after the merge

- A saved file ends at mode 0600 (the daemon's `mkstemp` and rename; card 717 kept it).
- `_cli_pty_start` leaks two descriptors on a refused start.
- The language producer measures interrupted turns against the wrong text (kernel).
