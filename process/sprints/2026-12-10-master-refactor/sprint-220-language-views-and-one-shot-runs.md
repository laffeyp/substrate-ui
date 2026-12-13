---
id: 220
card: O-29 (the language views and the one-shot runs)
status: closed
phase: 5
pass_kind: functional
---

# Sprint 220 — the language views and the one-shot runs leave the daemon

## scope

Cards O-29 (the language views and the one-shot runs) of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Two tables of work in flight sit on the daemon's `App`, and the rules that use them are spread over routes. Each goes to its owner, fields first, then functions.

The language view. `language_child.py` becomes `orchestration/language/child_process.py`. `_LanguageFlight`, `LanguageFlights`, the empty view, the record's size, the cache and the children become one owner in `orchestration/language/views_cache.py`: `view(record_root, abandoned)` computes again only when the record grew, with one computation for each record root and size. It answers the view, or raises what today's code raises when the request is gone or the daemon stops. Today the cache key is the session id; it becomes the record root, since `language` may not read the registry. `LANGUAGE_WAIT_S`, the hung-up client, the 404 and the language-off answer stay in the route.

Two facts about the child. It is started today as a file in the program's root, so its own folder is on the import path; from inside a package that is no longer so, and it starts as a module of `orchestration` with the program's root on its path. And `own_interpreter_env` comes from `substrate.cli`, which orchestration may not import: the daemon passes it in. `electron-builder.config.js` names `language_child.py` twice and `scripts/check_complexity.py` once.

The one-shot runs. `orchestration/applications/one_shot_runs.py` gains `start(name, inputs, await_completion)`, `status(run_id)` and `start_composite(name, inputs)`, with the role defaults (one loop, written twice today), the temp folder, the record root, the worker thread and the status read from the tail. The route parses the body and maps the results to today's status codes and texts. `RUN_FAULTED` is the daemon's signal: the owner hands the failure to a callback the daemon gives it. The defect DM12 (a run that is awaited is not registered) is stage 6's: keep today's behaviour and do not fix it here.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 206 and 207. Sprint 217, being built, rewrites how the daemon reaches its sessions: where this card touches the same line, keep the edit to what moves.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (registry rows for the modules this card moves, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.8, 1.9, 3, O-29), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (the rows for `language.py` and `routes_topology.py`, DM11, DM12)
- `language_child.py`, `daemon/sessions/language.py`, `daemon/sessions/lifecycle.py`, `daemon/runs/routes_topology.py`, `daemon/app_state.py`, `server.py`
- `orchestration/language/`, `orchestration/applications/`, `electron-builder.config.js`, `scripts/check_complexity.py`, `.importlinter`
- every test `git grep -lP 'language_child|language_cache|language_flights|language_children|one_shot_runs|routes_topology' -- tests` lists

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- `RUN_FAULTED` is emitted where it is today, with the same payload.
- The child ends when the daemon does, however the daemon ends.

## artifact contract

### Files created

- `orchestration/language/child_process.py`, `orchestration/language/views_cache.py`.

### Files deleted

- `language_child.py`. No shim.

### Files modified

- `one_shot_runs.py`, the two routes, `app_state.py`, `lifecycle.py`, the packaging list, their tests, the registry rows.

### Content assertions

- `git grep -nP 'language_child\b|language_cache|language_flights' -- . ':(exclude)_deprecated' ':(exclude)process' ':(exclude)runs' ':(exclude)BLACKBOARD.md' ':(exclude)KIT_DIARY.md'` prints nothing.
- `daemon/runs/routes_topology.py` names no thread, no temp folder and no `Runtime`.
- The child is started by a test as the daemon starts it, from a working directory that is not the program's.
- The count of test functions is the same before and after.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.
- After `npm run build`, `golden_master --compare`: 0.

## observation contract

Through a served daemon with a temporary state folder and the deterministic driver, before and after:
- the language route for a session with the measure off, for a small record, for one over `LANGUAGE_IN_PROCESS_MAX_BYTES`, twice with no new event, again after one more turn, and two requests at once; the number of children started each time.
- a one-shot run awaited and not awaited, its status while it runs and after, a builder that fails, a run that fails, an unknown name, a missing input, and the pair composite.
- Status codes, bodies, record kinds and trace tags are equal but for ids and times. After a kill of the daemon by `SIGKILL` during a long view, no child is left.

Sprint 217 is built beside this one and writes some of the same files (`daemon/app_state.py`, `daemon/sessions/language.py`, `lifecycle.py`, `daemon/runs/routes_topology.py`). The one that lands second merges the first and runs this whole observation again on the merged tree before it closes.

## done criteria

`App` holds one reference for each of the two, and no route computes or runs anything.

## notes

In the packaged app the program's root is the unpacked folder; the child's path must hold there too. The packaged run at the end of the stage checks it.

## self-review checklist

- [x] Scope names one concept, two tables that leave `App`.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Two owners, each with its route and tests; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-language-views-and-one-shot-runs -b card/language-views-and-one-shot-runs modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/language-views-and-one-shot-runs.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/language-views-and-one-shot-runs/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. The language view has one owner, LanguageViews in orchestration/language/views_cache.py: the cache, the computations in flight and the child processes, keyed by record root. The child is orchestration/language/child_process.py and starts as a module from the root of the program. OneShotRuns starts, reports and registers the application runs; the route parses the body and maps its refusals to the same codes and texts. view() takes the wait between two looks at the client as a third argument, since that number belongs to the route. Through a served daemon, before and after: the same status codes, bodies, record kinds, trace tags and number of children for every case of the card, and no child left six seconds after the daemon is killed. Sprint 228 shows the child starting in the packaged app. Rubber Duck Pass, one awaited run of best_of_n_verified: 31 Events from RunStarted to RunFinalised, pairs and order hold. Vocabulary gap: a one-shot run leaves no trace tag at its start or its end; sprint 227 answers it. Payload: RUN_FAULTED names the private function of the worker, as before; daemon DM8 owns that. GitHub failed the first run of the merge on one test, which required the daemon to import substrate only through substrate_boundary.py; the plan ends that rule, and the test now covers the modules at the root alone. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (969f0df4) and passed.
