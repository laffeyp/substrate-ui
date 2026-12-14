---
id: 204
card: orchestration O-28, O-32 (files and records)
status: closed
pass_kind: functional
---

# Sprint 204 — the program's folders, workspace rules and record list move to orchestration

## scope

Cards orchestration O-28, O-32 (files and records) of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Where the program keeps its files, which folder a client may name, and how it lists and shows records are the program's rules, not HTTP's. These modules leave the daemon now because none of them reads the session package. What does read it stays for a later card, and is listed below.

- `orchestration/state_folders.py`: `runs_dir` and `sessions_base`, each resolved at use. `sessions_dir_root` is `str(sessions_base())` under a second name, so it goes. `WEB`, `bench_results` stay in `daemon/paths.py`; `SAFE_RECORD_NAME` goes with the record catalog.
- `orchestration/workspace/folder.py` (card O-28): `resolve_workspace_arg` as `resolve_workspace_argument`, `WorkspaceEscapeError`, `workspace_target`. `WRITE_TEMP_PREFIX` joins the daemon's `workspace/listing.py`, its first reader, which hosts and workspace H-9 deletes. `daemon/workspace/target.py` goes.
- `orchestration/records/catalog.py`: which names are records, a name's path, a child's name, the segment fingerprint, each record's summary and the index. An object owns the summary cache and its lock, which are `App.record_summary_cache` and `record_summary_lock` today, and `App` holds one reference to it. The demonstration records come from `substrate.topologies`, which orchestration may not import: the daemon passes in their names and paths until O-12 and E1 settle them.
- `orchestration/records/views.py`: `_io`, the topology graph, `RAW_PROJECTIONS`, `PROJECTIONS`. `to_builtins` is `msgspec.to_builtins` under a second name: each caller uses msgspec's, and it leaves `daemon/record_io.py`.
- `orchestration/opening/claude_code_transcript.py`: `daemon/sessions/continuation.py`, whole.

Left for the cards after the session move: `session_worktree_diff` (git rules), `bundles_index` (bundles), `daemon/sessions/attachments.py` and `daemon/sessions/catalog.py`, and the recent workspaces, which read the session list. Until then the first two sit in `daemon/runs/records.py` alone.

Orchestration imports public names of `substrate`, never `substrate_boundary`. Tests follow their code by the daemon plan's rows, to `tests/orchestration/`, without sprint numbers, where a test calls only moved code; the rest stay and follow the imports. No assertion is lost. A test that replaced `App.record_summary_cache` asks the owner instead.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 195. It lands after sprints 201 and 203, which edit some of the same callers.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for the files below, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.5, 1.6, 1.8, 3, O-28, O-32), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (the rows for `daemon/paths.py`, `record_io.py`, `runs/records.py`, `sessions/continuation.py`, DM9.3, DM20's table), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-hosts-workspace.md` (1.4, H-9)
- `daemon/paths.py`, `daemon/record_io.py`, `daemon/runs/records.py`, `daemon/runs/routes_records.py`, `daemon/workspace/target.py`, `daemon/workspace/listing.py`, `daemon/sessions/continuation.py`, `daemon/app_state.py`, and every module and test that imports them

## signal contract

### Emits

None new. These modules emit none; the routes that call them fire what they fire today.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- Every route that lists or shows a record answers the same bytes, and each refusal of a workspace path keeps its status and text.

## artifact contract

### Files created

- `orchestration/state_folders.py`, `orchestration/workspace/folder.py`, `orchestration/records/catalog.py`, `orchestration/records/views.py`, `orchestration/opening/claude_code_transcript.py`; the moved tests.

### Files modified

- `daemon/paths.py`, `daemon/record_io.py`, `daemon/runs/records.py`, `daemon/app_state.py`, their callers, `WORKING_AGREEMENT.md`. Deleted: `daemon/workspace/target.py`, `daemon/sessions/continuation.py`.

### Content assertions

- `git grep -nE 'sessions_dir_root|record_summary_(cache|lock)|workspace\.target|sessions\.continuation' -- '*.py'` prints nothing.
- `git grep -nE '(import|from) (daemon|substrate_boundary)' -- orchestration` prints nothing.
- `git grep -n 'def runs_dir\|def sessions_base' -- '*.py'` finds one of each.

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, the moved tests and the tests whose imports changed, with `-m "not realmodel"`, `npm run signals`, the five checkers, `check_complexity.py`, `check_dead_code.py`: 0.

## observation contract

- Against a served daemon with a temporary state folder holding the demonstration records: `GET /api/records`, every view of two records, `/api/resolve_child` and a `POST /api/session` with `continue_from`, before and after, answer the same bytes but for ids and times. Report the comparison.
- After a build, the gates `record_open_signals` and `workspace_files_signals`, each alone.
- No screen changes, so there is no screenshot.

## done criteria

The program's folders, its workspace rules and its record list live in `orchestration/`, each once, and the daemon calls them.

## notes

`runs_dir` and `sessions_base` are resolved at use because tests change `SUBSTRATE_HOME`; never bind them at import. A test that patches `daemon.paths` patches the new module.

## self-review checklist

- [x] Scope names one concept: the program's files on disk.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. The five modules share `state_folders` and their callers; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-files-and-records -b card/files-and-records modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/files-and-records.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/files-and-records/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. The moved functions were compared with the old text: no difference but imports, spelled-out names and the catalog object that now owns the summary cache. 109 daemon exchanges were the same before and after. 699 test functions before, 703 after; no assertion was dropped. Checks pass on the merged tree; golden master passes with its records unchanged.
