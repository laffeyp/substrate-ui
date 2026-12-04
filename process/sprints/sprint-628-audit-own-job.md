# Sprint 628 — the dependency audit in its own CI job

```yaml
---
id: 628
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (follow-up to D7; BLACKBOARD 2026-12-03 surfaced on the audit's placement)
---
```

## scope

Sprint 627 put `npm audit --audit-level=high` in the `web` job before the build. It fails until six packages are bumped, and GitHub skips every later step of a job once a step fails (the default `success()` status check), so the build, the client specs and the steps after them would not run. Move the audit into its own job, `audit`, beside `secrets`: it needs only the substrate-ui checkout, Node 22 and `npm ci`. A red audit then blocks nothing else, and the run still shows it red. Keep 627's comment, moved with the step and updated. Verifiable property: `ci.yml` has a job `audit` with the audit step, and the `web` job has none.

**Verify first:** GitHub's workflow-syntax documentation for `jobs.<job_id>` (jobs run in parallel unless `needs` is set) and the status-check functions. Cite the URLs.

## prerequisites

- 627 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `.github/workflows/ci.yml` — read in full.

## signal contract

### Emits

None.

### Consumes

- `ci.yml`.

### Invariants

- No other step changes. The `audit` job pins Node 22 and runs `npm ci` as the `web` job does.

## artifact contract

### Files created

- `process/signal_reports/sprint-628-report.md`.

### Files modified

- `.github/workflows/ci.yml`.

### Content assertions

- The `web` job's steps contain no `npm audit`; the `audit` job's do.

### Command exit codes

- YAML parse of `ci.yml`; a check listing each job's step names: exit 0.
- `actionlint` through `uvx --from actionlint-py actionlint` (as sprint 607 ran it): exit 0.

## observation contract

### Input fixtures

- `ci.yml` at `HEAD`.

### Expected log substrings

- The job listing shows `audit` with one audit step.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None. The hosted run is observed by the Supervisor after the push: `audit` red, the other jobs unaffected by it.

## done criteria

The audit runs as its own job, so its result no longer decides whether the build and specs run.

## notes

- Do not commit or push.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the workflow.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one file; one concept.
