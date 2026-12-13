---
id: 197
card: agent-library A24
status: closed
pass_kind: functional
---

# Sprint 197 — the program's six tools leave substrate for orchestration/tools/

## scope

Cards agent-library A24 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Both repositories change. Today's source is `substrate/src/substrate/topologies/tool_loop/substrate_tools.py`. `run_topology` and `run_topology_poll`, with `DaemonClient`, their argument types and schemas, go to `orchestration/tools/run_topology.py`; `list_records`, `list_topologies`, `list_applications` and `list_sessions` go to `orchestration/tools/listings.py` (orchestration plan, section 1.8). The six `TOOL_NAME_*` constants for these tools leave `substrate/tools/tools.py` for the module that owns each tool; `TOOL_NAMES` and `TOOLKIT_TOOL_NAMES` go if nothing reads them. The constants for `delegate`, `run`, `review` and `build` and the launch variables stay where they are: the session package still reads them. Then delete `substrate/topologies/tool_loop/` with its `ignore_imports` rows in substrate's `pyproject.toml`.

Two imports may not survive the move. `list_topologies` reads `substrate.topologies`: it takes the list of names as an argument instead, and `daemon/sessions/build.py` passes what it returns today, so its answer does not change in this card (O-33 makes it the applications). `list_sessions` reads `SessionStatus` from `substrate.session.registry`: that one import stays, as one named `ignore_imports` row in `.importlinter` that orchestration O-35 removes. `daemon/sessions/build.py` imports the makers from `orchestration.tools`, and their names leave `substrate_boundary.py`. Correct the `list_records` description where it says it reads `payload.topology`; the code reads the run's name.

Tests move to `tests/orchestration/tools/`, without sprint numbers: `test_substrate_tools_run_topology_226.py`, `test_substrate_tools_list_228.py`, `test_tool_args_substrate_tools_436.py` with its fixture `tests/fixtures/tool_args/substrate_tools.json`, the `list_records` cases of `test_count_arguments.py`, and `test_realmodel_tool_comprehension.py`. `test_realmodel_tool_spawn.py` uses these tools too: it goes, with the other sandboxed real-model files that share `tests/support/_sandbox.py` and that module, to the homes substrate tests part 2 names. A test helper that only moved tests use moves with them to `tests/orchestration/support/`; one that substrate's tests still use is taken from `substrate.agents.testing` if it is public there, and otherwise reported, never copied. No test may touch the real `~/.substrate`: if these tests relied on substrate's `tests/conftest.py` for a temporary state folder and the escape guard, give `tests/orchestration/conftest.py` the same, as substrate tests 1-P2 describes.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 195 (`orchestration/` and its import contracts).

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (its registry and sprint-card rules)
- `web/vocabulary/signals/versions/current.json`
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (A24, sections 3 and 5), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.8, 3, 5.1, O-33, O-35), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (P2), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (the moved tests' rows)
- `substrate/src/substrate/topologies/tool_loop/substrate_tools.py`, `substrate/src/substrate/tools/tools.py`, `daemon/sessions/build.py`, `substrate_boundary.py`, `.importlinter`

## signal contract

### Emits

No new tag. The tools emit none themselves; a run they start through the daemon fires the tags it fires today.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary file is not modified; `npm run signals` passes.
- The record kinds `ToolCall` and `ToolResult` carry the same tool names, arguments and outputs.

## artifact contract

### Files created

- `orchestration/tools/run_topology.py`, `orchestration/tools/listings.py`, `tests/orchestration/conftest.py`, the moved tests under `tests/orchestration/`.

### Files modified

- `daemon/sessions/build.py`, `substrate_boundary.py`, `.importlinter`, `WORKING_AGREEMENT.md`; in substrate, `tools/`, `pyproject.toml`, `__init__.py`, `docs/api.md`, `agents/testing/tool_arguments.py`.

### Content assertions

- `git ls-files src/substrate/topologies/tool_loop` in substrate prints nothing.
- `git grep -n substrate_tools -- '*.py'` finds no import in either repository.
- `.importlinter` has one `ignore_imports` row for orchestration, the one for `SessionStatus`.

### Command exit codes

- `lint-imports` in both repositories, `mypy` in both, the moved tests, substrate's `tests/test_public_api.py`, `check_file_size.py`, `check_names.py`, `check_private_imports.py`: 0.

## observation contract

- A session opened through the served daemon offers the model the same tool names and schemas as before: `tests/test_session_tool_suite_composition_228.py`.
- Each of the six tools, run with a recorded argument list, gives the output pinned in `substrate_tools.json`.
- No screen changes, so there is no screenshot.

## done criteria

The six tools live in `orchestration/tools/`, the model sees no difference, and substrate holds none of them.

## notes

This card was sent out without these sections, which were added on 2026-12-12 while it was being built.

## self-review checklist

- [x] Scope names one concept.
- [x] `context_files` lists what must be read.
- [x] Emits names only tags in `web/vocabulary/signals/versions/current.json`.
- [x] Every content assertion is a command or a grep.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. A whole-module move cannot be split without a broken commit; logged in `WORKING_AGREEMENT.md` under hard rule 6.

## where to work

Two worktrees side by side, so that `../substrate` resolves to the card's own copy: `mkdir /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-program-tools`; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-program-tools/substrate -b card/program-tools modular-refactor` and `uv sync --extra dev` there; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `git worktree add ../card-program-tools/substrate-ui -b card/program-tools modular-refactor` and `ln -s /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/node_modules node_modules` there. Quote these paths: the folder name has a space. Push both branches. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/program-tools.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/program-tools/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit:coverage` (the specs and the coverage floor GitHub enforces; add specs if it falls under, never lower it); `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. In substrate: `uv run ruff check .`, `uv run ruff format --check .`, `uv run lint-imports`, `uv run mypy` as its CI runs it, and the test files that import a changed module. In substrate-ui: `uv run --project ../substrate lint-imports`, `mypy server.py daemon orchestration`, the moved tests and the tests that import a changed module. Moved tests: the same test ids, or a named map from old to new. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. Merged substrate `ab813d81`, `1f8e5670` and substrate-ui `50c81d77`, `7b272f43`, `4bbf3c6b`, `1d01aaa9`. The six tools are in `orchestration/tools/`; `topologies/tool_loop/` is deleted; `RunStatus`, `run_name` and `terminal_output` are public. All 233 moved test ids match. The escape guard watches the real home and the temporary one. Signal review: one `run_topology` turn through a served daemon writes `SESSION_CREATED` then `TURN_ACCEPTED`, and the same session record, on the old tree and the new. Deferred: the daemon writes no tag when a one-shot run starts or finishes, only `RUN_FAULTED` on failure. The live-model tests passed before the last merge and were not rerun after it. For O-35: six real-model test files build `SessionConfig` directly until `session_build` moves, and `substrate`s 30 s test limit has no counterpart in substrate-ui. Checks pass on the merged tree.
