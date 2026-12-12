---
id: 111
card: building blocks B14
status: closed
pass_kind: functional
---

# Sprint 111 — building blocks B14: record.py into record_views/

## scope

The plan's row, verbatim:

> **B14. `record.py` into `record_views/`.** Move; the `attach` re-export (80) and the method binding (1017-1024) are deleted. Gate: `substrate inspect`, `narrate` and `replay --diff` on the committed records print identical stdout before and after.

The mapping row (building-blocks plan, section 2):

| `substrate/src/substrate/record.py` | `record_views/graph.py` (94-348), `record_views/provenance.py` (397-468 with `Divergence`/`FrameDiff` left out), `record_views/divergence.py` (359-395, 471-777), `record_views/narration.py` (787-1007) | move, card B14. 1,056 lines. The `attach` re-export (80) and the method binding onto `Record` (1017-1024) are deleted: no caller outside `record.py` uses either (grep). |

This card does that and nothing else. Re-read `src/substrate/record.py` in full first; if the code contradicts the row, stop and report it. Names moved into a module that another module imports drop their leading underscore. Every importer follows in the same commit, including substrate-ui's `substrate_boundary.py`, in a branch of its own.

## where to work

substrate: from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-record-views -b card/record-views modular-refactor`; `uv sync --extra dev`.
substrate-ui: from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `git worktree add ../card-boundary-follows-record-views -b card/boundary-follows-record-views modular-refactor`; symlink `node_modules` to `../substrate-ui/node_modules`; commit with `PYTHONPATH` pointing at the substrate branch's `src`, because its hook runs against `../substrate`.
Push both; merge neither. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the tests to run

- Before and after: `uv run substrate inspect`, `uv run substrate narrate` and `uv run substrate replay --diff` on three committed records (pick from `git ls-files '*ci_mode.record'`); stdout identical. Report a hash of each.
- Every test file that imports a module this card changes or creates, directly (`git grep -lE "(from|import) substrate\.(record|record_views)" tests/`), with `uv run pytest <files> -q`; `uv run pytest tests/test_substrate_ui_boundary_contract.py -q`, keeping its path count equal to the boundary list.
- `uv run lint-imports`; `uv run mypy --strict src/substrate`.
- substrate-ui: `uv run --project ../card-record-views python -c "import substrate_boundary"` exits 0.

## the home registry (master plan section 9 item 4)

Report a row per module under `record_views/`: path, noun, the one decision it hides, the state it writes.

## the rules

- A move moves code verbatim; callers follow in the same commit. Moved code keeps comments that state what it does; write no new comments. Full-word names.
- Nothing is trimmed or wrapped to lower a count. A file that is over its size baseline after the move is reported, not squeezed. Stop within an hour.

## signal report

Both commit hashes; each command's exit code and last line; the registry rows.

## close

Closed 2026-12-11. substrate `b15bffd7` with renames (`ref`, `env`, `env_a`, `env_b` spelled out): `record.py` became `record_views/` (graph, provenance, divergence, narration); the `attach` re-export and the method bindings are gone; 38 importers repointed. substrate-ui `1224a2a1`: `substrate_boundary.py` imports from `record_views`. `inspect`, `narrate` and `replay --diff` printed identical output on three committed records (30 runs). `substrate_tools.py` takes 2 more import lines (927 to 929), allowed by the Architect: one or two lines from a move are fine. On the merged pair, `mypy --strict`, the import contracts, the record, command-line and boundary tests, and the size, name and private-import checks pass.
