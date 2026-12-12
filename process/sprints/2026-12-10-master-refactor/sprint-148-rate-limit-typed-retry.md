---
id: 148
card: A15
status: closed
pass_kind: functional
---

# Sprint 148 — the rate limiter retries on the typed status, once

## scope

Row A15 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). A defect card: write the failing test first. Sprint 137 (A12) created `ProviderStatusError(status, retry_after, body)` in `agents/model_call.py`, raised by `agents/ollama/connection.py` for 429 and 503, and gave `agents/rate_limit.py` an `except ProviderStatusError` branch; the text-matched `RuntimeError` branch and the dead `httpx.HTTPStatusError` branch remain (disposition 5 item 7). After this card the limiter classifies an error one way only. Another builder deletes dead research code at the same time; the two share no file. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-rate-limit-typed-retry -b card/rate-limit-typed-retry modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/rate-limit-typed-retry.json`), branch `card/rate-limit-typed-retry-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/rate-limit-typed-retry/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. Commit `49463e40`: `agents/rate_limit.py` retries on `ProviderStatusError` alone, sleeping its `retry_after` or 1 s doubling to 60 s; the text-matched `RuntimeError` branch and the dead `httpx.HTTPStatusError` branch are gone, so the limiter classifies an error one way. Tests written first, red (4 failed) before the fix: a 429 in a 400 body, a 503 in a connection error and an `httpx.HTTPStatusError` each raise after one attempt; a 400 with "429" in its body through `RateLimitedResponder` over `OllamaResponder` makes one POST, not three. The three files that import `rate_limit` pass (32); `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. Ends disposition 5's interim state for `ProviderStatusError`. Checks pass on the merged tree.
