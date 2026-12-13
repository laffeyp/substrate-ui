---
id: 214
card: orchestration O-14 (delegation, held runs)
status: closed
phase: 5
pass_kind: functional
---

# Sprint 214 — delegation and held runs leave the session package

## scope

Cards orchestration O-14 (delegation, held runs) of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

The last parts of O-14. A child session and a held run each leave the session package for the folder that names them.

First, the layer. `session/` sits below `session_runs/`, yet `session/config.py` and `session/topology.py` name `RunTable`. The topology calls one method of it, `drain_ended`. `session/config.py` gets a protocol with that one method, and both files name it.

**Delegation**, from `orchestration/session/delegate.py`:
- `orchestration/delegation/delegate_tool.py`: the `delegate` tool, its arguments, caps, standing session, fan-out, schema, and `prefix_context_slice`.
- `orchestration/delegation/child_session.py`: what a child inherits, its first turn, the failure classes, the cancel hook.
- `orchestration/runs/parent_links.py` takes `_ancestors` and `_tree_size`, as functions over the manifests they are given, like the two there.

**Held runs**, from `orchestration/session/runs/`:
- `orchestration/session_runs/run_table.py`: `HeldRun` and `RunTable`.
- `orchestration/session_runs/run_tool.py`: the `run` tool, with `started_next`, which `build.py` and `review.py` both use.
- `orchestration/session_runs/build.py` and `review.py`, with `review_styles/` beside them, read through `importlib.resources` and present in the packaged file list.
`orchestration/session/runs/` goes.

`composite_of`, the run table's owner key and `child_root` stay as they are until O-9. Tests follow their modules; one that finds files by folder follows the folder.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 211 (`SessionEndedMidTurn` moves to `turns/`) and 212 (both edit `session/topology.py`).

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for delegation and held runs, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.2, 1.8, 2, 3, O-9, O-14)
- `orchestration/session/delegate.py`, `orchestration/session/runs/`, `orchestration/session/config.py`, `topology.py`, `orchestration/runs/parent_links.py`, `daemon/sessions/build.py`, `daemon/app_state.py`, `electron-builder.config.js`, `.importlinter`
- `tests/orchestration/delegation/`, `tests/orchestration/session_runs/`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- The three tools, `delegate`, `build` and `review`, and the `run` tool, keep their names, schemas and answers.
- `TopologyRunStarted` and `TopologyRunEnded` keep their fields and their order.

## artifact contract

### Files created

- `orchestration/delegation/{delegate_tool,child_session}.py`, `orchestration/session_runs/{run_table,run_tool,build,review}.py`, `orchestration/session_runs/review_styles/`.

### Files modified

- `orchestration/runs/parent_links.py`, `orchestration/session/config.py`, `topology.py`, every importer, `WORKING_AGREEMENT.md`. Deleted: `orchestration/session/delegate.py`, `orchestration/session/runs/`.

### Content assertions

- `git grep -nP 'session[./](delegate|runs)\b' -- '*.py' '*.js'` prints nothing.
- `git grep -nE 'session_runs|delegation' -- orchestration/session` prints nothing.
- A script compares every moved function, class and constant with the old text by syntax tree. Report every difference.
- The four review-style files have the hashes they had, and the packaged file list holds each.

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, `npm run signals`, the checkers (`check_file_size`, `check_names`, `check_private_imports`, `check_gate_index`, `check_complexity`, `check_dead_code`), and the tests `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

- Through a served daemon with a temporary state folder and a scripted deterministic driver, before and after: a turn that delegates to a new child, one that delegates to a standing one, a build run and a review run, each listed, stopped or read to its end. Statuses, bodies and the kinds in each record are the same but for ids, times, paths and commit hashes.
- The gates `delegate_pane` and `tool_delegate_many` exit 0, each alone, after `npm run build`.
- No screen changes, so there is no screenshot.

## done criteria

Delegation and held runs each have their folder, and nothing in `session/` names either.

## notes

A move, but for the protocol in `session/config.py`.

## self-review checklist

- [x] Scope names the last two groups of one move.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Four files give seven and their importers follow; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-delegation-and-held-runs -b card/delegation-and-held-runs modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/delegation-and-held-runs.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/delegation-and-held-runs/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. delegate is orchestration/delegation/: the tool, and the child session it starts. Held runs are orchestration/session_runs/: the run table, the run tool, build and review, with the four review styles byte for byte. The ancestors of a session and the size of its tree are functions over manifests in runs/parent_links.py. SessionConfig names a protocol with the one method the topology calls, so session/ imports nothing above it. 34 of 44 moved definitions are the same syntax tree; the other 10 differ by a rename, by the manifests as argument, or by the package that holds the styles. Nine scenarios of delegate, build, review and the run tool through a served daemon gave the same answers and records before and after. delegate_pane passes. tool_delegate_many was not run: it needs a real model, and runs at the end of the stage. Rubber Duck Pass: delegate writes UserMessage, ToolCall, ToolResult, Returned; a held run writes TopologyRunStarted between the call and its result, and TopologyRunEnded at the next turn. A delegate child has no kind of its own for start or end in the parent, only the call and its result. TranscriptCompacted is written at the second turn, before and after this card, and the line is true, not a defect (sprint 225): the deterministic driver's window is 4,096 tokens and a session's opening prompt alone is about 5,900, so the second turn drops the first from the history the model reads. Checks pass on the merged tree.
