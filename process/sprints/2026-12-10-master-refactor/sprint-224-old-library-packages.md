---
id: 224
card: agent library A5, A18 (the program's tool names) and A25; substrate tests 2-M1
status: closed
phase: 5
pass_kind: functional
---

# Sprint 224 — the last of the old library packages go

## scope

Cards agent library A5 and A25 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

`substrate/models/` and `substrate/tools/` are what is left of the packages the agent library replaced. What they still hold is the program's, or has a home already.

- `SUBSTRATE_MCP_SERVER` to `orchestration/vocabulary/kinds.py` and `calls_substrate_mcp` to `orchestration/mcp_channel.py` (A5). `mcp_channel.py` has `MCP_SERVER_NAME`, which is the same name under another: one stays.
- A name nothing reads is deleted, not moved: check `DriverFamily` first.
- `DriverFamily` and `DriverParamKey` name this program's driver settings: to `orchestration/drivers/`, in the module that reads them.
- `substrate.tools`: the tool names and the launch variables. Read what is there and who reads it. A library tool's name belongs with the library's tools (`substrate.agents.tools`); a program tool's name (`delegate`, `build`, `review`, `run`, the listings) belongs to the program. One name is in one place. The program's tool names and `SUBSTRATE_LAUNCH_VARS` are closed name sets that modules of several layers read: `orchestration/vocabulary/kinds.py`. Substrate's own tests pass the launch variables only as an example of names to leave out of a shell: they take a set of their own, written once in `tests/support/`.
- The two packages are deleted (A25), with `substrate/topologies/tool_loop/` if any of it is left, and what names them in substrate's layers, its public API list, its documents and `tests/substrate_ui_boundary_names.py`.

- The last of substrate tests 2-M1: `substrate/tests/topologies/tool_loop/test_python_home.py` is the only test left under `tests/topologies/`. It tests `substrate.cli.interpreter`, so it goes to `substrate/tests/command_line/`, beside the other tests of the command line, and the empty folder goes with it. Building blocks B17 takes the module and its tests to substrate-ui in stage 6.

A string a model reads or a record holds does not change.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 210, 217 and 219, landed. Sprint 221, whose session opening is committed: this card branches from `card/session-opening` at `223d7d46`, merges `modular-refactor` when 221 lands, and lands after it.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` in both repositories (registry rows for the names this card moves, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (A5, A25, section 3's checks), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.1, 1.5, 1.6)
- `../substrate/src/substrate/models/`, `../substrate/src/substrate/tools/` or `tools.py`, `../substrate/src/substrate/agents/tools/tool.py`, `../substrate/pyproject.toml`, `../substrate/docs/api.md`, `../substrate/tests/test_public_api.py`, `../substrate/tests/substrate_ui_boundary_names.py`
- every file `git grep -lP 'substrate\.(models|tools)\b'` lists in both repositories, outside `process/` and `_deprecated/`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- Each tool's name, description and schema is the same text.

## artifact contract

### Files deleted

- `substrate/src/substrate/models/`, `substrate/src/substrate/tools/` (or `tools.py`). No shim.

### Files modified

- Their importers in both repositories, substrate's layers contract and API list, the registry rows in both.

### Content assertions

- `git grep -nP 'substrate\.(models|tools)\b|substrate import (models|tools)\b' -- '*.py' '*.toml' '*.ini' .importlinter ':(exclude)_deprecated' ':(exclude)process'` prints nothing in either repository but `harness/fixtures/`.
- Every constant's value is the same string: a script compares the old modules with the new homes.
- `unzip -l` of a built wheel lists neither package.

### Command exit codes

- In both repositories `lint-imports`, ruff, mypy; `tests/test_public_api.py`; the six checkers; `npm run signals`; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

Through a served daemon with a temporary state folder and stand-in command-line drivers, before and after:
- the tool list of a session's first turn, a turn with one MCP call, the MCP flags and config file each command-line driver is given, and a `PATCH` of each driver setting with a good and a refused value.
- They are equal but for ids and times.

## done criteria

The library names nothing of this program's drivers or channel, and no package of the old layout is left.

## notes

Other builders share the main `substrate` checkout: this lands when no other card imports the old names.

## self-review checklist

- [x] Scope names one concept, the last names of the old packages.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Names move and their importers follow; logged under hard rule 6.

## where to work

Two worktrees side by side, so that `../substrate` resolves to the card's own copy: `mkdir /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-old-library-packages`; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-old-library-packages/substrate -b card/old-library-packages modular-refactor` and `uv sync --extra dev` there; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `git worktree add ../card-old-library-packages/substrate-ui -b card/old-library-packages 223d7d46` and `ln -s /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/node_modules node_modules` there. Quote these paths: the folder name has a space. Push both branches. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/old-library-packages.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/old-library-packages/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. substrate.models and substrate.tools are deleted, and the library names nothing of this program's drivers or channel. The tool names delegate, build, review and run, SUBSTRATE_MCP_SERVER and SUBSTRATE_LAUNCH_VARS are in orchestration/vocabulary/kinds.py; calls_substrate_mcp in orchestration/mcp_channel.py; DriverParamKey in orchestration/drivers/responders.py, its NUM_CTX now CONTEXT_LENGTH with the same value. DriverFamily, MCP_SERVER_NAME and three aliases of tool names had no use of their own and are deleted. test_python_home.py is in tests/command_line/ and tests/topologies/ is gone. Substrate's tests take two names of their own for what a shell leaves out.

Nothing to do, though the card asked: tests/substrate_ui_boundary_names.py and substrate/topologies/tool_loop/ were already gone, and docs/api.md and the public API test name neither package.

Signal contract: no new tag; npm run signals passes at 0.86. Artifact contract: each constant and each key equals the old one, compared by script; the card's search prints nothing in either repository; the wheel lists neither package; lint-imports 6 kept in substrate-ui and 5 in substrate; ruff, mypy and the checkers pass; the names baseline loses two entries. Picked tests: 653 passed and 9 skipped in substrate-ui, 278 passed in substrate. Observation contract, through a served daemon with stand-in command-line drivers: first turns, a turn with one MCP call for each driver, the MCP flags and config files, and 17 PATCHes of driver settings, 8 good and 9 refused, are equal before and after but for ids, times, the checkout's path, ten token totals and one generated text; two runs of the unchanged code differ in those totals and that text too.

Rubber Duck Pass over a session with one MCP call: RunStarted, SessionStarted, seven PromptFragments, UserMessage, PromptComposed, ModelReply, four LanguageProfiles, Returned, TerminationMatched; the second turn adds ToolCall with origin mcp and its ToolResult. No missing pair, no order broken, no observation. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (bebafe52) and passed.
