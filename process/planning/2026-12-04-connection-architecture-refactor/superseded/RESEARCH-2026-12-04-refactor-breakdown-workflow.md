# Breaking the connection-architecture refactor into epics, waves and sprint cards

2026-12-04. `SEQUENCE-2026-12-04-connection-architecture-refactor.md` orders the refactor in eleven stages, from the daemon's defect fixes to the removal of the moved routes. This document sets out the planning levels between that sequence and a sprint card, the steps each level goes through, and the research each epic needs before its cards are written. The method is the one `../../../../substrate/process/planning/substrate-boundary-and-runbook-2026-11-09/RESEARCH-2026-11-09-refactor-breakdown-workflow.md` set for the kernel refactor, applied to an Electron and Python app in one repository.

## Sources

| Source | Kind | What it supplies |
|---|---|---|
| The kernel refactor's breakdown workflow, sequence and paper (2026-11-09, paper r4 2026-11-28) | Project documents | The levels, the per-epic research list, the conventions, the sizing rules |
| The kernel refactor's review of stages 0–5 (2026-11-26) | Project document | What its method caught and missed: an acceptance criterion with no consuming test (the parked-session fixture), a comparator that masked a change |
| `RUNBOOK-2026-12-04-project-r11.md` | Project document | The check commands, the milestone commands, the baseline rule, the Electron checklist trigger, the two installs |
| `../2026-11-30-connection-architecture/` (four documents, 2026-12-02) | Project documents | The measurements, the target shape and the five-stage path this refactor implements part of |
| `sdd-kit-3` | The method in use | Two files and one concept per card; chains; Wave 0 carry; integration sprints; `pass_kind`; the eight proposal kinds; bridge mapping before a bridge sprint |
| Electron documentation: Process Model, utilityProcess, MessagePorts, net | Vendor documentation | The target's mechanics |

## The levels of planning

| Level | In this refactor | Where it is written |
|---|---|---|
| Goal | The standard implementation that `RESEARCH-2026-12-04-connection-architecture-design-and-boundary.md` ends with | The paper |
| Sequence | Stage P and stages 0 to 9 | The sequence |
| Milestone | A state at which the packaged app's commands 8 to 16 and 17a run | The sequence, and the BLACKBOARD when reached |
| Epic | One stage, run as one project with its own planning folder | `process/planning/<date>-connection-refactor-<stage>/` |
| Wave | Cards inside an epic that open on a shared contract and close on an integration card | The epic's breakdown |
| Chain | Three to five cards for one change across five or more files | The epic's breakdown |
| Sprint card | At most two files and one concept, with signal, artifact and observation contracts | `process/sprints/` |

### Milestones

| Milestone | Reached at the end of | What is true |
|---|---|---|
| The renderer holds no long-lived socket | Stage 6 | No `EventSource` in the Electron shell; the budget gate passes; packaged gates pass |
| The renderer polls nothing | Stage 7 | Four folds equal their endpoints; no poll timer in the controller |
| One job per process | Stage 9 | `server.py` serves four route families; Substrate Next rolled to the build |

### The stages as epics

| Stage | Waves | Repositories | `pass_kind` of its cards |
|---|---|---|---|
| P. Daemon defects | Two: the daemon's read path; the language projection | substrate-ui `server.py`; substrate for the language producer and view | functional |
| 0. The one door | One chain, one card per bypassing component, lint rule last | substrate-ui | architecture |
| 1. Safety net | One | substrate-ui | observation |
| 2. Vocabulary and documents | One | substrate-ui | docs, bridge |
| 3. Record host and relay | One, a Wave 0 carry | substrate-ui | architecture, bridge |
| 4. Record streams | One | substrate-ui | functional |
| 5. Watch and file service | One per route group: watch; read, lines, bytes; list, find; diff; search, replace; write | substrate-ui | functional |
| 6. CLI sign-in | One | substrate-ui | bridge, functional |
| 7. Folds | One per projection: tasks, runs, children, language | substrate-ui | functional |
| 8. Discovery and the page | Two | substrate-ui | functional |
| 9. Removal | One per route family, in Mikado order, plus one card per stated change | substrate-ui | functional |

## The planning steps for one epic

substrate-ui's feature breakdown sets four documents in order, each in the epic's folder: a roadmap (why, what it delivers, what lies outside it, preconditions, technical decisions, order, risks); requirements, numbered, each traced to its source and to what the code does today; a breakdown of work items, each naming its files, requirements and dependencies, estimated at 1, 2, 3, 5 or 8 points, anything above 5 split or justified; and sprint cards, one per item, each written before its sprint runs. The board is the cards read by their frontmatter status.

