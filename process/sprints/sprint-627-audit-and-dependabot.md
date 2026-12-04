# Sprint 627 — dependency audit in CI, and Dependabot

```yaml
---
id: 627
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D7)
---
```

## scope

Add `npm audit` over `package-lock.json` as a CI step in the `web` job (before the build), and `.github/dependabot.yml` for the `npm` and `github-actions` ecosystems, weekly. `npm ci` reports 21 advisories today (15 moderate, 5 high, 1 critical; sprint 601's log). This card does not fix them: it records each advisory (package, installed version, the advisory id and severity, whether it is in `dependencies` or `devDependencies`, the version that fixes it, and whether that fix is a minor bump or a major one), so each becomes its own lock-bump card. The audit step's `--audit-level` is chosen so the step fails on what this project must not ship; state the level and the reason. substrate-ui's Python dependencies are the kernel's `uv.lock` in `../substrate`, outside this plan; the bundled CPython 3.14.4 (from `scripts/fetch-python-runtime.sh`) is outside every scanner here; both are recorded in the report for the runbook round (plan card F1). Verifiable property: the audit step's command runs locally and its result matches the recorded advisories; `dependabot.yml` validates against GitHub's schema.

**Verify first:** npm's documentation (docs.npmjs.com/cli/commands/npm-audit) for `--audit-level`, `--omit`, `--json` and exit codes; GitHub's Dependabot documentation (docs.github.com, "Configuration options for the dependabot.yml file") for `version: 2`, `package-ecosystem: npm` and `github-actions`, `directory`, `schedule.interval`. Cite the URLs.

## prerequisites

- 621 (closed-partial): measuring steps run before the build.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `package.json`, `.github/workflows/ci.yml` (the `web` job).
- `runs/packaged/sprint-601-20261203T193459/00-npm-ci.log` — the advisory count seen on 2026-12-03.
- `WORKING_AGREEMENT.md` — "Dependency policy".

## signal contract

### Emits

None.

### Consumes

- `package-lock.json`.

### Invariants

- `package.json` and `package-lock.json` are not changed in this card (fixes are their own cards).
- No `npm audit fix` is run.

## artifact contract

### Files created

- `.github/dependabot.yml`.
- `process/signal_reports/sprint-627-report.md` — the advisory table described in the scope; the chosen `--audit-level` and why; what the audit step's exit code is today with that level.

### Files modified

- `.github/workflows/ci.yml` — one audit step before the build.

### Content assertions

- `dependabot.yml` has `version: 2` and two `updates` entries, `npm` and `github-actions`, each `weekly`.

### Command exit codes

Logs to `runs/packaged/sprint-627-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- `npm audit --json > <log dir>/audit.json`: record the exit code and the counts by severity.
- The CI step's command: record its exit code (non-zero is expected while advisories at the chosen level stand; say so).
- YAML parse of `ci.yml` and of `dependabot.yml`: exit 0.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- `package-lock.json` at `HEAD`.

### Expected log substrings

- The audit's severity counts.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None. Dependabot runs on GitHub against the default branch once this file reaches it.

## done criteria

CI audits the npm lockfile; Dependabot is configured; every advisory standing today is recorded with its fix version, ready for its own card.

## notes

- Do not commit or push.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the workflow, the lockfile and the advisory record.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: two files; one concept.
