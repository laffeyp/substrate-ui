---
id: 146
card: defect, direction review 5 item 2
status: closed
pass_kind: functional
---

# Sprint 146 — the delegate live-model test passes every time

## scope

`substrate/tests/topologies/tool_loop/test_realmodel_tool_spawn.py::test_delegate_child_returns_and_parent_quotes_it` failed in 2 of 7 runs in sprint 140 and fails on the tree before sprint 141; the model hit the test's 220-token cap and returned an empty answer. A failing test is fixed, never listed as known failing. Diagnose from the code, not by bisecting: read the test, the delegate tool (`substrate/src/substrate/tools/delegate.py` or wherever `git grep -n "def delegate\|delegate_tool"` finds it today), the model step it drives (`src/substrate/agents/tool_loop/model_step.py`) and the prompt it sends. Name the cause in one sentence with file and line, then fix it where the cause is: the cap, the prompt, the parse, or the code. A cap raised only to make the test pass is not a fix unless the cause is that the cap is below what the task needs, shown by the token counts the record holds. The same holds for `substrate/tests/topologies/tool_loop/test_realmodel_tool_comprehension.py::test_list_records_read_back_by_model`, which hit Ollama's 200-token cap in 2 of 6 runs in sprint 144; check whether the two share one cause. Then run each test ten times in a row; each passes ten of ten.

## where to work

From `/substrate`... use `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-delegate-test-fix -b card/delegate-test-fix modular-refactor`; `uv sync --extra dev`. It needs a live local Ollama model, as the test does. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/delegate-test-fix/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments. Stop within an hour. Leave no background job running.

## the tests to run

The two tests above, ten runs each; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`. Nothing else; never the full suite.

## signal report

The cause, with file and line; the commit hash; the ten-run result; each command's exit code and last line.

## close

Closed 2026-12-11. Commit `0ef501ef`. Cause: both tests run `session/topology.py`'s model step with an `OllamaResponder` capped at 200 (`test_realmodel_tool_comprehension.py:75`) and 220 tokens (`test_realmodel_tool_spawn.py:57`); a prompt that invites the model to quote long temporary paths can pass the cap, `agents/ollama/responder.py:154` raises on `done_reason` "length", and the turn ends with no reply. Shown for the listing test (6 of 10 failed; a failed run's prompt replayed uncapped gave a 212-token reply); inferred for the delegate test, which passed 13 of 13 before the change. Fix: each prompt asks for one short sentence; the caps are unchanged. The listing reply fell from 126-138 tokens to 9. After the fix each test passed 10 of 10. `mypy --strict`, three import contracts and ruff pass. Checks pass on the merged tree.
