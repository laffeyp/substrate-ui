# Sprint 626 — per-finding baselines for knip and vulture

```yaml
---
id: 626
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (follow-up to D4 and D5; BLACKBOARD 2026-12-03 agent-resolved on the coarse holds)
---
```

## scope

Sprints 623 and 624 baselined today's dead-code findings with holds coarser than one finding. knip can hold unused exports only per file glob, so nine files (`web/vm/index.ts`, `web/reveal/transcript/index.ts`, `web/vm/kinds.ts`, `web/app/derive/search.ts`, `harness/shakeout/lib/flow.ts`, `harness/shakeout/lib/multipane.ts`, `web/app/App.tsx`, `web/app/state/dialogs.ts`, `**/*.gen.ts`) are exempt from the export check, and a new dead export in them is never reported. vulture leaves `gen_demo_records.py` out entirely for one unreachable line (line 101) a whitelist cannot hold. Replace both with per-finding baselines compared by one script, `scripts/check_dead_code.py`, in the shape of `scripts/check_complexity.py` (read it; its tests are `tests/test_check_complexity.py`): it runs `knip --reporter json` (with knip's file-level holds removed, generated `*.gen.ts` files still excluded) and `vulture` at `--min-confidence 60` (with `gen_demo_records.py` scanned; `signals_gen.py`, generated, still excluded; the whitelist's Part 1 of names reached by string kept), and compares each finding, keyed by file, kind and symbol (for an unreachable-code finding, the file, kind and the line's text, since it has no symbol), against `scripts/dead_code_baseline.json`. It fails on a finding not in the baseline and on a stale baseline entry; `--prune` removes stale entries and never adds. vulture's Part 2 baseline in `vulture_whitelist.py` moves into the new baseline file. The knip and vulture CI step and hook are replaced by the one hook running this script. Verifiable property: the script exits 0 on the tree; a planted unused export in `web/app/App.tsx` (previously exempt) is reported; a planted unused function in `gen_demo_records.py` (previously unscanned) is reported; a stale entry fails until pruned; tests in `tests/test_check_dead_code.py` pin each verdict.

**Verify first:** knip's JSON reporter's output shape (knip.dev, reporters) for knip 6.51.0; vulture's output line format and exit codes (its README) for 2.16. Cite them.

## prerequisites

- 623 and 624 (closed-partial).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `scripts/check_complexity.py`, `tests/test_check_complexity.py` — read in full; the model.
- `knip.jsonc`, `vulture_whitelist.py`, `.pre-commit-config.yaml`, `.github/workflows/ci.yml` (the knip step), `package.json` (the `knip` script).
- `process/signal_reports/sprint-623-report.md`, `sprint-624-report.md`.
- `.coveragerc` — the new script is under `scripts/` and so measured; its changed lines need tests (diff-cover at 90%).

## signal contract

### Emits

None.

### Consumes

- knip's and vulture's output.

### Invariants

- No source file changes (plants reverted); nothing reported is deleted.
- Every finding held today is either in the new baseline or in Part 1 of the whitelist with its reason; the count of held findings is reported before and after, and the only differences are the findings the coarse holds were hiding (listed by name).
- The script never writes except with `--prune` (and a first-run mode to create the baseline, as `check_complexity.py` has).

## artifact contract

### Files created

- `scripts/check_dead_code.py`, `scripts/dead_code_baseline.json`, `tests/test_check_dead_code.py`.
- `process/signal_reports/sprint-626-report.md` — counts before and after, the findings the file holds had hidden, test count.

### Files modified

- `knip.jsonc` (file-level export holds removed; generated files still excluded), `vulture_whitelist.py` (Part 2 removed), `.pre-commit-config.yaml` (the `vulture` hook replaced by `dead-code`), `.github/workflows/ci.yml` (the knip step replaced by the hook through the list, or kept as one step calling the script; say which), `package.json` (the `knip` script, if changed), `WORKING_AGREEMENT.md` and `.githooks/pre-commit` (hook names and count).

### Content assertions

- `knip.jsonc` has no `ignoreIssues` entry for a non-generated file's exports.
- The hook list has `dead-code` and no `vulture` hook.

### Command exit codes

Logs to `runs/packaged/sprint-626-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- `uv run --project ../substrate python scripts/check_dead_code.py`: exit 0.
- `npm run test:py`: exit 0, the new tests passed.
- Coverage and diff-cover as CI runs them (see `process/signal_reports/sprint-620-report.md` for the commands): exit 0.
- Plant 1: `export function zzPlantDeadExport(): number { return 1; }` appended to `web/app/App.tsx`; the script exits 1 naming it; revert.
- Plant 2: an unused function `zz_plant_dead` in `gen_demo_records.py`; the script exits 1 naming it; revert.
- Plant 3: a baseline entry for a symbol that does not exist; the script exits 1 naming it `stale`; `--prune` removes it; exit 0.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- The tree at `HEAD`; the plants.

### Expected log substrings

- Plant 1: `zzPlantDeadExport`. Plant 2: `zz_plant_dead`. Plant 3: `stale`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

Every new dead export, file, dependency or Python name is reported wherever it appears, and today's are held one by one.

## notes

- Do not commit or push.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the model script, both tools' configs and both reports.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: three plants, tests, diff-cover.
- [x] Observation contract present.
- [x] Sprint sweet spot: one script with its baseline and tests; the configs it replaces are edits of lines. Over two files by count; one concept (the dead-code ratchet).
