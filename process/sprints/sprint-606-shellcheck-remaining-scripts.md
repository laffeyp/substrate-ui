# Sprint 606 — ShellCheck clean on the remaining shell files

```yaml
---
id: 606
status: closed-partial
phase: analysis-tooling wave B
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card B3, part 2)
---
```

## scope

Fix every ShellCheck finding in `scripts/fetch-python-runtime.sh` (287 lines), `scripts/release.sh` (149 lines) and `.githooks/pre-commit` (37 lines), using the findings card 605 recorded under "Findings for card 606" in `process/signal_reports/sprint-605-report.md`, then remove those three files from the ShellCheck hook's `exclude` in `.pre-commit-config.yaml`. After this card ShellCheck covers every shell file in the repository with no exclusion. Verifiable property: `uvx pre-commit@4.7.0 run shellcheck --all-files` returns 0 with no `exclude` on the hook.

**Verify first:** ShellCheck's wiki page for each finding code you fix (shellcheck.net/wiki/SCxxxx). Cite them in the Signal Report.

## prerequisites

- 605: the ShellCheck hook exists, and its report lists the findings in these three files.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/signal_reports/sprint-605-report.md` — "Findings for card 606".
- `scripts/fetch-python-runtime.sh`, `scripts/release.sh`, `.githooks/pre-commit` — read each in full.
- `.pre-commit-config.yaml` — the ShellCheck hook's `exclude`.
- `RUNBOOK-2026-11-12-project-r10.md` — chapter 5 step 8 (`fetch-python-runtime.sh` via `npm run pack:runtime`) and chapter 6 (`release.sh`), so each fix is read against what the script does.

## signal contract

### Emits

None. Shell scripts and hook configuration only.

### Consumes

- The three files and 605's findings.

### Invariants

- Each fix preserves behaviour. A finding whose fix would change behaviour is suppressed at its line with `# shellcheck disable=SCxxxx` and a reason on the same line. Report each fix and each suppression line by line.
- The commit hook still works: `.githooks/pre-commit` keeps `set -euo pipefail` and its call to `uvx pre-commit@4.7.0 run`.

## artifact contract

### Files created

- `process/signal_reports/sprint-606-report.md`.

### Files modified

- `scripts/fetch-python-runtime.sh`, `scripts/release.sh`, `.githooks/pre-commit` — the fixes.
- `.pre-commit-config.yaml` — the ShellCheck hook's `exclude` removed.

### Content assertions

- `grep -n 'exclude' .pre-commit-config.yaml` shows no `exclude` on the ShellCheck hook.
- Each `# shellcheck disable=` line carries a reason on the same line.

### Command exit codes

Logs to `runs/packaged/sprint-606-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- `bash -n` on each of the three files returns 0.
- `uvx pre-commit@4.7.0 run shellcheck --all-files` returns 0.
- `uvx pre-commit@4.7.0 run --all-files` returns 0.
- `npm run pack:runtime` returns 0 (this runs `fetch-python-runtime.sh`; it writes `build/python/`, which is ignored). If the kernel worktree's state makes the script write `VERIFICATION_BUILD`, report that line; it is not a failure.
- The hook still runs: stage a one-line comment change to `README.md`, run `.githooks/pre-commit` directly, and record its output and exit 0; then unstage and revert the change.
- `release.sh` is not run (it signs and notarizes); its fixes are checked by `bash -n`, ShellCheck and a line-by-line reading in the report.

## observation contract

### Input fixtures

- The three files at `HEAD`.

### Expected log substrings

- `shellcheck....Passed` in the all-files run.
- `npm run pack:runtime` log: the script's own completion line.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

ShellCheck passes on every shell file with no exclusion; `fetch-python-runtime.sh` still builds the runtime; the commit hook still runs the list.

## notes

- Do not commit or push; do not run `release.sh`.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the three files, 605's findings and the runbook.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: syntax checks, ShellCheck, the runtime build, the hook run.
- [x] Observation contract present.
- [x] Sprint sweet spot: three shell files (one concept: their ShellCheck findings) and one config line. Over the two-file count by one; the files are short and the concept is one; recorded here rather than split.
