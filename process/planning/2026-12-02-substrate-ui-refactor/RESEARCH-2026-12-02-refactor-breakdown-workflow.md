# Breaking the substrate-ui refactor sequence into epics, waves and sprint cards

2026-12-02. `SEQUENCE-2026-12-02-substrate-ui-refactor.md` orders substrate-ui's refactor in fourteen stages, from the safety net to code style. This document sets out the levels of planning between a stage and a sprint card, the planning steps each stage goes through, and the research each stage needs before its cards can be written. It is the kernel's `../substrate/process/planning/substrate-boundary-and-runbook-2026-11-09/RESEARCH-2026-11-09-refactor-breakdown-workflow.md` adapted to this repository. Where the two differ, the difference comes from a decision on this project's BLACKBOARD, and the entry is cited.

## Sources

| Source | Kind | What it supplies |
|---|---|---|
| `../substrate/process/planning/substrate-boundary-and-runbook-2026-11-09/RESEARCH-2026-11-09-refactor-breakdown-workflow.md` | The kernel's method, written 2026-11-09 | The levels, the four planning documents, rolling-wave detail, the research list, sizing by refactoring technique, paired cards across repositories, integration cards at wave ends |
| `../substrate/process/planning/2026-11-28-refactor-stage7-session/`, `2026-12-02-refactor-stage8-tools/` | The kernel's epics as run | The folder form (`ROADMAP-`, `REQUIREMENTS-`, `BREAKDOWN-`), waves by technique phase (stage 8: wave A per-tool Structs, wave B `ToolContext` expand-migrate-contract, wave C process-wide tables), a contract card closing each wave |
| `process/planning/2026-11-09-feature-breakdown/FEATURE-BREAKDOWN-2026-11-09.md` | This project's planning sequence | Roadmap, requirements, breakdown with estimates, cards; the board is the cards' frontmatter |
| `BLACKBOARD.md`, user entries 2026-11-05, 2026-11-20 and 2026-11-29 | The Architect's rulings | A port changes nothing; every agent reads the whole kit; a worker is a fresh agent, never a copy of the supervisor's session; sprints run at normal size |
| `../sdd-kit-3/AGENTS.md`, `TECHNIQUES.md`, `templates/SPRINT_CARD.md`, `grammar/PRINCIPLES.md`, `ADDENDUMS.md` | The method in use | The dual and observation contracts, resolve-and-record, the Rubber Duck Pass, the eight vocabulary proposal kinds, Addendum A's three lenses |
| Schwaber and Sutherland, *The Scrum Guide*, 2020; Wake, "INVEST in Good Stories", 2003; Patton, "The New User Story Backlog is a Map", 2008; *PMBOK Guide* 5th ed. § 6.2.2.2 through Wikipedia's "Rolling-wave planning" | Standards and practitioner articles, as the kernel's method reads them | Product Goal and Definition of Done; INVEST; the walking skeleton; rolling-wave planning |

The external sources are the kernel's, read as the kernel's method reports them; this document adds none.

## The levels of planning

| Level | In this refactor | Where it is written |
|---|---|---|
| Goal | The standard implementation that `RESEARCH-2026-12-02-substrate-ui-design-review.md` ends with | The review |
| Sequence | The fourteen stages, their order, their effect on substrate and on the gates | `SEQUENCE-2026-12-02-substrate-ui-refactor.md` |
| Milestone | A state at which both repositories and the packaged app are checked together | The sequence; the BLACKBOARD when reached |
| Epic | One stage of the sequence, run as one project with its own planning folder | `process/planning/<date>-refactor-stage<N>-<slug>/` |
| Wave | A group of cards inside an epic that opens on a shared contract and closes on an integration card | The epic's breakdown |
| Sprint card | One coherent change with its signal, artifact and observation contracts | `process/sprints/` in the repository the card changes |

### Milestones from the sequence

| Milestone | Reached at the end of | What is true |
|---|---|---|
| The server-side convoy gone | Stage 3, the language projection | No request handler reads a whole record; `/language` answers in under a second on the 559 MB record; the packaged checks pass |
| No socket in the renderer | Stage 8, the transport | No `EventSource` under `web/`; every pane's envelopes arrive over a `MessagePort` from the record host; `long_session_open` passes through the host; the packaged checks pass |
| One job per process | Stage 11 | `server.py` serves four route families; the app's services run in the host; the packaged checks pass |

