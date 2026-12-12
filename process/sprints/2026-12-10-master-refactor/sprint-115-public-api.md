---
id: 115
card: building blocks B16
status: closed
pass_kind: functional
---

# Sprint 115 — building blocks B16

## scope

The plan's row, verbatim (building-blocks plan, section 4):

> **B16. Write the public API.** Rewrite of `__init__.py` and a new `docs/api.md`. `__all__`: the nine nouns as the glossary names them, `ExternalEvent`, `Runtime`, `RunResult`, `TerminationPolicy`, `Decision`, the standard Views and `kind_buffer`, `Join`, `completed`, the termination recipes, `Embedded`, `EmbeddedInput`, `embedded_substrate`, `on_failure`, `substrate_home`, `replay`, `assert_replayable`, the record Views, `read_record`, `attach`, `Record`, and the error types. Spec: README; synthesis 13. Gate: C8, C9.

Sprint 114 (B15) merged first. Then substrate-ui's `substrate_boundary.py` imports the names it can from `substrate` itself, in its own branch. Line numbers in the row date from the plan's full read; the files have moved since (B1 to B14 merged), so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## the tests to run

C8 and C9 below; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run pytest tests/test_substrate_ui_boundary_contract.py -q`.

**C8. `docs/api.md` names every public name and no other:**

```sh
uv run python -c "import re,substrate; doc=open('docs/api.md').read(); \
names=set(re.findall(r'^### \`(\w+)\`', doc, re.M)); \
assert names==set(substrate.__all__), sorted(names ^ set(substrate.__all__))"
```

**C9. Examples and research use public names only:**

```sh
! grep -rnE 'from substrate\.(kernel|record_views|conformance|cli)|import substrate\.(kernel|record_views)|from substrate(\.\w+)*\._' examples research
```

## where to work

substrate: from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-public-api -b card/public-api modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`, or the gates the row names), make a substrate-ui branch `card/public-api-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Push both; merge neither; if a push is refused, leave the branches committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the existing rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add a row only for a new module; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports carries no leading underscore. One or two import lines added to an oversized file are fine. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour.

## signal report

Each commit hash; each command's exit code and last line.

## close

Closed 2026-12-11. substrate `1ae1c469`, `c5b448cc`: `substrate/__init__.py` exports 68 names (the nine importable nouns, `ExternalEvent`, `Runtime`, `RunResult`, `Decision`, the standard Views and `kind_buffer`, `Join`, `completed`, the termination recipes and `quiescence`, the composition names, `on_failure`, `substrate_home`, `replay`, `assert_replayable`, the ten record Views, `read_record`, `attach`, `Record`, and the error types); `docs/api.md` names each and no other (C8); research uses public names only (C9). substrate-ui `dcd9c808`: `substrate_boundary.py` imports what the root exports from `substrate`. `mypy --strict`, three import contracts, the boundary contract and the command-line tests pass. Open, sprint 117: the API lacks types its own names need (`Initial`, `Slot`, `Ctx`, `Budget`, `Cap`, the firing policies; `LiveRecord`, `ReplayResult`, `NarrationLine`, `TopologyGraph`).
