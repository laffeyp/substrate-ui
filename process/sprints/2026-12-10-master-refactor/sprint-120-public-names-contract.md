---
id: 120
card: substrate-ui imports substrate's public names only (a contract)
status: closed
pass_kind: functional
---

# Sprint 120 — substrate-ui imports substrate's public names only (a contract)

## scope

Master plan section 7: substrate-ui imports substrate through public names only. Nothing checks it. Add to substrate-ui's `.importlinter` a forbidden contract: no substrate-ui module imports `substrate.kernel`, `substrate.record_views` or any `substrate.*` name starting `_`, except `substrate_boundary.py`, which is held by an `ignore_imports` list naming each of its current internal imports (orchestration O-16 deletes the module and the list). If another module already breaks the rule, list it in the same `ignore_imports` and report it. This is a substrate-ui card.

## the tests to run

`uv run --project ../substrate lint-imports` from the substrate-ui worktree (or the command `.importlinter` is run with in its hooks); the substrate-ui pre-commit hooks.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` (or `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` where the card is substrate-ui's): `git worktree add ../card-public-names-contract -b card/public-names-contract modular-refactor`; `uv sync --extra dev` for substrate; symlink `node_modules` to `../substrate-ui/node_modules` for substrate-ui. Push; do not merge; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution. Full-word names; a name another module imports has no leading underscore. Edit the home-registry rows in place. Stop within an hour.

## signal report

Each commit hash; each command's exit code and last line; the registry rows.

## close

Closed 2026-12-11. Commit `605d0176`: `.importlinter` gains the contract `public-names-only`: `daemon/`, `scripts/`, `tests/` and `harness/` import no `substrate.kernel`, `substrate.record_views` or underscore-named substrate module (`substrate.cli._common`, `substrate.cli._daemon`, `substrate.topologies._shared`, listed because import-linter takes no partial wildcards). A planted forbidden import in each of the four folders broke it; restored, it passes (3 kept). Limit: import-linter maps packages only, so top-level modules (`server.py`, `substrate_boundary.py`) are outside it; by hand, `substrate_boundary.py` is the only file importing substrate directly. Underscore names inside public modules stay with `check_private_imports.py`. Checks pass on the merged tree.
