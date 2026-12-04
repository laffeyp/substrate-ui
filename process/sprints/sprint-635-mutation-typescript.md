# Sprint 635 — mutation testing for TypeScript, by hand: StrykerJS

```yaml
---
id: 635
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D8a)
---
```

## scope

Coverage says what code the specs ran, not whether a spec would notice that code changing. A mutation tester changes the code in small ways (flips a comparison, deletes a statement) and checks that some spec fails; a mutant that survives marks code the specs run but do not check. Add StrykerJS and its TypeScript checker plugin (which discards mutants that do not compile) as exact-pinned dev dependencies, `stryker.config.json`, and `scripts/mutate_changed.sh`, run by hand: it lists the TypeScript files under `web/` changed against `origin/main`, committed or not (excluding spec files and `*.gen.ts`), and runs StrykerJS on them with the client specs. It runs by hand because mutation testing is too slow per commit; Google mutates only a change's covered lines at review time (Petrović and Ivanković, ICSE-SEIP 2018). Card 636 adds the Python half. Verifiable property: with one uncommitted change to a file under `web/app/derive/`, the script prints a mutation score for that file and its surviving mutants.

**Verify first:** StrykerJS's documentation (stryker-mutator.io/docs/stryker-js/) for its current release: which test runner fits specs run by `npx tsx --test` on `node:test` (the docs list a `command` runner; say what it costs per mutant), the TypeScript checker, `mutate`, `testRunner`, `commandRunner`, `checkers`, `tsconfigFile`, `concurrency`, `reporters`, and how to pass the files to mutate on the command line. Cite every URL.

## prerequisites

- 634 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `package.json` (`test:unit`), `tsconfig.json`.
- One small file under `web/app/derive/` and its spec in `web/app/__tests__/`, for the trial.
- `.gitignore` (StrykerJS writes `reports/` and `.stryker-tmp/`).
- `WORKING_AGREEMENT.md` — "Dependency policy".

## signal contract

### Emits

None; a development script.

### Consumes

- The changed TypeScript files and the specs.

### Invariants

- No source file changes, except the uncommitted trial change, reverted after.
- StrykerJS's sandbox and reports are ignored by git.
- The script is not in the hook list or CI.

## artifact contract

### Files created

- `stryker.config.json`, `scripts/mutate_changed.sh` (ShellCheck clean; SPDX header).
- `process/signal_reports/sprint-635-report.md` — the runner and why; the trial's file, mutants, killed, survived, timed out, score, wall time; three surviving mutants and what each shows.

### Files modified

- `package.json`, `package-lock.json`, `.gitignore`, `WORKING_AGREEMENT.md`.

### Content assertions

- The script reads changed files from `git diff --name-only origin/main...HEAD` and the working tree, and exits 0 with a message when the list is empty.

### Command exit codes

Logs to `runs/packaged/sprint-635-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- Trial: change one comparison in the chosen file (uncommitted); `bash scripts/mutate_changed.sh`: exit 0, a score for that file. Revert.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- The chosen file with one uncommitted change.

### Expected log substrings

- StrykerJS's score table naming the file.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

One command, run by hand, mutates the TypeScript a branch changed and reports which mutants the specs miss.

## notes

- Do not commit or push. Stop a run at 30 minutes and report the time per mutant.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the runner, a trial file and the policy.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: two new files (plus records); one concept.
