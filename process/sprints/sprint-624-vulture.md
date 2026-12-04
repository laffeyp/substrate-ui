# Sprint 624 — dead Python: vulture

```yaml
---
id: 624
status: closed-partial
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D5)
---
```

## scope

Add vulture as a hook in `.pre-commit-config.yaml`, run through `uvx vulture@<pinned version>` over the top-level Python modules (`server.py`, `session_errors.py`, `demo_topologies.py`, `substrate_boundary.py`, `signals_gen.py`, `gen_demo_records.py`) and `scripts/`, at `--min-confidence 60`. Sixty is the level at which vulture reports unused functions, classes, methods, properties, attributes and variables; its README gives those 60%, imports 90%, unused arguments and unreachable code 100%, so a higher level would see no dead function at all (the plan's review, point 3). The whitelist `vulture_whitelist.py` has two parts, each entry with a comment: names reached only by string (the HTTP route handlers in `server.py`, methods called by name, names used by the gates through `window.__vm` or the API), each with the reason it is reached; and the first run's remaining findings as a dated baseline. Verifiable property: the hook passes on the tree; a planted unused function is refused at commit.

**Verify first:** vulture's README (github.com/jendrikseipp/vulture) for its current release on PyPI: `--min-confidence`, `--make-whitelist`, how a whitelist file is passed (as a path argument), `--exclude`, `--ignore-names`, and the confidence table. Cite the URLs.

## prerequisites

- 603 (closed): the list exists.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `.pre-commit-config.yaml`.
- `server.py` — only where needed to give a reason for a route-handler entry (its `Handler` class's `do_GET`/`do_POST` dispatch and the methods they call by name). Do not change it.
- `WORKING_AGREEMENT.md` — "Dependency policy" (vulture runs through `uvx`, like pre-commit and diff-cover; record it).

## signal contract

### Emits

None.

### Consumes

- The Python modules and `scripts/`.

### Invariants

- No source file changes (the plant is reverted); nothing vulture reports is deleted in this card.
- Every whitelist entry carries a comment: either the way the name is reached, or `baseline 2026-12-03`.

## artifact contract

### Files created

- `vulture_whitelist.py`.
- `process/signal_reports/sprint-624-report.md` — counts by kind and confidence on the first run, how many entries are reached-by-string and how many baseline, and ten notable findings.

### Files modified

- `.pre-commit-config.yaml` (the hook), `WORKING_AGREEMENT.md` ("Dependency policy" and the "Commit hook" line, which then names twelve hooks; also the hook count in `.githooks/pre-commit`'s comment).

### Content assertions

- The hook passes `--min-confidence 60` and the whitelist path.
- Every line of `vulture_whitelist.py` that names a symbol has a comment.

### Command exit codes

Logs to `runs/packaged/sprint-624-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- First run without a whitelist: record counts.
- The hook on `--all-files` with the whitelist: exit 0.
- Plant: add an unused function `zz_plant_unused` to `session_errors.py`, staged with the files this card changed; `git commit -m plant` exits non-zero with the vulture hook naming `zz_plant_unused`; unstage all (`git reset -q HEAD`) and revert the plant.
- `uv run --project ../substrate ruff check vulture_whitelist.py` and `ruff format --check vulture_whitelist.py`: exit 0.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- The tree at `HEAD`; the plant.

### Expected log substrings

- Plant: `zz_plant_unused` and `unused function`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

A new unused Python function, class or variable is refused at commit; names reached by string are whitelisted with their reasons, and today's other findings are a dated baseline.

## notes

- Do not commit (except the planted commit, which must fail) or push.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the list and the policy.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one new file and one hook (plus the records); one concept.
