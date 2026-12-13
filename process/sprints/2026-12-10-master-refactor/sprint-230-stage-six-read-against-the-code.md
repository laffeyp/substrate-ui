---
id: 230
card: test harness 1 T27.5, its planning half
status: closed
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

## close

Closed 2026-12-13. Stage 6 is read against the code, and the breakdown is built again: 371 cards, 0 problems, with stage 6 as the active stage and no `?` in stage 6 or before; the 18 `?` left belong to stage 7 and later. `check_coverage.py`: unmapped 0, mapped more than once 0. The supervisor ran both scripts again and checked a sample of the evidence in the code: `App` still holds `assay_cache` and the two pty fields, `RecordCatalog` holds the cache and its lock, 52 test files import the boundary, `sessions is None` stands 23 times, and nothing is tracked under `substrate/src/substrate/session/`.

| Card | Answer | Evidence or change |
|---|---|---|
| DM9.1, DM9.2, DM9.3, DM9.6, DM9.7 | struck | the caches and tables stand in `drivers/responders.py`, `language/views_cache.py`, `records/catalog.py`, `background_work.py`, `applications/catalog.py` and `applications/one_shot_runs.py` |
| DM10, DM11, DM12, DM17 | struck | `stopping.py`; `one_shot_runs.py`; `tests/test_server_topology_run_225a.py:186-190`; `session_ending.py` and `inputs/cancel_wait.py` |
| B17 | changed | `score` has landed; the interpreter's move and the `_common.py` rename remain |
| DM9.4, DM9.5 | changed | both fields are still on `App`; each needs O-36 |
| DM0 | changed | test support goes to `tests/daemon_support/`; 123 test files are still to move |
| DM21, DM22 | changed | from stage 7 to stage 6, before O-16 |
| DM27, O-31, T2A-3, T2A-10, H2b-8, F9, F11, T27.6 | changed | their needs or the paths they name |
| O-16 | changed | three cards: O-16a the tests, O-16b the daemon and the top-level modules, O-16 the delete |
| O-36, O-37 | new | the program's owners built once in orchestration; the turn queue's cap read in orchestration |
| DM5, DM6, DM15, DM16, DM18, DM19, DM26, O-34 | kept | nothing of them is built |
| DM7, DM13, DM14 | kept | read again when sprint 227 has landed |
| DM8 | kept | sprint 227 builds it; struck when that lands |

O-34 and O-36 are read again when sprint 229 has landed, and O-36 when 227 has too.

**Rubber Duck Pass.** No code changed and no signal is declared, so there is no trace to narrate. Observations: the plan named nine cards that the code had already carried out, because stage 5's cards took whole owners with them (`resolved-here`, struck); O-16 waited on a stage 7 card, which could not have run in stage 6 (`resolved-here`, DM21 and DM22 moved); rows that depend on sprints still open carry the words "read again" (`deferred`, until 227 and 229 land; sprint 231 reads them). The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (e02e6cd8) and passed.
