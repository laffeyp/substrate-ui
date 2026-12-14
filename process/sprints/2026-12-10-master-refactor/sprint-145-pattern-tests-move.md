---
id: 145
card: substrate tests 2-R1
status: closed
pass_kind: functional
---

# Sprint 145 — the pattern tests follow their code to tests/agents/patterns

## scope

Row R1 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). This is substrate tests 2-R1 (the row is `**R1. Patterns tests (ruling 1).**` in the part-2 plan). E5 (sprint 143) moved `best_of_n`, `code_review` and `coding_flow` to `src/substrate/agents/patterns/`; their tests stay under `tests/topologies/` today. Move the files the row names to `tests/agents/patterns/` by `git mv`, with the test support modules they alone use. Another builder works on `topologies/tool_loop/` and `examples/tool_loop/` at the same time; leave `tests/topologies/tool_loop/` files other than the one the row names alone if that builder's card touches them, and say so. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-pattern-tests-move -b card/pattern-tests-move modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/pattern-tests-move.json`), branch `card/pattern-tests-move-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/pattern-tests-move/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. substrate `2b1c88c8`, `c02ec9e3`; substrate-ui `18f59e77`, `dbf2b738`: nine pattern test files in `tests/agents/patterns/`, five moved whole and four split from files whose other halves stay; the helpers both halves use live once, in `tests/support/model_call_stubs.py`, `tests/support/python_home.py` and one `released` fixture in `tests/conftest.py`. No assertion changed. 39 tests in the moved and staying files pass on the merged tree; `smallest_test_set.ts` picks nothing; `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. Open until R2: `tests/agents/patterns/test_code_review_declared.py` imports the private `_code_review` factory, because no public name builds the committed code-review record yet.
