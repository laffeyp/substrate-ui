# Sprint 640 — the runbook's round 11: every check, where it runs, how to run it

```yaml
---
id: 640
status: closed
phase: analysis-tooling wave F
pass_kind: docs
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card F1)
---
```

## scope

Write `RUNBOOK-2026-12-04-project-r11.md` at the repository root, round 11 of the runbook, and move round 10 (`RUNBOOK-2026-11-12-project-r10.md`) to `process/archive/` with `git mv`, as rounds 6 to 9 were (`WORKING_AGREEMENT.md` "Documents"). Round 11 carries round 10 forward unchanged except where the analysis-tooling work changed a fact, and adds one chapter, "Checks": a table of every check (each hook in `.pre-commit-config.yaml`, each CI job and step in `.github/workflows/ci.yml`, the scripts run by hand), with where it runs (hook, CI, by hand), its baseline file if it has one, the command to run it locally, and its pinned version. The chapter also states, from the BLACKBOARD's entries of 2026-12-03 and 2026-12-04:
- the rule that baselines follow moved code (a card that moves code carries its baseline entries to the new paths in the same commit, and no baseline total rises);
- the client-spec coverage gate runs under Node 22, as CI does (Node 25.9.0 reads function coverage 76.13% against a threshold of 78);
- the bundled CPython 3.14.4 and the kernel's `uv.lock` are outside every dependency scanner here;
- the Electron checklist review (`process/planning/2026-12-03-analysis-tooling/REVIEW-2026-12-04-electron-security-checklist.md`) is redone when `electron/main.ts` or `electron/preload.ts` changes;
- the allowlisted tar advisories in `audit-ci.jsonc` are revisited when `node-gyp` or `app-builder-lib` admits tar 8;
- the five GitHub-side scans (CodeQL, secret scanning, push protection, Dependabot alerts and security updates) are on and where their results are read.

Round 10's own steps are re-checked against the files: chapter 5's table (for example step 2's "ruff format" and step 5's `test:unit` now sit beside the hook list), section 10.1 "Known failures" (round 10 says none; record the packaged smoke test's intermittent failures from the BLACKBOARD's 2026-12-04 `surfaced` entry), the "Last run end to end" row (set it from this branch's own runs only if a full chapter 5 run happened; otherwise keep round 10's and say so). Update the three places that name the runbook by file: `README.md`, `WORKING_AGREEMENT.md` (its "Documents" list of ground files), and `harness/shakeout/editor_markdown_links.ts`, which copies round 10 as a 363-line fixture: point it at round 10's new path under `process/archive/`, so the fixture's content stays byte-identical, and run that gate. Verifiable property: round 11 names every hook id in `.pre-commit-config.yaml` and every job in `ci.yml`; round 10 is in `process/archive/`; `editor_markdown_links` passes.

**Verify first:** read round 10 in full, `.pre-commit-config.yaml` and `.github/workflows/ci.yml` in full, `package.json`'s scripts, and every 2026-12-03 and 2026-12-04 entry at the end of `BLACKBOARD.md` (from the first `analysis-tooling` entry on). Every fact in round 11 comes from those files, not from memory.

## prerequisites

- 639 (closed): the workflow is final for this plan.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `RUNBOOK-2026-11-12-project-r10.md` — read in full.
- `.pre-commit-config.yaml`, `.github/workflows/ci.yml`, `package.json`, `audit-ci.jsonc`, `.coveragerc`, `knip.jsonc`, `.jscpd.json`, `.dependency-cruiser.cjs`, `stryker.config.json`, `setup.cfg`, `scripts/mutate_changed.sh`, `scripts/check_complexity.py`, `scripts/check_dead_code.py` — read each in full, or the parts that state a command, version or baseline.
- `BLACKBOARD.md` — from the first entry naming `analysis-tooling` to the end.
- `WORKING_AGREEMENT.md` — "Documents", "Build and verification commands", "Dependency policy".
- `README.md` — the line naming the runbook.
- `harness/shakeout/editor_markdown_links.ts` — read in full.
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — Wave F.

## signal contract

### Emits

None from the documents. The gate `editor_markdown_links` runs the window and asserts its own behaviour, unchanged.

### Consumes

- The files above.

### Invariants

- Round 10 is moved, not edited (`git mv`); its content byte-identical in `process/archive/`.
- The gate's fixture content is unchanged: only the path it reads changes.
- Plain register; every sentence a fact with its file; no second person.

## artifact contract

### Files created

- `RUNBOOK-2026-12-04-project-r11.md`.
- `process/signal_reports/sprint-640-report.md` — what changed from round 10, section by section.

### Files modified

- `RUNBOOK-2026-11-12-project-r10.md` → `process/archive/RUNBOOK-2026-11-12-project-r10.md` (moved).
- `README.md`, `WORKING_AGREEMENT.md` (the runbook's file name only), `harness/shakeout/editor_markdown_links.ts` (the path only).

### Content assertions

- Every hook id in `.pre-commit-config.yaml` appears in round 11's "Checks" chapter; so does every job name in `ci.yml`.
- `cmp` of the archived round 10 against `git show HEAD:RUNBOOK-2026-11-12-project-r10.md` is equal.

### Command exit codes

Logs to `runs/packaged/sprint-640-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- A script that lists every hook id and job name and checks each appears in round 11: exit 0.
- `npm run build`, then `npx tsx harness/shakeout/editor_markdown_links.ts`: exit 0.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- The files at `HEAD`.

### Expected log substrings

- `editor_markdown_links: ok`.

### Expected runtime signals

- None change.

### Expected screenshot / visual state

- None.

## done criteria

The runbook's round 11 lists every check, where it runs and how to run it, round 10 sits in the archive, and the gate that reads round 10 still passes.

## notes

- Do not commit or push. Do not quit or open either installed app. Never `pkill`.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers round 10, every config the chapter lists, and the BLACKBOARD record.
- [x] Signal contract states the gate's behaviour is unchanged.
- [x] Artifact contract is gradable: a coverage script over hook ids and jobs, `cmp`, the gate.
- [x] Observation contract present.
- [x] Sprint sweet spot: one new document, one move, three one-line reference updates; one concept.
