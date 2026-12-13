---
id: 206
card: orchestration O-12, O-15, building blocks S1 (the three application scripts)
status: closed
pass_kind: functional
---

# Sprint 206 — the program's applications live in orchestration/applications/

## scope

Cards orchestration O-12, O-15, building blocks S1 (the three application scripts) of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

The program's applications live in `orchestration/applications/` (master ruling 2): what an application is, the topologies only this program runs, how a wire request builds one, and the runs still alive. Substrate keeps the patterns they are built from.

Card O-12.
- `orchestration/session/application_registry.py` becomes `applications/catalog.py`. It reads the manifests from `applications/manifests/`, a folder beside it, through `importlib.resources`; no string names `substrate.topologies.applications` any more. Its description says what the module is, without the history.
- The five `*.manifest.toml` files and the four `*.bundle` folders move to `applications/manifests/` unchanged, but for a comment that names a path or line that is gone. `orchestration/session/bundles.py` reads them there. The packaged file list (`electron-builder.config.js`) must hold every one.
- `fanout_review.py`, `best_of_n_verified.py` and `research_sweep.py` move from `substrate/src/substrate/topologies/applications/` to `applications/`. They import public names of `substrate` and `substrate.agents` only. `applications/__init__.py` is empty: each caller names the module.
- `orchestration/session/pair_coding_composite.py` becomes `applications/pair_coding.py`, with the composite builder from `daemon/runs/applications.py`.
- `daemon/runs/applications.py` goes. The three builders, their table and the input check become `applications/builders.py`, which takes the responders' owner, not the daemon's `App`. The live-run map, `App.topology_runs` today, gets one owner in `applications/one_shot_runs.py`: an object that registers a run, says whether one is live and forgets the finished ones after an hour. `App` holds one reference to it. The route's own half (defaults, folder, thread, status) stays in `routes_topology.py` until O-29.
- In substrate, `topologies/__init__.py` loses the three application entries, their CI factories and the imports. The factories and the three CI records become fixtures of `tests/orchestration/applications/`, as sprint 201 did for the session's, and `scripts/gen_session_records.py` regenerates those records too, under a name that says what it now does.

Card O-15. The cascade runs from parent to child only. No text in `applications/pair_coding.py` or the tests says otherwise; if a text does, correct it.

Part of building blocks S1. `run_best_of_n_verified.py`, `run_fanout_review.py` and `run_research_sweep.py` run these three topologies and nothing else, so they move to `substrate-ui/scripts/` now.

Tests follow their code to `tests/orchestration/applications/`, without sprint numbers; a substrate test that also covers a pattern splits, and the pattern's half stays. No assertion is lost. Substrate's `docs/` name these modules: each mention follows or goes.

One change a person can see, and it is the plan's: the demonstration record list (`GET /api/records`) and the `list_topologies` tool no longer name `fanout_review`, `best_of_n_verified` and `research_sweep`, because they are no longer substrate's examples. `GET /api/applications` still lists all five. Report the two lists before and after.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 201 and 203. Sprints 202 and 205, being built, change import lines in `orchestration/session/`.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` in both repositories (registry rows for the files below, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.9, 2, 3, O-12, O-15, 5.2 items 4 and 8), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (the `topologies/applications/` rows, E1, S1), master ruling 2
- every file under `../substrate/src/substrate/topologies/applications/`, `../substrate/src/substrate/topologies/__init__.py`, `orchestration/session/application_registry.py`, `pair_coding_composite.py`, `bundles.py`, `daemon/runs/applications.py`, `daemon/runs/routes_topology.py`, `daemon/app_state.py`, `scripts/gen_session_records.py`, `electron-builder.config.js`, and every test that imports them

## signal contract

### Emits

None new. A one-shot run writes no tag when it starts or finishes, as today; `RUN_FAULTED` fires where it fires today.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- `GET /api/applications` answers the same bytes, and every refusal of `POST /api/topology/<name>/run` keeps its status and text.
- Each of the three topologies in CI mode writes the same record as the committed one, but for ids and times.

## artifact contract

### Files created

- `orchestration/applications/{catalog,builders,pair_coding,fanout_review,best_of_n_verified,research_sweep,one_shot_runs}.py`, `orchestration/applications/manifests/`, the moved tests, records and scripts.

### Files modified

- `daemon/app_state.py`, `daemon/handler.py`, `daemon/runs/routes_records.py`, `daemon/runs/routes_topology.py`, `orchestration/session/bundles.py`, `orchestration/session/__init__.py`, `substrate_boundary.py`, `electron-builder.config.js` if its list needs it, substrate's `topologies/__init__.py` and `docs/`, both registries. Deleted: `daemon/runs/applications.py`, the two session modules, `substrate/src/substrate/topologies/applications/` and the three record folders beside it.

### Content assertions

- `git grep -nE 'topologies[./]applications|application_registry|pair_coding_composite|runs\.applications|topology_runs' -- '*.py' '*.js'` prints nothing in either repository.
- `git grep -nE '(import|from) (daemon|substrate_boundary)' -- orchestration` prints nothing.
- A script compares each moved function with the old text by syntax tree. Report every difference.
- The packaged file list holds each manifest and each file of each bundle.

### Command exit codes

- In both repositories `lint-imports`, ruff and mypy; `tests/test_public_api.py`; the moved tests and the changed tests with `-m "not realmodel"`; `npm run typecheck`, `lint`, `signals`; the five checkers, `check_complexity.py`, `check_dead_code.py`: 0.

## observation contract

- Through a served daemon with a temporary state folder and the deterministic driver: `GET /api/applications`, one run of each one-shot application with `await_completion`, its status, the `pair_coding` composite, and each refusal (unknown name, missing input, no builder). Statuses, bodies and the kinds in each record are the same before and after, but for ids, times and paths.
- No screen changes, so there is no screenshot.

## done criteria

Every application of the program is in `orchestration/applications/`, substrate holds none, and each runs as it did.

## notes

`orchestration/session/` is being edited by two other builders. Touch only the two modules this card moves, `bundles.py`, and the import lines that name them.

## self-review checklist

- [x] Scope names one concept, the applications.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. A folder moves between repositories and its importers follow; logged under hard rule 6.

## where to work

Two worktrees side by side, so that `../substrate` resolves to the card's own copy: `mkdir /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-applications`; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-applications/substrate -b card/applications modular-refactor` and `uv sync --extra dev` there; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `git worktree add ../card-applications/substrate-ui -b card/applications modular-refactor` and `ln -s /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/node_modules node_modules` there. Quote these paths: the folder name has a space. Push both branches. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/applications.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/applications/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. All five applications are in orchestration/applications/ and substrate holds none. A syntax-tree comparison found the three topologies, the catalog and the pair-coding composite unchanged but for one spelled-out name and the folder the manifests are read from; the 21 manifest and bundle files have the same hashes. OneShotRuns alone holds the live-run map. 33 answers of a served daemon were compared before and after: only the record list and list_topologies differ, by the three names the plan takes out. Rubber Duck Pass: an application run writes RunStarted to RunFinalised with the same kinds in order on both trees; observation, vocabulary gap, as before this card: no tag says a one-shot run started or finished. The card left one point of the plan to daemon DM12: a run started with await_completion is not registered, so its status answers 404, as today. O-15: no text says the cascade runs both ways. Three scripts of building blocks S1 moved with their topologies. Checks pass on the merged tree.
