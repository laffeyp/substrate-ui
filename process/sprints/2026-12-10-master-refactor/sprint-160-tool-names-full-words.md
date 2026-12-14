---
id: 160
card: A18 (stage-4 half)
status: closed
pass_kind: functional
---

# Sprint 160 — one home for each tool name; the library's names in full words

## scope

Row A18 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). Stage 4's half of the row: the library's tool names live once, in `substrate/agents/tools/tool.py`; the program's names stay in `substrate/tools/tools.py` until stage 5 and are not written a second time anywhere in `substrate/agents/`; every full-word rename the row lists is made, with every caller in `src/`, `tests/`, `research/`, `examples/`, `scripts/` and substrate-ui (`substrate_boundary.py`, `tests/substrate_ui_boundary_names.py` and the boundary contract's counts) following; no old name is kept as an alias. `_extract_application_name` was already replaced by `run_name` (sprint 131); confirm and move on. The model-facing text "this session's background tasks" in `agents/tools/suite.py` names the program's concept inside the library: say what the tool lists without naming the session, and update the golden schema fixtures that pin it in the same commit. A name a committed record carries on the wire (`ToolCall.args` and similar) keeps its name. Plan check 6 is the gate: it prints nothing for `substrate/agents/` afterward. No other builder runs while you work. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-tool-names-full-words -b card/tool-names-full-words modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/tool-names-full-words.json`), branch `card/tool-names-full-words-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/tool-names-full-words/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink; a new line over 100 columns is fixed, never held. The close lists every test file run by path, not a count. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.

## close

Closed 2026-12-12. substrate merge `31f6f99c`, then the last constant in full (`TOOL_NAME_LIST_DIRECTORY`; the wire value stays `list_dir`) and the capability test's docstring without its old line numbers. substrate-ui `bab9286d`: `CommandLineResponder` in `substrate_boundary.py`, the daemon's drivers and three tests.

The tool schemas were written out from `618afb2f` and from the finished branch and compared: one line differs, the `bash_tasks` description ("this session's background tasks" is now "the background tasks bash has started"). `tests/agents/tool_loop/test_tool_loop_declared.py`, `tests/record/test_golden_master_18_360.py` (the calculator record replays unchanged) and `tests/agents/tools/`: 294 passed. `tests/agents/models/test_capability_protocols.py` passed.

`tests/fixtures/characterization/mcp_write_file.frames.json` was edited by hand to the new description and its token count.

The stage-end check of the breakdown against the code found two misses, fixed in substrate: the agency scorer still counted `a/main.py` then `b/main.py` as one file (A23's half of A21), and `research/scripts/assay_swebench_confirmatory.py` was 519 lines, now 471 (R6).
