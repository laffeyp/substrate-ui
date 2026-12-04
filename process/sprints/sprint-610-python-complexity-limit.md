# Sprint 610 — a complexity limit for Python

```yaml
---
id: 610
status: closed
phase: analysis-tooling wave C
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card C1b)
---
```

## scope

Add `scripts/check_complexity.py` and its baseline `scripts/complexity_baseline.json`, and run the script as a hook in `.pre-commit-config.yaml`, so a Python function over McCabe complexity 10 cannot enter substrate-ui unnoticed. Ruff has no baseline feature, so the script supplies one: it runs ruff's `C901` rule at `max-complexity` 10 with JSON output over `server.py`, `session_errors.py`, `demo_topologies.py`, `substrate_boundary.py`, `signals_gen.py`, `gen_demo_records.py` and `scripts/*.py`, and compares the findings with the baseline. It fails on (a) a function over 10 that the baseline does not list, and (b) a baselined function whose complexity rose. When a baselined function drops to 10 or below, or disappears, the script fails and names the stale entry, and `--prune` rewrites the baseline without it (the same contract as ESLint's unused suppressions); the gate itself never writes files. The baseline is keyed by file path and function name, with the complexity number. Verifiable property: the script exits 0 on the tree; a planted function at complexity 11 and a baselined function raised by one branch are each refused.

**Verify first:** ruff's documentation for ruff 0.15.17 (the version `../substrate/uv.lock` pins): rule `C901` (complex-structure) and its message text, `lint.mccabe.max-complexity`, `--select`, `--config` for setting an option on the command line, and `--output-format json` (the fields each finding carries). Cite the URLs and the wording relied on. Run the script through `uv run --project ../substrate`, so it uses the pinned ruff.

## prerequisites

- 603 and 604 (closed): the list runs in the hook and CI.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — Scope (baselines follow moved code: keying by path is deliberate, and the refactor carries entries when it moves code), Wave C.
- `.pre-commit-config.yaml` — where the hook goes.
- `ruff.toml` — this repository's ruff configuration.
- One existing script in `scripts/` written in this repository's style, for example `scripts/gen_kinds.py`, read in full for its conventions (SPDX header, docstring, argument parsing, exit codes).

## signal contract

### Emits

None. A development script; it runs no product code and emits no tag.

### Consumes

- ruff's JSON output; the baseline file.

### Invariants

- The script never edits source files. Only `--prune` writes, and only the baseline.
- The script's own complexity is under 10 for every function (it lints itself: `scripts/*.py` includes it).
- Ruff's configuration in `ruff.toml` is not changed; the limit is passed on the command line.

## artifact contract

### Files created

- `scripts/check_complexity.py` — with an SPDX header like the other scripts, a docstring giving the contract above, `--prune`, and exit codes 0 (clean) and 1 (any failure), each failure printed as `path:line function complexity N (baseline M | not in baseline | stale)`.
- `scripts/complexity_baseline.json` — written by the script's `--prune` (or a first-run mode) from today's findings.
- `process/signal_reports/sprint-610-report.md` — includes the count of baselined functions and the five highest (path, function, number).

### Files modified

- `.pre-commit-config.yaml` — one local hook, id `complexity-python`, `entry: uv run --project ../substrate python scripts/check_complexity.py`, `language: unsupported`, `pass_filenames: false`.

### Content assertions

- `scripts/complexity_baseline.json` parses as JSON; every entry has path, function name and complexity.
- `.pre-commit-config.yaml` has a hook with id `complexity-python`.

### Command exit codes

Logs to `runs/packaged/sprint-610-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- `uv run --project ../substrate python scripts/check_complexity.py` returns 0.
- `uv run --project ../substrate ruff check scripts/check_complexity.py` and `ruff format --check` on it return 0.
- Plant 1: a new function at complexity 11 in `session_errors.py`, staged; `git commit -m plant` returns non-zero with `complexity-python` failing and the line `not in baseline`. Revert.
- Plant 2: one extra `if` branch added to the highest-complexity baselined function; the script returns 1 naming it with `baseline M`. Revert.
- Plant 3 (the stale path): add to `scripts/complexity_baseline.json` one entry for a function that does not exist (path `server.py`, name `zz_no_such_function`, complexity 12); the script returns 1 naming it `stale`; `--prune` then removes it, and the script returns 0. Confirm with `git diff scripts/complexity_baseline.json` that the baseline is back to its committed-to-be content.
- `uvx pre-commit@4.7.0 run --all-files` returns 0.

## observation contract

### Input fixtures

- The tree at `HEAD`; plants created and reverted within the card.

### Expected log substrings

- Plant 1: `complexity-python....Failed` and `not in baseline`.
- Plant 2: `baseline`.
- Plant 3: `stale`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

A Python function over complexity 10 that is not in the baseline, or a baselined one that grew, is refused at commit and in CI; today's over-limit functions are listed in the baseline.

## notes

- Do not commit (except planted commits, which must fail) or push.
- Do not fix any over-limit function.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the list, ruff's config and a model script.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: script exit, lint of the script, two plants, the full list.
- [x] Observation contract present.
- [x] Sprint sweet spot: two new files and one hook entry; one concept.
