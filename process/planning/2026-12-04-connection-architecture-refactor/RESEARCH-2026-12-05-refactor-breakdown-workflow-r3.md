# Breaking the connection-architecture refactor into epics, waves and sprint cards (round 3)

2026-12-05, round 3. Round 2 is in `superseded/`. Changes:
- The stage list follows `SEQUENCE-2026-12-05-connection-architecture-refactor-r6.md`.
- The research list gains three items: the behaviour bar, the load test behind each claim, and the inventory.
- Mechanical work goes in batches, not cards.
- Builders run only their own card's tests.

The method is otherwise the one `../../../../substrate/process/planning/substrate-boundary-and-runbook-2026-11-09/RESEARCH-2026-11-09-refactor-breakdown-workflow.md` set for the kernel refactor.

## Sources

| Source | Kind | What it supplies |
|---|---|---|
| The kernel refactor's breakdown workflow, sequence, paper (r4) and review of stages 0–5 | Project documents | Levels, per-epic research, conventions, sizing; the review's lesson that every acceptance criterion needs a consuming test |
| The kernel refactor's `evidence-topology-value/` | Project prototype, 2026-11-09 | The target proven on one real case, in a throwaway copy, before planning |
| `RUNBOOK-2026-12-04-project-r11.md` | Project document | Check commands, milestone commands, baselines, the checklist trigger, the two installs |
| `RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r5.md` | This folder | The rule (the window draws and speaks only through ports), the two kinds of host, the tests that prove the rule; round 2's re-read counts and line numbers |
| `sdd-kit-3` | The method in use | Two files and one concept per card; chains; Wave 0 carry; integration sprints; `pass_kind`; proposal kinds; bridge mapping before a bridge sprint |

## The levels of planning

| Level | In this refactor | Where it is written |
|---|---|---|
| Goal | The standard implementation the paper ends with | The paper |
| Sequence | Stages P, 0, 1, 2, 2a, 3 to 9 | The sequence |
| Milestone | A state at which packaged commands 8 to 16 (and 17a) run | The sequence; the BLACKBOARD when reached |
| Epic | One stage, with its own planning folder | `process/planning/<date>-connection-refactor-<stage>/` |
| Wave | Cards that open on a shared contract and close on an integration card | The epic's breakdown |
| Chain | Three to five cards for one change across five or more files | The epic's breakdown |
| Sprint card | At most two files and one concept, with signal, artifact and observation contracts | `process/sprints/` |

### The stages as epics

| Stage | Waves | Repositories | `pass_kind` |
|---|---|---|---|
| P. Preconditions | Closed 2026-12-05 | substrate-ui; substrate | functional |
| 0. The one door | Closed 2026-12-05, one mechanical batch | substrate-ui | — |
| 1. Safety net and load tests | One for characterization; one for the load gates; the inventory | substrate-ui | observation, docs |
| 2. Vocabulary and documents | One | substrate-ui | docs, bridge |
| 2a. Prototype | One card, throwaway, outside `electron/` | substrate-ui | observation |
| 3. The hosts and their ports | One, the Wave 0 carry, for both kinds of host | substrate-ui | architecture, bridge |
| 4. Every request and stream over the port | One chain, one card per method family behind the door | substrate-ui | functional |
| 5. Files and the watch to the service host | One per route group | substrate-ui | functional |
| 6. CLI sign-in to the service host | One | substrate-ui | bridge, functional |
| 7. Derivation into the window host | Two: extraction free of the DOM; the move and the four folds | substrate-ui | architecture, functional |
| 8. Main keeps only windows and input | Two: the trace and liveness; discovery, navigation filter and the page | substrate-ui | functional |
| 9. Removal | Mechanical batches per route family in Mikado order; one card per stated behaviour change | substrate-ui | functional |

## The planning steps for one epic

