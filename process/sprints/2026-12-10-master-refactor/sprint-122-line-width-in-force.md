---
id: 122
card: the line-width contract in force (master plan section 7)
status: closed
pass_kind: functional
---

# Sprint 122 — ruff E501 at 100 columns, in force in substrate

## scope

Master plan section 7 and stage 1 promise ruff `E501` at 100 columns. substrate's `pyproject.toml` sets `line-length = 100` but its `extend-select` (`["BLE", "S"]`) leaves E501 off, so lines of 136-140 characters pass. Add `E` 501 to the selected rules. Ruff has no baseline file, so every file that has lines over 100 today goes into `[tool.ruff.lint.per-file-ignores]` with `"E501"`, one line per file, generated from `uv run ruff check --select E501 --output-format concise`; the list may only shrink, the way the size baselines do. Fix nothing by wrapping; this card only puts the rule in force for every file not listed. Check substrate-ui's own ruff config the same way and do the same there if E501 is off (a separate branch).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-line-width -b card/line-width modular-refactor`; `uv sync --extra dev`. For substrate-ui, if needed: `card/line-width-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `node_modules` symlinked. Push; do not merge. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution. Stop within an hour.

## the tests to run

`uv run ruff check .` exits 0; a planted 101-character line in an unlisted file fails it (then removed); `uv run lint-imports`. Nothing else.

## signal report

The commit hash(es); each command's exit code and last line; the count of listed files.

## close

Closed 2026-12-11, recorded late. Merged in stage 3 as substrate `1bb84343` (`card/line-width`): ruff selects E501 at 100 columns, with the files then over it listed in `per-file-ignores` (`3e6f668a`). Sprint 136 added the check that the list only shrinks.