### The stages as epics

| Stage | Waves inside it | Repositories |
|---|---|---|
| 0. Safety net | Two: the runner and the tiers; the budgets, baselines and confirming tests | substrate-ui |
| 1. Test seams | Four: the seam and the private writes; test ids and selectors; palette, oracles and the record reader; Python tests and the kernel's contract tests | Both, paired for the last wave |
| 2. The server's read path | One, with the turn-index read as a paired card | Both, one paired card |
| 3. The language projection | One: vocabulary card, producer, fold | Both, paired |
| 4. The server split | One per extracted module, in Mikado order, the router last | substrate-ui |
| 5. Typed wire | Three: request Structs; response Structs and the generated client types; the file API client and the two batch writes | substrate-ui |
| 6. Generated tables | Two: window-owned sets and the vocabulary restructure; kernel-owned sets | Both, paired for the second |
| 7. Typed facts on the record | One per fact family: tool results, edits, failures, attachments, adapter normalisation; each readers first | Both, paired |
| 8. The transport | Three: the host and the session stream; the watch and terminal channels; the handshake, the checker move and the process gates | substrate-ui |
| 9. Window state ownership | Four: services and focus; App's views; the editor model; the controller split | substrate-ui |
| 10. The live path | One | substrate-ui; paired if the thinking read streams |
| 11. One job per process | Five, the design's order: file service, pollers, sign-in and discovery, static page, deletions | substrate-ui |
| 12. Presentation and long lists | Two: tokens and stylesheets; windowing and per-render costs | substrate-ui |
| 13. Carried bugs, decisions, code style | One card per bug and per answered question, then code style | substrate-ui |

## The planning steps for one epic

The kernel's epics for its stages 7 and 8 keep three documents in the epic's folder, then the cards:

1. **Roadmap.** Why the epic, what it delivers, preconditions, technical decisions, the waves and their order, risks.
2. **Requirements.** Numbered items, each traced to the review or the code, each naming its type and what the code does today. For a refactor this is the research below.
3. **Breakdown.** Work items grouped by wave, each naming its files, the requirements it meets and what it depends on.
4. **Sprint cards.** One per work item, written one at a time, each before its sprint runs.

Four conventions from substrate's roadmaps carry over:

- **A vocabulary card first** whenever the epic changes a tag, a payload field, a record kind or a rule. Stages 3, 6, 7, 8 and 10 have one. A retired name gets a deprecation entry.
- **Readers before writers** for any change to what the record or a wire message holds.
- **A spec card** when the epic changes behaviour a design or product spec describes, written as a new round with the prior round left as it is.
- **A real check last**: the integration card runs the epic's observation contract on the real path, the built window and the gate runner, and at a milestone the packaged app.

## Rolling-wave detail

Only the next epic goes through roadmap, requirements, breakdown and cards. Every later epic stays at the level the sequence and the review give it. An exact plan written early would describe code that earlier epics have since moved.

Stage 0 needs nothing and is the first epic to plan in detail. Stage 1 follows it. Stages 2 and 3 need nothing from stages 0 and 1 in their code, and the convoy they remove is a daily cost, so their epics can be planned and run beside stage 1.

## The research each epic needs before its cards

The requirements step is the research, done from the code at the time the epic starts.

1. **Inventory.** Every file, call site, test and gate the epic changes, counted from the code, each with its target form from the review. The count covers `server.py` and its modules, `electron/`, `web/`, `harness/`, `tests/`, and the kernel files a paired card changes, because tests and gates are both callers and subjects. The review's counts date from 2026-12-02 and are re-taken.
2. **Technique phases.** The named technique split into its phases, each a wave or a chain of cards: Parallel Change's expand, migrate and contract; Branch by Abstraction's abstraction, moves and removal; Strangler Fig's routes one by one; the Mikado graph's leaves.
3. **Vocabulary delta.** Every change to the window vocabulary (`web/vm/signals/versions/current.json`, v0.76 today) and to the kernel's session vocabulary, with its proposal kind, version bump and deprecation entry.
4. **Observation contract.** What proves behaviour unchanged for this epic, on the real path:
   - The per-card commands of the sequence and the gate runner's deterministic tier.
   - The pixel baseline at zero changed pixels for any epic that touches drawing.
   - The three-lens gates for any epic that touches the editor.
   - The Python Characterization tests for any epic that touches the server.
   - `long_session_open` and the stage-0 budgets for any epic that touches the fold, the stream or rendering.
   - At a milestone, the packaged checks.

   The code editor's history is the reason this is explicit: fourteen sprints closed on green structural gates while ⌘⇧E did nothing in the installed app.