Four conventions from the kernel's roadmaps carry over:

- **A vocabulary card first** whenever the epic moves an emitter or adds a tag. Moving an emitter changes `emit_site`, which is a vocabulary change with a proposal and a version bump.
- **Readers before writers.** The host learns to accept a message shape before any pane sends it, and the client module accepts a host answer before the daemon route that produced the old answer goes.
- **A document card** when the epic changes something a design document or the runbook describes, written as a new round with the prior round left as it is. The runbook's inventory and its chapter 8A gain the host's paths.
- **A real check last.** An integration card runs the epic's observation contract against the Electron shell and, at a milestone, against the packaged app. The code-editor roadmap closed 14 sprints on green structural gates while ⌘⇧E did nothing in the installed app; a stub path does not count.

## Rolling-wave detail

Only the next epic goes through roadmap, requirements, breakdown and cards. Every later epic stays at the level the sequence and the paper give it. Stage P and stage 0 depend on nothing and are the first to plan in detail; stage 1 follows them.

## The research each epic needs before its cards

For a refactor, the requirements step is research done from the code at the time the epic starts.

1. **Inventory.** Every file, call site, route, emitter and test the epic changes, counted from the code. The counts in the paper date from 2026-12-02 and are re-taken: the 29 `fetch` and 5 `EventSource` sites, the 37 editor signals and which 12 move, the route line numbers in `server.py`.
2. **Technique phases.** The paper names one technique per part. Branch by Abstraction has the abstraction, the new supplier, and the switch. Strangler Fig has one route at a time. Parallel Change has expand, migrate, contract. Mikado has the leaves of its graph. Each phase becomes a wave or a chain.
3. **Vocabulary delta.** Every tag added and every `emit_site` moved, with its proposal kind and version bump.
4. **Observation contract.** What proves behaviour unchanged: the Golden Master envelope sequences, the route characterization tests, the window trace, the budget gate, `gates:electron` with `csp_holds` and `electron_security`, and at a milestone the packaged commands and the W1 gate. Every acceptance criterion names the test that consumes it; the kernel review found one (the parked-session resume) that no test read.
5. **The daemon side.** For each job that leaves `server.py`, its routes, handler functions, refusal area (`API_REFUSED` areas FILES, CLI, MODELS, TASKS, RUNS, CHILDREN, LANGUAGE), tests in `tests/`, and harness gates that call the route directly. Each daemon card that removes a route has a prior card that moved its gate.
6. **Canonical homes.** Every registry row the epic adds, moves or retires.
7. **Consumers.** The host's first job lands with its first consumer, a pane, in the same card. A fold lands with the controller reading it.
8. **Bridge mappings.** Every Electron or Node API the epic uses for the first time (`utilityProcess.fork`, `MessageChannelMain`, `webContents.postMessage`, `fs.watch` on macOS, the pty module), read from the installed typings or official documentation and written into `WORKING_AGREEMENT.md` before the card that imports it.
9. **Security posture.** For an epic that changes `main.ts` or `preload.ts`: the checklist items it touches, and the review round it writes.
10. **Baselines.** Every baseline entry that names a moved file, carried in the same card.

## Sizing cards for a refactor

A refactor card changes no behaviour a user sees, so its value is a checked step: behaviour shown unchanged, the code one step nearer the paper's target. Two bounds hold: two files and one concept, and no estimate above 5 points. Moves split by the technique's phases, not by user-story patterns.

The walking skeleton here is one pane carried end to end through the host before any other job moves: stage 3's first card forks the host, relays one port, and streams one session's record to one pane, with the Golden Master comparison as its contract.

Stage 0 is the hard case for the file bound. Each bypassing component is one card that moves its calls into the client module, which touches the component and the client module: two files. The lint rule is its own card, last.

## Waves and their integration cards

Every wave opens and closes the same way. Its opening card adds any shared contract with its first consumer; in stage 3 the whole epic is that card's kind, the Wave 0 carry for every later stage. Its closing card runs the epic's observation contract in full: commands 1 to 7, `gates:electron`, the Golden Master comparison and the characterization tests the wave reaches, and at a milestone the packaged commands 8 to 16 and 17a and the W1 gate. Card numbers follow the last card on `BLACKBOARD.md` when the epic starts.
