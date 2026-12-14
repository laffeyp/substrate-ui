---
id: 131
card: agent library A9
status: closed
pass_kind: functional
---

# Sprint 131 — agent library A9

## scope

The plan's row, verbatim:

> **A9. `inspect_record` to `tools/record_tools.py`; the two record extractors to `substrate.record_views.summary`.** Move. `_estimate_tokens` (`substrate_tools.py:356–361`) imports `language.token_count.count_tokens` at call time; after A1 it imports `agents.token_count` at the top of the module (ruling 3), and the upward import is gone. The extractors land after the building blocks split `record.py` (1,024 lines today, card B14) as `record_views/summary.py` (`run_name`, `terminal_output`), a View over a record that both this library and orchestration's `tools/` read; it imports kernel public names only (`read_record`, `read_first_envelope`). Gates: `test_substrate_tools_inspect_record_227.py`, check 1.

This card does that and nothing else. Stage 3 has merged (the kernel split and closed, `record_views/`, `agents/model_call.py`, the public API in `substrate/__init__.py`); line numbers in the row date from before it, so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## the tests to run

The gates the row names, and the test files of the code this card changes: the ones that import a changed module directly. Name them in the signal report. Run no other test. Never run the full suite or every gate; that happens once, at the stage's end. Also `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-inspect-record-tool -b card/inspect-record-tool modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`), make `card/inspect-record-tool-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Write logs and lists to `/private/tmp/claude-501/s/562307510800/scratchpad/inspect-record-tool/`, a folder of this card's own. Push both; merge neither; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add rows only for new modules; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports has no leading underscore. One or two import lines added to an already-oversized file are fine; anything more is reported, not squeezed. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour. No background job left running when you finish.

## signal report

Each commit hash; each command's exit code and last line; the test files run; the registry rows.

## close

Closed 2026-12-11. substrate `756ee9f5`, substrate-ui `af468b09`: `make_inspect_record` and its schema, cap, filters and cursor move to `agents/tools/record_tools.py`; `run_name` and `terminal_output` to `record_views/summary.py`; `count_tokens` comes from `agents/token_count.py`. `positive_int` and `require_argument` move to `agents/tools/tool.py`, because `inspect_record` needs them and `substrate.tools` sits above `substrate.agents`. `substrate_tools.py` falls from 926 to 484 lines and leaves the size baseline. 488 tests in the importing files pass; `mypy --strict`, three import contracts, ruff and the size, name and private-import checks pass on the merged pair. The merge also deleted `process/WORKING_AGREEMENT.md-e`, a stray backup the A2 merge committed.
