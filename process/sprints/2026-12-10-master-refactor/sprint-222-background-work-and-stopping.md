---
id: 222
card: O-29 (background work) and O-30
status: closed
phase: 5
pass_kind: functional
---

# Sprint 222 — background work, ending and stopping have one owner each

## scope

Cards O-29 (background work) and O-30 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

What a session leaves running, how a session ends with everything under it, and how the program stops are rules in the daemon's routes and on its `App`. Four owners take them.

- `orchestration/background_work.py`: the bash tasks and the held runs by session id, their listing and stop, and their stop when a session ends (`App.tasks`, `App.runs`, `register_session_end_cleanups`, the logic of `routes_work.py`).
- `orchestration/session_ending.py`: `end_with_descendants(session_id, source)` and `delete_with_descendants(session_id)`. Descendants first, deepest first; each a hard interrupt, then `SessionEndRequested` as a turn. A fresh session is marked ended and its record is not opened. A child's failure does not stop its parent's end. The result says what the route answers; the route reads no message.
- `orchestration/stopping.py`: `begin_stopping() -> bool`, true for the first caller alone; `is_stopping()`; `end_all_runs(per_session_timeout, deadline)` with today's seven counts. The hard-exit timer stays the daemon's. The refusal of a turn while stopping is still taken under the session's lock.
- `orchestration/inputs/cancel_wait.py`: `cancel_and_wait(session_id, tier, record_root, max_wait)`: the interrupt, then a wait until its cancel is on the record. Today it reads the whole record again every 50 ms; it reads on from a cursor instead. This is the one rewrite. What counts as landed does not change: a cancel that names the instance, or, when the interrupt was pending, any cancel after the request; a soft tier counts as landed. The cursor is the record's tail read before the interrupt is sent: taken after it, a cancel that lands at once is missed and the caller waits out `max_wait`.

`App.shutdown_started`, `App.tasks` and `App.runs` go. Two fields no other card takes go with them, in a commit of their own: `App.applications`, the table of applications, to `orchestration/applications/catalog.py` (daemon DM9.7), and `App.driver_context_cache` to its owner in `orchestration/drivers/` (DM9.1). The daemon calls the owners from its routes, its quit and its watchdog. Texts and status codes a client receives are today's.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 217, 219, 220 and 221, each with a green run on GitHub: this card changes how a session ends and how the program stops, and a fault there hangs more often than it fails. Sprint 220 takes the language children, which the sweep stops first: the one that lands second follows the other.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (registry rows for the modules this card moves, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.9, 3, O-29, O-30), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (DM10, DM17)
- `daemon/app_state.py`, `daemon/process.py`, `daemon/sessions/lifecycle.py`, `routes_work.py`, `routes_end.py`, `routes_edit.py`, `routes_turn.py`, `routes_agent.py`, `routes_open.py`, `server.py`
- `orchestration/sessions.py`, `session_removal.py`, `inputs/`, `turns/`, `registry/end_callbacks.py`, `runs/parent_links.py`, `session_runs/run_table.py`, `.importlinter`
- every test `git grep -lP 'shutdown_started|shutdown_all_sessions|interrupt_then_end|DaemonStopping|app\.tasks|app\.runs|max_wait_ms' -- tests harness` lists

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- `SERVER_STOPPED` carries the same three counts from the same seven.
- A second stop does nothing.
- No turn starts once stopping has begun.

## artifact contract

### Files created

- `orchestration/{background_work,session_ending,stopping}.py`, `orchestration/inputs/cancel_wait.py`, and `tests/orchestration/inputs/test_cancel_wait.py`, whose record of 10,000 events is read once.

### Files modified

- The daemon files above, their tests, `.importlinter` (the parentheses round the four names go), the registry rows.

### Content assertions

- `git grep -nP 'shutdown_started|app\.tasks|app\.runs\b|interrupt_then_end' -- daemon server.py` prints nothing.
- `daemon/sessions/routes_end.py` reads no record but for the two seqs it answers.
- With the stopping check moved outside the session's lock on purpose, the queued-turn test fails.
- The count of test functions is not lower.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.
- After `npm run build`, each alone: `delegate_pane`, `escape_interrupts_queued`, `resume_after_two_ends`: 0.

