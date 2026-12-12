---
id: 137
card: A12
status: closed
pass_kind: functional
---

# Sprint 137 — one Ollama connection

## scope

Row A12 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). A4 already moved the connection code to `agents/ollama/connection.py`, with `OllamaResponder` keeping thin delegates; this row finishes the job. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-ollama-one-connection -b card/ollama-one-connection modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/ollama-one-connection.json`), branch `card/ollama-one-connection-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/ollama-one-connection/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.

## close

Closed 2026-12-11. Commit `50714275`: `agents/ollama/connection.py` holds one retry policy for `post_chat` and `stream_chat` (backoff 1, 2, 4 s on connection errors and 5xx other than 503; 429 and 503 raise `ProviderStatusError` at once with `Retry-After`; other 4xx raise at once; no retry after the first stream chunk) and one `/api/show` read, `show_model`. `post_chat_async`, the sync `post_chat` and the responder's `_chat` are gone. `ProviderStatusError` and `parse_retry_after` live in `agents/model_call.py` (the type ahead of A15, which still removes the text-matched branch); `rate_limit.py` retries on its `retry_after`. 14 new tests in `tests/models/test_ollama_connection.py`; `tests/models` and the importing files pass (176, 40 of them against a live model); `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. Checks pass on the merged tree.
