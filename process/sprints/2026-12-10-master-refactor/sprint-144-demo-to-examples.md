---
id: 144
card: A8
status: closed
pass_kind: functional
---

# Sprint 144 — the calculator demo moves to examples

## scope

Row A8 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). A10 (sprint 142) split the loop into `agents/tool_loop/{model_step,tool_runner,topology}.py` and left two things for this row: the demo policies (`script`, `walkthrough`, the add/mul branch) inside `model_step`, and a second `tool_loop_topology` in `topologies/tool_loop/__init__.py` that supplies `CALCULATOR` as default tools. After this card the name `tool_loop_topology` exists once, in `agents/tool_loop/topology.py`, and every caller passes its model step and tools. Nothing in `src/substrate` imports `examples` (plan section 7); the examples' own tests do. `full_suite` and `FULL_SUITE` in `tools/tools.py` stay for A7. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-demo-to-examples -b card/demo-to-examples modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/demo-to-examples.json`), branch `card/demo-to-examples-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/demo-to-examples/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. substrate `56588f99`, `fcc615b1`, `05333a82`, `96f9b3db`; substrate-ui `1d11bd2f`, `60616a8a`, `038f108e`. The calculator (`Add`, `Mul`, `CALCULATOR`, the script and walkthrough policies) lives once, in `examples/tool_loop/calculator.py`, with its committed record. `tool_loop_topology` exists once, in `agents/tool_loop/topology.py`, and takes its model step and tools; `agents/tool_loop/model_step.py` is the real-model path only. `session/ci.py`'s topology takes its tools, so `session` and `daily` leave the bundled registry until stage 5; substrate-ui's demo records drive the library's `model_step` with scripted calls and need no calculator. The first build kept two more calculators and raised `test_tool_loop_topology.py`'s size baseline by 21 lines; both were sent back, and the file ends at 723, under its 725. No committed record's bytes changed; the golden master and 387 replay at zero divergences. On the merge `test_record_read_model_457` reads `examples/*/records` too. The gates, the record-counting tests and the pattern tests pass (217); `smallest_test_set.ts` runs `test_server_session_patch_tools.py` (4 passed); `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass on the merged pair. Nothing regenerates the calculator record until E1 rewrites `gen_topology_records.py`.
