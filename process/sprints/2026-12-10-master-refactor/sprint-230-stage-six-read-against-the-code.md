---
id: 230
card: test harness 1 T27.5, its planning half
status: pending
phase: 5
pass_kind: docs
---

# Sprint 230 — stage 6 is read against the code

## scope

Then the plan's stage 6 is read against the code. Rows that landed early are struck (DM9.1, DM9.2, DM9.3, DM9.6, DM9.7, DM12, the `score` half of B17, and what sprints 220 and 222 took of DM10, DM11 and DM17). DM21 comes before O-16, which needs it. O-16 becomes three cards: the tests by folder, the daemon and the scripts, the delete. Each open `?` of stage 6 is settled, and the breakdown is built again. A row is struck only when the code shows each field and function it names in its new home.

`load_daemon_config` (`daemon/sessions/lifecycle.py`) has a row in the daemon plan's mapping and no card: it gets one. A second card is written to run before DM9: `daemon/app_state.py` wires orchestration's owners together with late lambdas and a `cast`, so it is a second composition root beside `orchestration/sessions.py`, and `install_registry` is still there. The card builds those owners inside orchestration, writes `SessionOwners` once where `opening/from_manifest.py` and `stopping.py` each declare it, lets `SessionOpening` take the context cache from the responders that own it, and lets `OneShotRuns` read a record's tail itself now that the function is orchestration's.

`coverage/inventory.txt`, which the breakdown's builder checks paths against, dates from 2026-12-10: write it again from `git ls-files`, here and at the start of each later stage, and correct each card it then refuses. Three cards are known: hosts and workspace H-9 (`daemon/workspace/target.py`, `harness/daemon_fetch_parity.ts`), controller 15 (`harness/shakeout/stream_resume.ts`, now two files) and test harness 2b H2b-12 (`harness/shakeout/lib/client.ts`).

Substrate tests 2-R2 is closed on evidence: on 2026-12-13 a search found no test in either repository that reads a record through `BUNDLED`, `bundled.record_path` or a private factory.

## prerequisites

- Sprint 222, landed. The rows that sprints 227 and 229 touch are read again when those land.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` ("Documents", "Working with the Architect", and the registry rows of the modules named)
- `process/planning/2026-12-10-master-refactor/PLAN-2026-12-10-master-refactor.md`, `BREAKDOWN-2026-12-10-master-refactor.md`, `breakdown/` (`build_breakdown.py`, the four card lists, their `CHANGES` files, `GAPS`)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md`, `-orchestration.md`, `-building-blocks.md` (B17), and the test harness parts 2a, 2b and 2f for the cards O-16 waits on
- the code each stage 6 card names, and the closes of sprints 197 to 229

## signal contract

### Emits

None: no code changes.

### Consumes

The files under `context_files`.

### Invariants

- No product code, test or script changes but what rebuilds the breakdown.
- A row is struck only when the code shows each field and function it names in its new home; the evidence, a path or a commit, stands beside the strike.

## artifact contract

### Content assertions

- The builder runs with stage 6 as the active stage, and `GAPS` holds no `?` of stage 6 or before.
- Each stage 6 card is struck with its evidence, kept, or changed, and a table in the close says which.

### Command exit codes

- `python3 process/planning/2026-12-10-master-refactor/breakdown/build_breakdown.py` and `python3 process/planning/2026-12-10-master-refactor/coverage/check_coverage.py`: 0.

## observation contract

Not applicable: no behaviour changes.

## done criteria

A builder can take any stage 6 card and find the code it describes.

## notes

The plan says what to build and in what order. It repeats no rule the working agreement states.

## self-review checklist

- [x] Scope names one concept.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every assertion is a command, a count or a comparison.
- [x] No observation contract: documents only.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-stage-six-read-against-the-code -b card/stage-six-read-against-the-code modular-refactor`. Push the branch after each commit; merge nothing. A commit message says what changed and carries no attribution of any kind.
