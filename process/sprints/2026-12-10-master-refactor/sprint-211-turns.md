---
id: 211
card: orchestration O-7
status: closed
phase: 5
pass_kind: functional
---

# Sprint 211 — running a turn leaves the registry

## scope

Cards orchestration O-7 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Running a turn leaves `registry.py`. Four modules of `orchestration/turns/` each hold one decision and their own state, and none of them knows `SessionRegistry`.

Fields first, then the functions:
- `handles.py`: `TurnHandle`, `record_root_key`, and an object that alone holds the map of running handles: which turn runs for which session, and for which record root (`running_handle_at`).
- `queue.py`: an object that alone holds the per-session turn locks, the queue depths with their cap and lock, and the next turn indices: `try_enqueue_turn`, `dequeue_turn`, `turn_queue_cap`, `next_turn_index`, `advance_turn_index`, and what forgets a session's entries.
- `threads.py`: one function that runs a coroutine of a `Runtime` on its own loop in a worker thread, with `_stop_timed_out_turn`. `_run_run_sync` and `_run_resume_sync` are the same code but for the coroutine and one word of an error text: they become one, and both texts stay as they are.
- `dispatcher.py`: `turn_sync` with its four exceptions (`SessionEndedMidTurn`, `SessionBusy`, `FreshSessionRequiresUserMessage`, `TornRecordOnResume`) and the topology factory. It is given the catalog, the end callbacks, the handles and the queue.

One thing points the wrong way today. The worker thread calls `_schedule_cancel` for an interrupt that arrived before the turn had a loop, and interrupts are `inputs/`, a layer above `turns/`. The thread does not import it: whoever starts the turn hands in what to do with a pending interrupt. `interrupt`, `_cancel_step`, `_schedule_cancel`, `PENDING_INTERRUPT`, `append_event` and `delete`'s interrupt-and-lock half stay in `registry.py` until O-8, and use the new owners' public methods.

`SessionRegistry` keeps its public methods and calls the owners. `_turn_threading_locks`, `_queue_depths`, `_queue_depth_lock`, `_running_handles` and `_next_turn_index` are gone from it; a test that reached into one asks the owner. Substrate-ui's tests replace `registry._run_resume_sync` in places to plant a fault (master ruling 11): give `threads.py` a public seam for that in `tests/orchestration/support/`, and use it there.

State, before and after, when each handle enters and leaves the map, when the status flips, and which lock is held at each: the order is part of the behaviour. An interrupt that lands in the gap before the loop exists must still cancel the turn.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 209.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for the session registry, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.3, 1.4, 2, 3, O-7, O-8), master rulings 6 and 11
- `orchestration/session/registry.py`, every module of `orchestration/registry/`, `orchestration/runs/run_sequence.py`, `.importlinter`
- `tests/orchestration/registry/`, `tests/orchestration/session/test_run_sequence.py`, `test_turn_failure_state.py`, `test_interrupt_during_bootstrap.py`, and every test that names `_run_resume_sync`, `_running_handles` or `_turn_threading_locks`

## signal contract

### Emits

None new. `TURN_ACCEPTED` and `TURN_REFUSED` fire where they fire today, with the same payload.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- Every exception keeps its class name and its text: the daemon answers with them.
- One turn at a time for each session, and the queue's cap still refuses the turn past it.

## artifact contract

### Files created

- `orchestration/turns/{handles,queue,threads,dispatcher}.py`, and a test file for each that has none today.

### Files modified

- `orchestration/session/registry.py`, the importers and tests of what moved, `WORKING_AGREEMENT.md`.

### Content assertions

- `git grep -nP '\b_(turn_threading_locks|queue_depths|queue_depth_lock|running_handles|next_turn_index|run_run_sync|run_resume_sync)\b' -- orchestration daemon tests` prints nothing.
- `git grep -nE 'SessionRegistry|session\.registry|orchestration\.inputs' -- orchestration/turns` prints nothing but the two error texts that name `SessionRegistry.turn_sync`.
- Each new module names in its `WORKING_AGREEMENT.md` row the state it alone writes, or none.
- A script compares every function that moved whole with the old text by syntax tree. Report every difference.

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, `npm run signals`, the checkers (`check_file_size`, `check_names`, `check_private_imports`, `check_gate_index`, `check_complexity`, `check_dead_code`), and the tests `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

- Through a served daemon with a temporary state folder and the deterministic driver, before and after: a first turn, a second, one interrupted while it runs, one interrupted before its loop starts, one that times out, one past the queue's cap, and a message after the session ended. Statuses, bodies, tags and the record's kinds in order are the same but for ids, times and paths.
- The gates `escape_interrupts_queued`, `resume_after_two_ends`, `session_prompt_once_across_restart`, `delegate_pane`, `session_action_signals` exit 0, each alone, after `npm run build`.
- No screen changes, so there is no screenshot.

## done criteria

Which turn runs, who waits, how it runs and what a turn does to a session are four modules, each with its own state, and every turn behaves as it did.

## notes

The hardest code of the stage: a fault here shows as a hung session, not a failed test. Where a moment between two threads is not covered by a test, write one before moving the code.

## self-review checklist

- [x] Scope names one concept, a turn.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. One file gives four; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-turns -b card/turns modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/turns.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/turns/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. RunningTurns alone holds the running handles, TurnQueue alone the turn locks, depths, cap and turn indices, and TurnDispatcher runs a turn; threads.py runs a coroutine of a Runtime on its own loop, where two copies of that code stood. None of the four knows SessionRegistry. The worker thread is handed what to do with an interrupt that came before its loop, so turns/ names nothing in inputs/. The new code was read beside the old: the lock, the status changes and the moments a handle enters and leaves come in the same order. Tests for four moments between threads were written and passed on the old code first. Twelve situations were recorded through a served daemon twice before and once after, an interrupt before the loop, a timeout, a full queue and a message after an end among them, with the order of every status change; all are the same. The gates delegate_pane, escape_interrupts_queued, resume_after_two_ends, session_action_signals and session_prompt_once_across_restart pass. Rubber Duck Pass: each accepted turn fires TURN_ACCEPTED once and its record runs from UserMessage to Returned or to the cancel; no pair missing, no order broken; the tag and the kinds are those of the old code. Checks pass on the merged tree.
