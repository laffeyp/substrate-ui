# .githooks/

Repo-local git hooks. Git ignores this directory by default; a fresh clone points at it once:

```
git config core.hooksPath .githooks
```

Per-clone (git tracks the setting in `.git/config`, not in the tree).

## What runs

`pre-commit` wraps and formats the staged Python and TypeScript files with `../substrate/scripts/format_staged.sh`, and then runs `uvx pre-commit@4.7.0 run` on what is staged. The checks and their order are the list in `.pre-commit-config.yaml`, and each entry there says what it checks. The runbook at the root of the repository has a table of them, with the command and the baseline of each, in its chapter "Checks".

`pre-merge-commit` runs that same `pre-commit` hook before git records a merge commit (git runs it, not `pre-commit`, for a merge).

Any hook fails, the commit aborts. The same list on the whole tree: `uvx pre-commit@4.7.0 run --all-files`. Do not run `pre-commit install`; git reads this directory through `core.hooksPath`.

## Bypass

`git commit --no-verify` skips every hook. Reserve for when you have already run `uvx pre-commit@4.7.0 run` and know the failure sits in code you are not committing.
