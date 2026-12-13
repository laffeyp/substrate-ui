---
id: 217
card: O-6, O-8 and daemon DM9.8
status: closed
phase: 5
pass_kind: functional
---

# Sprint 217 — the session registry class ends

## scope

Cards O-6, O-8 and daemon DM9.8 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

`SessionRegistry` (`orchestration/session/registry.py`, 555 lines) forwards most of its 30 methods to owners that sprints 209 and 211 made. What it still holds itself is three things: the edits of a manifest, the append of an external event, and the interrupt. Each gets its own module, and the class goes. This card is O-6 and O-8 together, because the store O-6 empties is a class O-8 deletes, and it takes daemon DM9.8, because the daemon calls the methods that go.

First commit, tests only: every test and harness file that constructs `SessionRegistry` does so through `tests/orchestration/support/registry_build.py`. `harness/shakeout/fixtures/write_session_shapes.py` is a program, not a test, and cannot import a test's helper: it follows in the last commit. The tests pass on the old class before anything moves.

Then, in order:
- `orchestration/registry/manifest_edits.py`: the seven setters, over `SessionCatalog`. Every check and every error text stays.
- `orchestration/inputs/append.py`: `append_event`. An ended session still refuses the event; O-18 changes that in stage 7, not here.
- `orchestration/inputs/interrupt.py`: `interrupt`, `_cancel_step`, `_schedule_cancel`, `PENDING_INTERRUPT`.
- `orchestration/session_removal.py`: the order of `delete`: interrupt, take the turn lock, remove, drop the lock, release it, run the end callbacks.
- `orchestration/sessions.py`: one class, `Sessions`, that builds each owner once and holds them as public fields. It has no method that only calls an owner. The boot scan and its warning at construction stay as they are.

The callers then name the owner they use. `App.registry` becomes `App.sessions`. `delegate` takes the catalog, the dispatcher and the interrupt it uses, and `applications/pair_coding.py` takes the catalog: the layers contract puts both below or beside `sessions.py`, so neither imports it. `list_children` and `descendants` are `runs/parent_links.py` over `catalog.list_all()`.

A test that replaces a method on the registry (`monkeypatch.setattr(app.registry, "interrupt", ...)`) replaces it on the owner the code under test calls. Check that each such test still fails when the thing it guards is broken: a patch on an object nobody calls passes for nothing.

The text a client receives does not change, the 503 "session registry not initialized (boot ordering)" included. The two `RuntimeError` texts that name `SessionRegistry.turn_sync` name `TurnDispatcher.turn_sync`.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 209, 211 and 214 (`delegation/` and `session_runs/`). Does not start before 214 has landed: both change how `delegate` is given the registry.
- Sprint 218, which takes the attachments, the session list and the recent folders out of the session routes and makes `orchestration/inputs/`.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (registry rows for sessions, turns, inputs and the daemon's session routes)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.3, 1.4, 1.8, 3, O-6, O-8), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (DM9.8)
- `orchestration/session/registry.py`, every file of `orchestration/registry/` and `orchestration/turns/`, `orchestration/runs/parent_links.py`
- `orchestration/delegation/`, `orchestration/applications/pair_coding.py`, `orchestration/tools/listings.py`
- `daemon/app_state.py`, every file of `daemon/sessions/`, `daemon/runs/routes_topology.py`, `daemon/workspace/routes_read.py`, `routes_write.py`, `server.py`, `substrate_boundary.py`, `.importlinter`
- every file `git grep -lP '\bSessionRegistry\b|app\.registry\b' -- tests harness` lists

## signal contract

### Emits

None new. The session routes emit the tags they emit today.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- The locks are taken in the same order, and every status change happens under the lock it does today.
- On a delete, the end callbacks run after the turn lock is released.

## artifact contract

### Files created

- `orchestration/registry/manifest_edits.py`, `orchestration/inputs/{__init__,append,interrupt}.py`, `orchestration/session_removal.py`, `orchestration/sessions.py`, `tests/orchestration/support/registry_build.py`.

### Files deleted

- `orchestration/session/registry.py`.

### Files modified

- The callers named under `context_files`, the tests, `.importlinter` (the parentheses round `sessions` and `session_removal` go), the registry rows.

### Content assertions

- `git grep -nP '\bSessionRegistry\b|_SessionManifestStore|orchestration\.session\.registry' -- '*.py' '*.ts' ':(exclude)_deprecated' ':(exclude)process'` prints nothing.
- `git grep -nP '\bapp\.registry\b' -- '*.py' ':(exclude)_deprecated'` prints nothing.
- No method of `Sessions` has a body that is one call to an owner.
- Each module is under 300 lines, and the `registry.py` entries leave the baselines.
- The count of test functions is the same before and after.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.
- After `npm run build`, each alone: `escape_interrupts_queued`, `resume_after_two_ends`, `session_prompt_once_across_restart`, `delegate_pane`, `session_action_signals`: 0.

## observation contract

Through a served daemon with a temporary state folder and the deterministic driver, before and after:
- create, rename, each `PATCH` field once with a good value and once with a refused one, a turn, a soft and a hard interrupt of a running turn, an interrupt that arrives before the turn's loop is up, a save into a resting session, into a running one and into an ended one, a delete at rest and a delete during a turn, a restart and the list after it.
- Compare every status code, every body, each record's kinds in order and the trace's tags in order. They are equal but for ids and times.

Sprint 220 is built beside this one and writes some of the same files (`daemon/app_state.py`, `daemon/sessions/language.py`, `lifecycle.py`, `daemon/runs/routes_topology.py`). The one that lands second merges the first and runs this whole observation again on the merged tree before it closes.

## done criteria

No object stands between a caller and the owner of what it asks for.

## notes

The daemon still checks that its sessions exist before it uses them; that check and its 503 stay until the daemon's own cards.

## self-review checklist

- [x] Scope names one concept, the end of the registry class.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. A class and its callers change together or the tree does not import; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-sessions-composition -b card/sessions-composition modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/sessions-composition.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/sessions-composition/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. SessionRegistry is gone. orchestration/sessions.py builds each owner once and forwards nothing: the catalog, the names, the manifest edits, the running turns, the queue, the dispatcher, the appender, the interrupter, the removal, the end callbacks and the channels. App.registry is App.sessions, and 17 files of the daemon name the owner they ask. delegate takes four owners, not three: a standing session is found by name. The locks are taken in the same order, and the end callbacks of a delete run after its lock is released. install_registry keeps its name, which a trace payload and two tests pin. Tests that built the topology with no sessions installed now install them. Each patch that moved to another owner was shown to fail with the code it guards broken. Through a served daemon, the creates, edits, turns, interrupts, saves, deletes and the restart of the card answered the same before, after, and again on the tree merged with sprints 220 and 226. The five gates of the card pass, run before that merge. An interrupt that arrives before the turn has its loop cannot be forced over HTTP; three test files hold it. Rubber Duck Pass: create, turn, rename, save, delete; the order holds. Missing from the trace: a delete, an edit of the settings, an interrupt, a save through its route; sprint 227 answers them. Payload: API_REFUSED carries a line number of the source in its cause, daemon DM7; a turn running when its session is deleted still answers parked, as before. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (d14ba2ff) and passed.
