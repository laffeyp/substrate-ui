# Sprint 639 — least-privilege token permissions in `ci.yml`

```yaml
---
id: 639
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (follow-up to D9: CodeQL's first analysis, BLACKBOARD 2026-12-04)
---
```

## scope

CodeQL's first analysis of `laffeyp/substrate-ui` (run `47303947757`) reports three `actions/missing-workflow-permissions` alerts on `.github/workflows/ci.yml`: the workflow sets no `permissions:` key, so each job's `GITHUB_TOKEN` gets the repository's default scope, which can include write access. None of the four jobs (`server-tests`, `web`, `secrets`, `audit`) writes to the repository; each checks out code (one also checks out the public `laffeyp/substrate`) and runs checks. Set `permissions: contents: read` at the top level of the workflow, and narrower per job only if a job needs less or more (say why for each). Verifiable property: `ci.yml` carries `permissions`; actionlint passes; the next hosted run's four jobs pass as before; after that run CodeQL's three alerts read `fixed` (observed by the Supervisor after the push).

**Verify first:** GitHub's documentation for `permissions` in workflow syntax and for the `GITHUB_TOKEN`'s default permissions (docs.github.com, "Workflow syntax for GitHub Actions" → `permissions`; "Automatic token authentication"); CodeQL's query help for `actions/missing-workflow-permissions` (read the alert: `gh api repos/laffeyp/substrate-ui/code-scanning/alerts --jq '.[] | select(.rule.id=="actions/missing-workflow-permissions") | {number, location: .most_recent_instance.location}'`). Cite the URLs.

## prerequisites

- 638 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `.github/workflows/ci.yml` — read in full.

## signal contract

### Emits

None.

### Consumes

- `ci.yml`.

### Invariants

- No step changes; only `permissions` keys are added (and a comment giving the reason).

## artifact contract

### Files created

- `process/signal_reports/sprint-639-report.md` — the three alerts' locations; the permission each job needs and why.

### Files modified

- `.github/workflows/ci.yml`.

### Content assertions

- `ci.yml` has a top-level `permissions:` with `contents: read`.

### Command exit codes

Logs to `runs/packaged/sprint-639-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- YAML parse; `uvx --from actionlint-py actionlint .github/workflows/ci.yml`: exit 0.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- `ci.yml` at `HEAD`.

### Expected log substrings

- actionlint with no findings.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None. The hosted run and the alerts' state are observed by the Supervisor after the push.

## done criteria

Every CI job runs with a read-only token, and CodeQL's three Actions alerts close.

## notes

- Do not commit or push.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the workflow.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one file; one concept.
