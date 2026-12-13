---
id: 229
card: defect found in sprint 222 and in the direction review of 2026-12-13
status: pending
phase: 5
pass_kind: functional
---

# Sprint 229 — nothing the program started outlives it

## scope

When the program quits, `ProgramStop.end_all_runs` ends each session and stops the background tasks. It names no held run and no application run. A held run is asked to end only when its session ends, and nothing waits for it; a session too busy to end passes nothing on. An application run is asked nothing. A command-line driver runs in a process session of its own (`substrate/agents/command_line/responder.py`), so it does not die with the daemon, and a coding tool can go on editing a worktree after the app has closed.

What sprint 222 found, with stand-in drivers that sleep and `SIGTERM` to a served daemon, the same before and after its change:

| In flight at quit | Driver after the daemon has exited | Daemon's exit |
|---|---|---|
| a held run, its parent at rest | gone | 0.5 s |
| a held run, its parent's turn holding the lock past the sweep's wait | running, its parent process `init` | 10.6 s, `busy=1` |
| an application run in the background | running, its parent process `init` | 0.5 s |
| an application run a caller awaits | running, its parent process `init` | 0.5 s |

The cause is one. A driver starts in a process session of its own and is killed only when its run's loop is cancelled (`responder.py`, in `finally`); the threads that hold those loops are daemon threads, so the process exits before they unwind. The record of each run left so stops in the middle of a step, with no `RunFinalised`, and a caller that awaits an application run gets a dropped connection. No turn sent through the daemon held its lock past the wait: a hard interrupt ended every one tried, so the second row was made by a wrapper that takes the lock (`wrapper.py`). Keep that row's test, with the lock taken in the same way.

Its script is `observe.py` in `/private/tmp/claude-501/s/562307510800/scratchpad/background-work-and-stopping/`, with `before.json` and `after.json`.

- The run table and the one-shot runs each get one call that cancels every run in flight and waits for it, up to a limit. A cancelled run's producer kills its own driver's process group, as a hard interrupt does today; no second way to kill a process is written.
- The sweep calls both, inside its thirty seconds and the forty of the hard exit. Where they stand in its order is settled from the code: a held run's report must not start a new turn in a session that is ending.
- Nothing starts once the stop has begun. Today the turn route and the agent route alone ask; a delegate's turn, a held run and an application run start unasked, and the listeners stay open until the sweep ends, so a run can start behind it. The refusal stands where work starts: the dispatcher, under the session's lock and before it builds the event, for every event but a `SessionEndRequested`; the run table and the one-shot runs, at start. They are given the check as a callable, since `stopping.py` is above them, and the two routes lose theirs. The route still answers 503 with the same text, and a refused turn writes no `TURN_ACCEPTED`.
- A clear never deletes a run that is starting. `OneShotRuns.start` makes the record folder before it registers the run, and `runs_clear` reads the live ids once and then walks the folder. The run is registered first, and the clear asks `is_live` just before each delete. Each of these two has its failing test first and its own commit.
- The record of each run says it was cut short, with the kinds and reasons that exist today.
- `SERVER_STOPPED` and the printed line keep their counts and their words.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 222, landed and green on GitHub.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (registry rows of the modules named, and the sprint-card rules)
- the close of sprint 222 and its evidence
- `orchestration/stopping.py`, `background_work.py`, `session_ending.py`, `session_runs/run_table.py`, `applications/one_shot_runs.py`, `turns/threads.py`, `inputs/interrupt.py`; `daemon/process.py`
- `../substrate/src/substrate/agents/command_line/responder.py`; `tests/test_server_sigterm_109.py`, `tests/test_quit_clocks_519.py`, `tests/orchestration/session_runs/`, `tests/orchestration/applications/test_one_shot_runs.py`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- A quit with no run in flight takes no longer than before.

## artifact contract

### Files created

- The failing tests, committed first: a served daemon, a stand-in command-line driver that sleeps, and `SIGTERM`; one for a held run whose parent is at rest, one whose parent holds its lock past the sweep's wait, one for an application run started in the background, one for an awaited one.

### Files modified

- `orchestration/stopping.py`, `session_runs/run_table.py`, `applications/one_shot_runs.py`, `turns/threads.py`, `turns/dispatcher.py`, `sessions.py`; `daemon/app_state.py`, `daemon/sessions/routes_turn.py`, `routes_agent.py`, `daemon/runs/routes_records.py`; the registry rows.

### Content assertions

- In each test the stand-in's process id is gone within one second of the daemon's exit, and the daemon exits before the hard limit.
- Each run's record ends in `RunFinalised` or is read as interrupted by the boot scan; none is torn.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

Through a served daemon with a temporary state folder and stand-in drivers, before and after: the four quits above, a quit with nothing in flight, and the death of the parent process with a held run in flight. For each: the processes left, the time to exit, the printed line, `SERVER_STOPPED`, and the last kinds of each record.

## done criteria

After the app has closed, no process it started is running.

## notes

A process is stopped by the id the test recorded, never by its name.

## self-review checklist

- [x] Scope names one concept, the runs at quit.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. What starts work and what stops it both change; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-quit-stops-runs -b card/quit-stops-runs modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/quit-stops-runs.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/quit-stops-runs/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.