5. **Harness side.** Every gate, spec and Python test the epic's moves would break, and the seam or id from stage 1 each one uses instead. An epic that finds a gate still bound to the internal it moves adds the seam first, as its own card.
6. **Substrate side.** For a paired epic, every kernel file and every line of `substrate_boundary.py` that changes, so each kernel card has its substrate-ui card, and the kernel stage in flight that touches the same files.
7. **Canonical homes.** Every row of the canonical home registry in `WORKING_AGREEMENT.md` the epic adds, moves or retires.
8. **Consumers.** For each new module, type, generated table or record field, its production consumer in the same card, or the consumer card filed before the primitive's card closes.
9. **Carried bugs.** Every carried or found bug in the epic's area, from the review's table, with the card that fixes it. A structural card keeps each one; the fix is a separate card that names the spec or gate it changes on purpose (Architect, 2026-11-05).

## Sizing cards for this refactor

The kit's hard rule 6 names two files and one concept as a card's sweet spot, and the kernel's method sizes its cards by it. This project sizes differently: the Architect ruled on 2026-11-29 that sprints run at normal size, not micro-cards, and that the card is the unit of work, not the smallest possible card. A card here is one coherent change that closes clean on its dual contract and its observation contract. The ratio between a card's size and its error rate is still being tuned, so a card that bundles changes names one concept and one technique phase. A card that needs a second concept splits.

Refactoring work splits by the techniques, as the kernel's method says, not by user-story patterns. The test of a split is that each card leaves every gate green and the code one step nearer the review's target. Patton's walking skeleton has its counterpart in the sequence. Stage 8 carries one pane's session stream end to end through the host before the watch and terminal channels move. Stage 11 moves the file service's read route before its writes.

## Cards across the two repositories

Six epics change the kernel: stages 1, 2, 3, 6, 7, and 10 if the thinking read streams. Each kernel card that changes a name or a record field substrate-ui reads has a substrate-ui card. The two are tested together in the worktree pair and merged together, as both sequences set out. A kernel card is filed in `../substrate/process/sprints/` and closed on the kernel's BLACKBOARD; its substrate-ui card is filed here and closed here.

substrate-ui's next card number follows its last, 554a: 555. The kernel's follows its last, 448: 449. The kernel's own refactor is running its stages 9 to 13; a paired card that touches a kernel module a running kernel stage is changing waits for that stage to merge.

## Who builds a card

The Architect's rulings of 2026-11-20 apply to every card of this refactor. The supervisor drafts the card and dispatches it to a fresh agent, never a copy of the supervisor's session. That agent reads the whole of `../sdd-kit-3/` before any work, then the card and its context files, and builds the card to close. The supervisor grades by reading the code against the card's goal, confirming no test was weakened, and running once any gate the worker did not run; a worker's report is not evidence. Research reads for the epic's requirements are done by the supervisor, who reads every file the inventory names in full.

## Waves and their integration cards

Every wave opens and closes the same way.

- **Opening card.** When the wave adds a shared contract (the test seam, a Struct module, the tokens module, the host's port protocol, a generated table), its first card adds that contract with its first consumer.
- **Closing card.** An integration card runs the epic's observation contract in full: the per-card commands, the gate runner's deterministic tier with every outcome reported, the pixel baseline where drawing changed, `long_session_open` and the budgets where the fold or rendering changed, and the kernel's `scripts/ci_local.sh` for a paired wave. At a milestone it runs the packaged checks against a built bundle. Its signal report narrates the trace of a real run in the vocabulary's terms (the Rubber Duck Pass), including the runtime checker's verdict over every launch.
