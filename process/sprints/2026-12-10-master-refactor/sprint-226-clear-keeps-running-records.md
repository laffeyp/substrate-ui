---
id: 226
card: daemon DM12
status: closed
phase: 5
pass_kind: functional
---

# Sprint 226 — clearing the runs keeps a record that is being written

## scope

Cards daemon DM12 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

`POST /api/runs/clear` keeps the records the one-shot table marks live and deletes the rest (`daemon/runs/routes_records.py`, `runs_clear`). A run started with `await_completion` true never enters that table, so clearing during it deletes the record under the running `Runtime`. After sprint 220 one owner starts every one-shot run: it registers each, awaited or not, until it ends.

The failing test comes first: an awaited run held open, a clear, and the record still there with the run's last Event on it.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 220.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (the rows of the modules named, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (DM11, DM12)
- `orchestration/applications/one_shot_runs.py`, `daemon/runs/routes_records.py`, `routes_topology.py` and their tests

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Files modified

- `one_shot_runs.py` and its tests.

### Content assertions

- The test's commit comes before the fix, and the report quotes its failure.
- The status route still answers 404 for an awaited run if it does today; a change there is named.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

Through a served daemon with a temporary state folder: an awaited run and a background run, a clear during each and after each; the counts answered and the records left.

## done criteria

No clear deletes a record that is being written.

## notes

Brought forward from stage 6: it loses data, and what it needed lands with sprint 220.

## self-review checklist

- [x] Scope names one concept, one defect.
- [x] `context_files` lists what must be read.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. One owner, its route and a test; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-clear-keeps-running-records -b card/clear-keeps-running-records modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/clear-keeps-running-records.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/clear-keeps-running-records/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. An awaited one-shot run is registered while it runs, so a clear keeps its record; its entry goes when the run ends. The test failed first, on the record being gone. The status route answers 404 for an awaited run, during it and after, as before: its id reaches nobody until the call returns. Observed through a served daemon on a temporary folder, for a background run and an awaited one: a clear during the run removed none and kept one, and a clear after it removed one. Rubber Duck Pass, the awaited run when the clear arrives: RunStarted, TriggerFired, ProducerStarted, HeldFirst, TriggerFired, ProducerCompleted, ProducerStarted, and after the release it ends in RunFinalised; pairs and order hold, nothing odd. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (969f0df4) and passed.