## observation contract

Through a served daemon with a temporary state folder and the deterministic driver, before and after:
- a background task and a held run listed, stopped, stopped again, and left running when their session ends and when it is deleted.
- an end at rest, during a turn, of a fresh session, of a session with a child and a grandchild, of a torn record; a delete of each.
- an interrupt, hard and soft, of a model step, of a tool, before the loop is up, with a wait of zero, and by a child's record root.
- `SIGTERM` while a held run is in a step of a stand-in command-line driver, for a parent at rest and for a parent whose turn holds its lock past the sweep's wait: say whether the driver's process is gone when the daemon has exited. The sweep stops background tasks and names no held run. The same for an application run in flight (`OneShotRuns`, awaited and in the background), which the sweep does not name either. If a process is left, report it with its evidence and do not fix it here: sprint 229 does.
- `SIGTERM` with one session at rest, one fresh, one ended, one in a turn and one with a queued turn; a second `SIGTERM`; the death of the parent process.
- Status codes, bodies, record kinds in order, trace tags and the printed shutdown line are equal but for ids and times. The time a cancel takes to answer is not longer.

## done criteria

`App` holds references and no table, lock or flag of orchestration's.

## notes

`App.opening` (sprint 221) is built once from the task and run tables: it takes them from `background_work`. `load_daemon_config` is what is left of `daemon/sessions/lifecycle.py`: it stays there, and sprint 228 gives its move a card, since the daemon plan's row names one and no card carries it.

Three modules sit above each other in the layers contract: stopping, then ending, then background work and removal. An import that goes up is a fault in the split.

## self-review checklist

- [x] Scope names one concept, the end of work, from one task to the whole program.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Four owners that call each other, and the routes that call them; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-background-work-and-stopping -b card/background-work-and-stopping modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/background-work-and-stopping.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/background-work-and-stopping/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. Four owners take what a session leaves running, how it ends and how the program stops. orchestration/background_work.py holds the bash tasks and the held runs, their listing and their stop. session_ending.py ends or deletes a session with everything under it, deepest first. stopping.py's ProgramStop holds the one claim to stop, the refusal of a turn and the sweep with its seven counts; the hard exit stays the daemon's. inputs/cancel_wait.py sends an interrupt and reads the record on from a cursor taken before it, where the route read the whole record again every 50 ms. The table of applications is applications/catalog.py's and the context cache is drivers/responders.py's. App holds no task, run or stopping flag. The refusal is Stopping in vocabulary/refusals.py, which does that part of O-31 early, and the read of a record's tail is orchestration/records/record_tail.py.

As the card did not foresee: (run_listing) keeps its parentheses in the layers contract, since that module comes with O-34. load_daemon_config stays in daemon/sessions/lifecycle.py; sprint 228 gives its move a card.

Signal contract: no new tag; npm run signals passes at 0.86. Artifact contract: lint-imports 6 kept, ruff, mypy and the checkers pass; the complexity and dead-code baselines shrink; 931 picked tests pass on the merged tree, 5 skipped, 1 expected failure (O-18). Observation contract, through a served daemon before and after: tasks and runs listed and stopped, ends at rest, in a turn, of a fresh session, of a tree and of a torn record, deletes, interrupts hard and soft, SIGTERM with five sessions in five states, the death of the parent process. No step differs. One wait is shorter: a soft interrupt of a tool answers at once, where it waited out its limit though it counted as landed. delegate_pane, escape_interrupts_queued and resume_after_two_ends each exit 0.

Found and not fixed here, the same before and after: after the daemon has exited, the stand-in driver of a held run whose parent was busy is still running, and so are those of an awaited and of a background application run. A held run whose parent is at rest leaves nothing. Sprint 229 fixes it.

Rubber Duck Pass over SIGTERM with five sessions: SERVER_STARTED, TRACE_OPENED, STORE_SCANNED, SESSION_CREATED and TURN_ACCEPTED for each turn, API_REFUSED for the queued turn with 503, SERVER_STOPPED last with ended 3, skipped 2, failed 0. Observation, vocabulary gap: no server tag says a session ended; in sprint 227. Observation, missing pair: a run in flight at quit has no end on the trace; in sprint 229. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (ab282156) and passed.
