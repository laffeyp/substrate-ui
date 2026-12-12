---
id: 102
card: building blocks B6 with agent library A1
status: closed
pass_kind: functional
---

# Sprint 102 — building blocks B6 with agent library A1

## scope

The plan's row, verbatim:

> **B6. The model types leave the kernel; one card with agent library A1.** Move. B6 and A1 both write `kernel/event.py` and `kernel/protocols.py`, and either alone fails CI: B6 alone deletes `ModelUsage` before it has a home, A1 alone leaves two definitions. So they are one card, run and merged once, named B6; the agent-library plan's A1 text is this card's agent-library half, and its card-list row is a pointer that needs B6 and writes nothing. The card writes A1's targets (`agents/model_call.py`, `agents/token_count.py`, `agents/tokenizers/`, `models/models.py`'s imports) as well as the kernel side. `ModelUsage`, `ModelRequest`, `ModelResponse` (`event.py:419-471`), `Responder` (`protocols.py:49-65`) and `language/token_count.py` with `language/tokenizers/` go to the modules the agent-library plan names. Gate: C3, C2, agent library A1's gates (`tests/models/test_respond_to_adapters_396.py`, its check 2). The agent-library half: **A1. Fields: the model call leaves the kernel. One card with building blocks B6, run as B6.** `ModelRequest`, `ModelResponse`, `ModelUsage` (today in `kernel/event.py`, re-exported at `models.py:46`) and `Responder` (`kernel/protocols.py`, `models.py:41`) move to `agents/model_call.py` with `joined_prompt`. Move. B6 and A1 write the same `kernel/event.py` and `kernel/protocols.py` and neither passes CI alone, so they are one card, run and merged once as building blocks B6 (master stage 3); A1's card-list row is a pointer that needs B6 and writes nothing. This text is that card's agent-library half. `token_count.py` and `tokenizers/` move in the same commit (ruling 3). No kernel Event kind carries `ModelUsage`: a grep of `kernel/` finds it only in its own definition and `ModelResponse.usage` (`event.py:427–470`) and in `protocols.py:52`. The card's size is its importers outside the kernel (about 61 references), which change import path only. Gates: `tests/models/test_respond_to_adapters_396.py`, check 2.

This card does that and nothing else. The agent-library homes (`substrate/agents/model_call.py`, `agents/token_count.py`, `agents/tokenizers/`) are created by this card. Line numbers in the row date from the plan's full read; re-read each file before editing, and if the code contradicts the row, stop and report it.

Needs merged first: sprint 89 (B2 writes `kernel/event.py`) and sprint 91 (B4 writes `kernel/protocols.py`).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-model-types-out-of-kernel -b card/model-types-out-of-kernel modular-refactor`; work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-model-types-out-of-kernel`; `uv sync --extra dev` once. Push the branch; do not merge. Stage files by name. Never `--no-verify`, never bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run pytest tests/models/test_respond_to_adapters_396.py -q`; `uv run lint-imports`.

Also every test file that imports a module this card changes or creates, directly: `git grep -lE "(from|import) substrate\.<module path>" tests/` for each, run together with `uv run pytest <files> -q`. Report the list. Run C3 (the plan's model and program vocabulary grep) and `uv run ruff check --select E501` on this card's files only.

## the home registry (master plan section 9 item 4)

The card does not close until each module it creates or changes has a row: its path, the noun it carries, the one decision it hides, and the state it writes (principle 3). Report the rows in the signal report; the supervisor writes them into `substrate-ui/WORKING_AGREEMENT.md` when the card merges. A module that hides no decision and writes no state is reported as such.

## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does; write no new comments.
- Nothing is trimmed or wrapped to lower a count. A failing test is fixed, never skipped or marked. Stop within an hour.

## signal report

Each commit's hash; each command's exit code and last line; the registry rows.

## close

Closed 2026-12-11. substrate `5ff28d18`: `ModelUsage`, `ModelRequest`, `ModelResponse`, `Responder` and `joined_prompt` to `agents/model_call.py`; `token_count.py` and `tokenizers/` to `agents/`; `kernel/event.py` removed; 67 importers follow; `substrate.agents` joins the layers contract. substrate-ui `d9a7f5b9`: the boundary takes the three records from `agents.model_call`. The kernel holds no model type (check 2). `tool_loop/__init__.py` takes 1 import line (693 to 694). The card branches were merged locally, since the builder's branch push was refused. On the merged pair: `mypy --strict`, three import contracts, 514 model, kernel, command-line and boundary tests, and the size, name and private-import checks pass.
