---
id: 205
card: orchestration O-3, O-4
status: closed
pass_kind: functional
---

# Sprint 205 — a finished record starts its next run, and the manifest is its own module

## scope

Cards orchestration O-3, O-4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

A finished record that gets another message starts its next run, and the code says so in one place. Then the session's manifest leaves the registry.

Card O-3, `orchestration/runs/run_sequence.py`. `Runtime.resume` already starts a new run with `previous_run_id` when the record's last run is finalised (building blocks B9). The registry still works round the older kernel:
- `turn_sync` flips an ended session to parked before its turn. That flip goes: an ended session goes from ended to running, as a parked one does.
- "Is this record's last run finalised" is written twice, in `append_event` and `_scan_record_status`. It is written once, in `run_sequence.py`, and both read it. Put nothing there that has no caller.
- First, as a failing test: a turn on an ended session whose `resume_event_builder` raises leaves the session ended. Today it is left parked. Find every reader of the manifest's status between the flip and the turn's start (the event builder, the topology factory, the daemon's refusals) and say what each does with `ended`.
- `tests/orchestration/session/test_run_sequence.py` is orchestration check 3.7: a session ended, then sent a message, gives a record of two runs, each with one `RunStarted` and at most one `RunFinalised`, the second naming the first in `previous_run_id`.
- `append_event` still refuses an ended record. O-18, in stage 7, changes that; its expected-failure test stays as it is.

Card O-4. `SessionStatus`, `WorkspaceShape`, `SessionManifest`, `_check_controls`, `_manifest_to_dict`, `_manifest_from_dict` and `_replace` move to `orchestration/registry/manifest.py`; `_atomic_write_json`, `_sessions_base_default` and the manifest's file name to `orchestration/registry/manifest_file.py`. `_sessions_base_default` is `state_folders.sessions_base` under a second name: use that one and delete this. A name another module now imports loses its underscore. Every importer names the new module, `substrate_boundary.py` and `command_line/chat.py` included.

`ParentLink` and `RunRecord`, which the plan's O-3 and O-4 rows name, have no reader yet. They come with O-9 and O-34; do not add them, and do not add `parent` to the manifest.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 201 and 204. It lands after sprint 202, which changes import lines in `registry.py`.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for the session registry, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.2, 1.3, 2, 3, O-3, O-4, O-18), master ruling 6
- `orchestration/session/registry.py`, `orchestration/state_folders.py`, `substrate_boundary.py`, `.importlinter`
- `../substrate/src/substrate/kernel/runtime.py` (`_resume_bootstrap`), `../substrate/src/substrate/kernel/external_event.py`
- `tests/orchestration/registry/`, `tests/test_server_session_410_after_end.py`, `tests/test_server_session_end.py`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- Every manifest on disk today loads, and a manifest written after the card has the same keys and bytes as before for the same values.
- A turn on an ended session is still accepted, and its record keeps one unbroken sequence of `seq`.

## artifact contract

### Files created

- `orchestration/runs/run_sequence.py`, `orchestration/registry/manifest.py`, `orchestration/registry/manifest_file.py`, `tests/orchestration/session/test_run_sequence.py`.

### Files modified

- `orchestration/session/registry.py`, every importer of a moved name, `WORKING_AGREEMENT.md`.

### Content assertions

- `git grep -nE 'class Session(Status|Manifest)\b|class WorkspaceShape' -- '*.py'` finds each once, in `orchestration/registry/manifest.py`.
- `git grep -n '_sessions_base_default' -- '*.py'` prints nothing.
- `git grep -n 'RUN_FINALISED' -- orchestration/session/registry.py` prints nothing.
- A script compares the moved functions and classes with the old text by syntax tree. Report every difference.

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, `test_run_sequence.py`, the registry and turn tests, the changed test files with `-m "not realmodel"`, `npm run signals`, the five checkers, `check_complexity.py`, `check_dead_code.py`: 0.

## observation contract

- Through a served daemon with a temporary state folder: one turn, end the session, then a second message. Compare the two trees: the HTTP statuses and bodies, the tags `SESSION_CREATED` and `TURN_ACCEPTED`, and the record's kinds in order are the same but for ids, times and paths.
- The gates `resume_after_two_ends` and `escape_interrupts_queued` exit 0, each alone, after `npm run build`.
- No screen changes, so there is no screenshot.

## done criteria

A message to an ended session starts the record's next run with no status worked round, and the manifest is its own module.

## notes

O-3 changes one behaviour on purpose: a refused turn no longer marks an ended session as parked. Everything else is a move.

## self-review checklist

- [x] Scope names its cards; the second is a move out of the file the first edits.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Three modules are created and their importers follow; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-run-sequence-and-manifest -b card/run-sequence-and-manifest modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/run-sequence-and-manifest.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/run-sequence-and-manifest/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. O-3: a turn on an ended session goes straight to running, and Runtime.resume starts the next run. One behaviour changed on purpose, with its failing test committed first: a message refused before its turn starts leaves the session ended, where it was left parked. O-4: the manifest and its file are two modules of orchestration/registry/; a syntax-tree comparison found every moved definition unchanged but for its spelled-out name. registry.py went from 1,457 lines to 1,287. Rubber Duck Pass over a turn, an end and a second message: SESSION_CREATED, TURN_ACCEPTED for turn 0, TURN_ACCEPTED for turn 1; run 1 holds 35 events from RunStarted to RunFinalised and run 2 holds 29, its RunStarted naming run 1, with seq unbroken. Observations: no server tag says a session ended, older than this card and deferred. Run 2 writes TranscriptCompacted at its first message, and the line is true, not a defect (sprint 225): the opening prompt alone is about 5,900 tokens and the deterministic driver's window is 4,096, so the first turn, seqs 17 to 42, is dropped from the history the model reads (reason driver_window_exceeded, tokens_before 5,947, tokens_after 5,919). Checks pass on the merged tree.
