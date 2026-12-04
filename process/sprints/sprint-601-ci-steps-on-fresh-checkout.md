# Sprint 601 — every CI step, run locally on a fresh checkout

```yaml
---
id: 601
status: closed
phase: analysis-tooling wave A
pass_kind: observation
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card A2)
---
```

## scope

Run the runbook's "Build and install — no Apple" steps 1–7 (`RUNBOOK-2026-11-12-project-r10.md`, chapter 5) to conclusion in this worktree, which is a fresh checkout of substrate-ui's committed tree beside a fresh checkout of the kernel, and record each step's exit code and output. A worktree holds only committed files, so a file that exists on the developer's machine and in no commit fails here as it would on GitHub. Hosted CI has stopped at the build step since 2026-11-08, so later steps have not run on GitHub for a month and may fail. This card fixes nothing: each failure is diagnosed to its cause (file, line, the actual error) and reported, and the Supervisor cards each fix. Verifiable property: seven log files, one per step, each with its exit code, and for each non-zero step a named cause.

**Verify first:** read the runbook's chapter 5 table (steps 1–7) and its section 10 "Troubleshooting" before running anything.

## prerequisites

- 600 (the kernel checkout at `../substrate` has its locked environment with `dev` extras, installed by 600's command).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `RUNBOOK-2026-11-12-project-r10.md` — chapter 5 steps 1–7, section 10.
- `package.json` — the `build`, `test:unit`, `test:py`, `signals` scripts the steps run.
- `.github/workflows/ci.yml` — which of the seven steps CI runs (all but `vm_smoke`).
- `WORKING_AGREEMENT.md` — "Build and verification commands".
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — Wave A.

## signal contract

### Emits

None from this card's own work: it runs existing commands and changes no code. The steps themselves run code that emits window and server tags (the unit specs and `vm_smoke` drive emit sites); their parity is what step 5's `npm run signals` checks. The report's `signal_trace` lists no tags and says why.

### Consumes

- The seven commands below and their output.

### Invariants

- No tracked file in this worktree or in `../substrate` changes: `git status --porcelain` in both is empty after the run apart from ignored build output (`node_modules/`, `web/dist/`, `dist-main/`, `.venv/`, `runs/`). If a step rewrites a tracked file (a formatter, a generator), report the file and revert it with `git checkout -- <file>`.
- No step is skipped. A step that cannot run is a failure with a cause, not a skip.

## artifact contract

### Files created

- `runs/packaged/sprint-601-<stamp>/01-ruff-check.log` through `07-test-py.log` — each command's full stdout and stderr, and its exit code as the last line (`exit=<n>`).
- `process/signal_reports/sprint-601-report.md` — the Signal Report per the kit's template sections; its `dual_contract_self_grade` is a table of the seven steps: number, command, exit code, last 20 lines of output for a non-zero step, and the diagnosed cause (file and line, the actual error, and whether the same step fails on the developer's main checkout — run it there read-only to compare only if the cause looks like a missing file; do not change that checkout).

### Files modified

- None.

### Content assertions

- Seven log files exist, each non-empty, each ending in `exit=<n>`.
- The report names a cause for every step whose exit code is not 0.

### Command exit codes

Run from this worktree, after `npm ci` (record its exit code too, as `00-npm-ci.log`). The commands are the runbook's, verbatim:

1. `uv run --project ../substrate ruff check .` — expected 0
2. `uv run --project ../substrate ruff format --check .` — expected 0
3. `uv run --project ../substrate python scripts/gen_kinds.py --check` — expected 0
4. `npm run build` — expected 0
5. `npm run test:unit` — expected 0
6. `npx tsx harness/vm_smoke.ts` — expected 0
7. `npm run test:py` — expected 0

Run every step even when an earlier one fails. Use `set -o pipefail` or capture `$?` directly; never judge an exit code through a pipe to `tail` or `tee` without `pipefail`.

## observation contract

### Input fixtures

- This worktree at its `HEAD`; the kernel worktree at `../substrate`, commit `3bc357d6`.

### Expected log substrings

- `01-ruff-check.log`: `All checks passed!` when it exits 0.
- `07-test-py.log`: pytest's final `passed` line, with the count.
- `05-test-unit.log`: `[vm-vocab-parity] OK` before the specs.

### Expected runtime signals

- `npm run signals` (inside step 5) reports every emit names a locked tag.

### Expected screenshot / visual state

- None.

## done criteria

All seven steps have run to conclusion in the fresh checkout, each with a log and exit code, and every failure has a named cause in the report. (The plan's A2 is done when all seven exit 0; the fixes come as their own cards.)

## notes

- Do not fix failures, do not commit, do not push. Report.
- Step 6 starts a server from the harness on its own port; if it reports a port in use, name the pid and do not stop any process you did not start (never `pkill` by pattern: the installed app runs the same server command line).
- Steps 4 and 7 can each take minutes; let them finish. A run that hangs for more than 15 minutes with no output is reported with the last output seen.

## self-review checklist

- [x] Scope is concrete and bounded (seven commands, their logs, causes named).
- [x] `context_files` covers the runbook chapter and the scripts it calls.
- [x] Signal contract states that the card emits nothing and why.
- [x] Artifact contract is gradable: seven logs with exit codes, one report.
- [x] `pass_kind: observation`: observation contract present.
- [x] Sprint sweet spot: no file modified; one concept (run CI's steps on committed files).
