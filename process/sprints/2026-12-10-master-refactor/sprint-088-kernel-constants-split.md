---
id: 88
card: building blocks B1
status: closed
pass_kind: functional
---

# Sprint 88 — building blocks B1

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B1. `kernel/constants.py` into `constants.py`, `kinds.py`, `names.py`, and `home.py`.** Move. Owners: the limits; the kind vocabulary; the naming rule; the per-user root. `substrate_home` is no kernel decision: its users are CLI verbs, session code, agent tools and example fixtures (grep: `cli/_common.py:199`, `cli/bundle.py:25`, `tools/background.py:160`, `topologies/__init__.py:103`, six `session/` modules). Gate: `uv run pytest tests/kernel`, C5.

This card does that and nothing else. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

## context_files

- The files the row names, each read in full before editing.
- The building-blocks plan, section 1 (the target) for the modules this card writes, and section 3 for the checks below.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-kernel-constants-split -b card/kernel-constants-split modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-kernel-constants-split`. Run `uv sync --extra dev` there once. Commit on `card/kernel-constants-split` and push it (`git push -u origin card/kernel-constants-split`). Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

uv run pytest tests/kernel -q. Then these checks from the plan's section 3, run from the worktree on the files this card writes or creates only (other files fail some of them until their own cards land):

**C5. Size, width, names:**

```sh
uv run python ../substrate-ui/scripts/check_file_size.py src/substrate examples research
uv run ruff check --select E501 src/substrate examples research
! find src/substrate examples research -name '*.py' | grep -E '(^|[/_])(exec|repro|perf|cfg|util|stats)(\.py|_|/|$)|/_common\.py$'
```

Two abbreviations are kept as terms, because each is the name its reader uses: `cli` (the package of command-line verbs) and `ci` (continuous integration, in `ci_configurations.py` and `ci_configuration.py`). `check_names.py` takes them from an accepted-terms list, not by omission from this grep.

**C11. Nothing imports the folders beside the package, and no old path survives:**

```sh
! git ls-files -z -- 'src/substrate/*.py' | xargs -0 grep -nE '^(from|import) (examples|research)\b'
! (cd ../substrate-ui && git ls-files -z -- '*.py' ':!:_deprecated/*' \
    | xargs -0 grep -nE '^(from|import) (examples|research)\b')
! git ls-files -z -- 'src/substrate/*.py' 'examples/*.py' 'research/*.py' 'scripts/*.py' \
    | xargs -0 grep -nE 'substrate\.(topologies|assay|session)\b'
! git ls-files -z -- 'scripts/*.py' 'research/scripts/*.py' \
    | xargs -0 grep -nE 'substrate\.(models|tools|record|kernel\.log\.record)\b|import (scripts|substrate\.session)'
```

Of C5, run the `ruff` width check and the name `find` on this card's files; the supervisor runs the size check (`check_file_size.py`) on the merged tree, because it reads the main checkout, not a card worktree.

Also run every test file that imports a module this card changes or creates, directly (master plan section 9 item 5): find them with `git grep -lE "(from|import) substrate\.<module path>" tests/` for each module, and run them together with `uv run pytest <files> -q`. Report the list.

## the home registry (master plan section 9 item 4)

The card does not close until each module it creates or changes has a row: its path, the noun it carries, the one decision it hides, and the state it writes (principle 3). Report the rows in the signal report; the supervisor writes them into `substrate-ui/WORKING_AGREEMENT.md`'s home registry when the card merges. A module that hides no decision of its own and writes no state is reported as such: under principle 3 it belongs in its caller, and the report says so instead of keeping it.

## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does. Write no new comments, except where the row tells you to rewrite one.
- Nothing is trimmed, wrapped or moved to lower a line count. No line count is a goal.
- A failing test is fixed, never skipped or marked.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.

## close

Closed 2026-12-11 through sprint 108, which rebased this card's commit `715e9ed1` onto the merged stage-3 tree.
