# Sprint 634 — the dependency audit with a named allowlist for tar

```yaml
---
id: 634
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D7; BLACKBOARD 2026-12-04 agent-resolved on tar's advisories)
---
```

## scope

The `audit` job runs `npm audit --audit-level=high`, and after sprints 629–632 one package stands at high: tar 7.5.24, with 19 advisories fixed only in tar 8. Its parents admit no tar 8 (`app-builder-lib` `^7.5.7`, `node-gyp` `^7.5.4`), and forcing it breaks `node-gyp` 12.4.0 at `lib/install.js:233` (sprint 632). `npm audit` has no allowlist, so the job is red for as long as that holds, and a job that is always red checks nothing. Replace the job's command with audit-ci, which runs the same audit and takes an allowlist of advisory ids: list each of tar's 19 GHSA ids, each with the reason (fixed only in tar 8; node-gyp's `install.js:233` uses the stream `extract` that tar 8 removed) and the revisit condition (a `node-gyp` or `app-builder-lib` release whose range admits tar 8). Any other advisory at high or critical still fails the job. Verifiable property: the job's command exits 0 on today's lockfile; with one allowlist entry removed it exits non-zero naming that advisory.

**Verify first:** audit-ci's README for its current release (github.com/IBM/audit-ci, npmjs.com/package/audit-ci): `--high`, `--allowlist` and the config file (`audit-ci.jsonc`) format, whether an entry can carry a comment, how it reports an allowlisted advisory that no longer appears, and the Node versions it supports. Cite the URLs.

## prerequisites

- 632 (closed-partial).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/signal_reports/sprint-632-report.md`, `sprint-627-report.md` — tar's advisory ids.
- `.github/workflows/ci.yml` — the `audit` job.
- `package.json`; `WORKING_AGREEMENT.md` "Dependency policy".

## signal contract

### Emits

None.

### Consumes

- `package-lock.json`.

### Invariants

- The allowlist names tar's advisory ids only, each with a reason; no package-wide or severity-wide exemption.
- `package-lock.json` changes only by adding audit-ci (exact-pinned, dev).

## artifact contract

### Files created

- `audit-ci.jsonc`.
- `process/signal_reports/sprint-634-report.md`.

### Files modified

- `package.json`, `package-lock.json`, `.github/workflows/ci.yml` (the `audit` job's command and comment), `WORKING_AGREEMENT.md`.

### Content assertions

- `audit-ci.jsonc` lists exactly the tar advisory ids `npm audit` reports today, each with a comment.

### Command exit codes

Logs to `runs/packaged/sprint-634-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- The job's new command: exit 0.
- With one tar id removed from the allowlist: exit non-zero naming it; restore.
- YAML parse of `ci.yml`; `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- The lockfile at `HEAD`.

### Expected log substrings

- audit-ci's summary with the allowlisted ids; the failure naming the removed id.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

The audit job passes on today's lockfile and fails on any advisory at high not named, with a reason, in the allowlist.

## notes

- Do not commit or push. Never run `npm audit fix`.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the advisory ids and the job.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one config file and one job step (plus records); one concept.
