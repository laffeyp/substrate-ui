---
id: 207
card: orchestration O-14 (records, language, workspace)
status: closed
pass_kind: functional
---

# Sprint 207 — records, language and git rules leave the session package

## scope

Cards orchestration O-14 (records, language, workspace) of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

What a session's record says, what its language measures and what its git rules are each leave the session package for the folder that names them. This is the part of O-14 that rests on nothing above it.

- `orchestration/session/record.py` becomes `orchestration/records/session_record.py`.
- `context_slice.py` becomes `records/context_slice.py`. The parse of a slice request, written once in `delegate.py` and again in `session_prompt_producer.py`, moves into it, is written once, and both call it. Report the two texts side by side first; if they differ in what they accept, stop that item and say how.
- `handoff.py` becomes `records/handoff_measure.py`.
- `language_lines.py`, `language_producer.py` and `language_view.py` become `orchestration/language/lines.py`, `producer.py` and `view.py`. An import inside a function moves to the top where no cycle is left.
- `workspace.py` becomes `orchestration/workspace/git_rules.py`, with `session_worktree_diff` from `daemon/runs/records.py`, which takes its folder from `orchestration/state_folders.py`. `make_detached_worktree` is public like the rest. Its description says what the module is, without where it came from.

`make_worktree` resets a branch that already exists. That is card O-24; leave it.

Tests follow: `tests/orchestration/language_view/` becomes `tests/orchestration/language/`. The daemon, `command_line/`, `server.py`, `language_child.py`, `scripts/gen_kinds.py` and `substrate_boundary.py` name the new modules.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 202. Sprints 205 and 206, being built, edit `orchestration/session/registry.py` and `bundles.py`.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for the files below, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.6, 1.7, 2, 3, O-14, O-23, O-24)
- `orchestration/session/record.py`, `context_slice.py`, `handoff.py`, `language_lines.py`, `language_producer.py`, `language_view.py`, `workspace.py`, `delegate.py`, `session_prompt_producer.py`, `daemon/runs/records.py`, `language_child.py`, `.importlinter`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- `GET /api/session/<id>/language`, the worktree diff route and `python -m command_line language` and `handoff` answer the same bytes for the same record.
- `web/vocabulary/*.gen.ts` are unchanged.

## artifact contract

### Files created

- `orchestration/records/{session_record,context_slice,handoff_measure}.py`, `orchestration/language/{lines,producer,view}.py`, `orchestration/workspace/git_rules.py`.

### Files modified

- Every importer, `WORKING_AGREEMENT.md`. The seven old modules are deleted.

### Content assertions

- `git grep -nE 'session[./](record|context_slice|handoff|language_lines|language_producer|language_view|workspace)\b' -- '*.py' '*.js' '*.sh' '*.ts'` prints nothing that names a module of this repository.
- A script compares every moved function, class and constant with the old text by syntax tree. Report every difference.
- `git grep -nE '(import|from) (daemon|substrate_boundary)' -- orchestration` prints nothing.

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, `npm run signals`, the checkers (`check_file_size`, `check_names`, `check_private_imports`, `check_gate_index`, `check_complexity`, `check_dead_code`), and the tests `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

- On one committed session record and one worktree, through a served daemon with a temporary state folder: the language route, the worktree diff route and the two command-line verbs, before and after. The bytes are equal.
- No screen changes, so there is no screenshot.

## done criteria

Records, language and git rules are in the folders that name them, and the slice request is parsed in one place.

## notes

A move, but for the one parse that was written twice.

## self-review checklist

- [x] Scope names one concept.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Modules move and their importers follow in the same commit; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-records-language-workspace -b card/records-language-workspace modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/records-language-workspace.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/records-language-workspace/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. Seven modules left the session package for orchestration/records/, language/ and workspace/. A syntax-tree comparison found every function unchanged. The request for a slice of a record, parsed in two places with the same rules, is parsed in one, parse_slice_request. Seven answers were compared before and after and are the same bytes: the language route computed in the process, in its child process and for an unknown session, the worktree diff route inside and outside the sessions folder, and the language and handoff verbs. Signal review: these are reads; they write no record event, and no tag changed. Checks pass on the merged tree.
