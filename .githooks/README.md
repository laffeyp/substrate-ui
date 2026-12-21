# .githooks/

Repo-local git hooks. Git ignores this directory by default; a fresh clone points at it once:

```
git config core.hooksPath .githooks
```

Per-clone (git tracks the setting in `.git/config`, not in the tree).

## What runs

`pre-commit` runs `uvx pre-commit@4.7.0 run` on the staged files. The list of checks lives in `.pre-commit-config.yaml` (seven `repo: local` hooks, run in this order):

1. `typecheck` — `npm run typecheck` (`tsc --noEmit`).
2. `signals` — `npm run signals`: every `emit(...)` names a tag in `src/renderer/vocabulary/signals/versions/current.json`.
3. `status-literals` — `../substrate/scripts/check_status_literals.sh` on `*.py`, `scripts/`, `src/renderer/`: fails on a status compared against a bare string literal, and fails naming the script when the kernel checkout is missing.
4. `eslint` — `npm run lint` (`eslint src/ harness/ scripts/`).
5. `ruff-check` — `uv run --project . ruff check` on the staged Python files.
6. `ruff-format` — `uv run --project . ruff format --check` on the staged Python files.
7. `gen-kinds` — `uv run --project . python scripts/generate/gen_kinds.py --check`: the generated kernel names are current.

`pre-merge-commit` runs that same `pre-commit` hook before git records a merge commit (git runs it, not `pre-commit`, for a merge).

Any hook fails, the commit aborts. The same list on the whole tree: `uvx pre-commit@4.7.0 run --all-files`. Do not run `pre-commit install`; git reads this directory through `core.hooksPath`.

## Bypass

`git commit --no-verify` skips every hook. Reserve for when you have already run `uvx pre-commit@4.7.0 run` and know the failure sits in code you are not committing.
