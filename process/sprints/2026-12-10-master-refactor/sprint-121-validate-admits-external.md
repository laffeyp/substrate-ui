---
id: 121
card: substrate validate admits ExternalEvent kinds
status: pending
pass_kind: functional
---

# Sprint 121 — substrate validate admits ExternalEvent kinds

## scope

`substrate validate` exits 64 on the shipped `daily` and `session` topologies: its lint refuses Triggers on external kinds (`InterruptRequested`, `SessionEndRequested`, `Park`). After B10, an event put on a record from outside the topology is a building-block noun, `ExternalEvent`; a Trigger on such a kind is legal. Find the lint rule in the CLI's validate path, make it admit kinds the topology declares as external (read how the topology declares them; if it does not, report the shape you chose), write a test that fails first on a topology with a Trigger on an external kind, and keep the lint's other refusals.

## the tests to run

the new test; `uv run substrate validate --topology-module <module>:<attribute>` on all 18 bundled topologies, each exit 0 (the list from `substrate.topologies.names()`); every test file importing the validate module directly; `uv run mypy --strict src/substrate`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` (or `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` where the card is substrate-ui's): `git worktree add ../card-validate-admits-external -b card/validate-admits-external modular-refactor`; `uv sync --extra dev` for substrate; symlink `node_modules` to `../substrate-ui/node_modules` for substrate-ui. Push; do not merge; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution. Full-word names; a name another module imports has no leading underscore. Edit the home-registry rows in place. Stop within an hour.

## signal report

Each commit hash; each command's exit code and last line; the registry rows.