Roadmap, requirements, breakdown with points (1, 2, 3, 5, 8; above 5 split or justified), then cards one at a time, as substrate-ui's feature breakdown sets them. The board is the cards' frontmatter. Moving, renaming and splitting files, and deleting what a passed gate replaced, are mechanical batches, not cards (the Architect, 2026-12-04). The kernel roadmaps' four conventions apply: a vocabulary card first when an emitter moves or a tag is added; readers before writers (the host accepts a message shape before a pane sends it; the client module accepts the host's answer before the daemon route goes); a document card for each design document or runbook chapter the epic changes, as a new round; a real check last, in the Electron shell and at a milestone in the packaged app.

## Rolling-wave detail

Only the next epic is planned in detail. Stage P and stage 0 depend on nothing and come first; stage 1 follows.

## The research each epic needs before its cards

1. **Inventory**, from the code at the epic's start. The paper's figures date from `3e49e4a`: 25 `fetch` sites (24 outside `client.ts`, in nine files), 4 `EventSource` sites, 29 `fetchJson` calls, the handler line numbers in `server.py` at 7,376 lines.
2. **Technique phases**: Branch by Abstraction (abstraction, supplier, switch), Strangler Fig (one route at a time), Parallel Change (expand, migrate, contract), Mikado (leaves first). Each phase becomes a wave or a chain.
3. **Vocabulary delta**: each tag added and each `emit_site` moved, from version 0.76, with its proposal kind.
4. **Observation contract**: the Golden Master sequences, the characterization tests the epic reaches, the window trace, the budget gate, `gates:electron`, and at a milestone the packaged commands and the W1 gate. Each acceptance criterion names the test that reads it.
5. **The daemon side**: for each job that leaves, its routes, handlers, `API_REFUSED` area, tests under `tests/`, and harness gates that call the route directly. A route is removed only after its gate moved.
6. **Canonical homes**: each registry row added, moved or retired.
7. **Consumers**: the host's first job lands with a pane consuming it; a fold lands with the controller reading it.
8. **Bridge mappings from the installed version**: every Electron or Node API used for the first time, read from `node_modules` after `npm ci` (the installed Electron is 44.4.5 while `package.json` asks for `^44.9.1`) or from official documentation for that version.
9. **Prototype before the Wave 0 carry**: stage 3's requirements cite stage 2a's measured results, not the documentation alone.
10. **Security posture**: for an epic that changes `main.ts` or `preload.ts`, the checklist items it touches (port posting only to windows main created; the navigation filter when the page moves) and the review round it writes.
11. **Baselines**: each baseline entry naming a moved file, carried in the same card.
12. **The behaviour bar.** A card that would change what the window shows, what the record holds or what a signal means is not part of this refactor; seven stage-P cards were dropped on it (`BLACKBOARD.md`, 2026-12-04 and 2026-12-05). Before a card is written, list every consumer of what it changes and show each sees the same thing.
13. **The load test behind each claim.** Each milestone's claim is proved by a gate that runs the use the claim is about, under real load: many sessions, several windows, editors, long records, large records. The gate fails today for the stated reason, and the milestone names it. A test of an idle app does not count.
14. **The inventory.** Card 665's table of every connection the window opens is kept current: a stage that adds or moves a call site adds or moves its row, with the gate that loads it.
15. **Who runs which tests.** A builder runs its own card's tests only. The Supervisor runs the full checks once per stage, never two at once (the Architect, 2026-12-05).

## Sizing cards for a refactor

A refactor card's value is a checked step: behaviour shown unchanged, the code one step nearer the target. Two bounds hold: two files and one concept, and no estimate above 5. The walking skeleton is one pane carried end to end through the host before any other job moves; stage 2a proves it in a throwaway copy, and stage 3's first card builds it in the app. Stage 0's cards each touch one component and the client module.

## Waves and their integration cards

A wave's opening card adds any shared contract with its first consumer; stage 3 is the Wave 0 carry for every later stage. Its closing card runs the epic's observation contract in full: commands 1 to 7, `gates:electron`, the Golden Master comparison and the characterization tests the wave reaches, and at a milestone the packaged commands 8 to 16 and 17a and the W1 gate. Card numbers follow the last card on `BLACKBOARD.md` when the epic starts.
