# Signal Report: Sprint 635 (mutation testing for TypeScript, by hand: StrykerJS)

## 1. Observed

### scope_confirmation

Add StrykerJS with its TypeScript checker as exact-pinned dev dependencies, `stryker.config.json` and `scripts/mutate_changed.sh`, so one hand-run command mutates the TypeScript files under `web/` that differ from `origin/main` and prints the survivors and a score per file.

### work_performed

- Read StrykerJS's docs from its repository (`docs/configuration.md`, `docs/tap-runner.md`, `docs/typescript-checker.md`) and `npm view`: current release 10.1.1, `engines.node >=22.0.0`.
- Chose the runner and installed `@stryker-mutator/core`, `typescript-checker` and `tap-runner`, all 10.1.1 exact-pinned, dev.
- Wrote `stryker.config.json` and `scripts/mutate_changed.sh` (SPDX header, executable); added `reports/` and `.stryker-tmp/` to `.gitignore`; wrote the dependency record into `WORKING_AGREEMENT.md`.
- Ran the trial (one comparison changed in `web/app/derive/tree_key.ts`, uncommitted), reverted it, then ran StrykerJS over all of `web/app/derive/*.ts` to find survivors.

### signal_trace

None; the card's `Emits` is empty.

### signal_trace_tags

None.

## 2. Expected

`Emits: None`. Expected: the script prints a score for the changed file and its survivors, exits 0 with a message when nothing changed, the hooks pass.

## 3. Delta

### dual_contract_self_grade

**signal contract:** none declared, none fired. pass.

**artifact contract** (logs in `runs/packaged/sprint-635-20261204T003211/`):

- `bash scripts/mutate_changed.sh` with `if (!flat.length)` changed to `if (flat.length === 0)` in `web/app/derive/tree_key.ts`: exit 0, wall 22 s (`02-trial.log`). Output named `tree_key.ts` in StrykerJS's score table and listed the survivor. pass. The edit is kept as `tree_key.trial-edit.ts` in the log folder; the tree file was reverted with `git checkout -- web/app/derive/tree_key.ts`; `git status --short web/` is empty.
- Empty list: a throwaway repository with `origin/main` equal to `HEAD` (`06-empty-list.log`): prints "no changed TypeScript files under web/ against origin/main; nothing to mutate." and exits 0. pass.
- Content assertion, script reads changed files from `git diff --name-only origin/main...HEAD` and the working tree: it runs `git diff --name-only --diff-filter=d origin/main...HEAD`, `git diff --name-only --diff-filter=d HEAD` (index and working tree) and `git ls-files --others --exclude-standard`. pass.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0, 13 hooks Passed, including `shellcheck` and `dead-code` (`05-precommit.log`). pass.
- `.gitignore` holds `reports/` and `.stryker-tmp/`; `.stryker-tmp` does not exist after a run (StrykerJS deletes it on success). pass.
- `package-lock.json`: 170 `node_modules` entries added, 0 changed, 0 removed (compared package maps before and after; `git diff --numstat` shows 56 removed lines, which are diff alignment, not removals).

**overall:** pass.

### blackboard_append

Not written (builder instruction). For the Supervisor: agent-resolved, test runner for StrykerJS is `tap` and not `command`; grounds: project, card 635 "say what it costs per mutant"; practice, `docs/configuration.md` (`coverageAnalysis`: the `command` runner has no coverage analysis) and `docs/tap-runner.md`. Adds `@stryker-mutator/tap-runner` as a third dependency, recorded in `WORKING_AGREEMENT.md`.

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** no signals; the trace is: install (exit 0), first trial run (every killed mutant reported `RuntimeError`), second trial run with `--test-reporter=tap` (exit 0, 22 s), full-suite timing (exit 0, 2 s), directory run (exit 0, 109 s), hooks (exit 0).

**The runner and what a mutant costs.**
- `command` runner: StrykerJS runs the configured command, here `npm run test:unit`, once per mutant with no coverage analysis (`docs/configuration.md`, `coverageAnalysis`: "support coverage analysis, except for the `command` test runner"). `npm run test:unit` took 2 s wall for 274 tests (`03-fullsuite.log`), so each runnable mutant costs about 2 s; 3,111 mutants (the directory run's 4,330 less 1,219 compile errors) would be about 1.7 hours at that rate. That figure is arithmetic, not a run; the `command` runner was not run.
- `tap` runner (chosen): runs each spec file as its own process (`node --test-reporter=tap --import tsx <file>`), records coverage per spec file, and runs only the files that cover a mutant: 0.68 spec files per mutant on average. Its documented limits: a test is a file, and static mutants are undetectable. Measured: 4,330 mutants over 31 files in 109 s wall (about 25 ms per mutant, 8 test runners and 9 checkers on this machine).
- The checker discards mutants that fail to compile: 1,219 of 4,330 (28%) never ran a spec.

**Observations.**

- My first `tap.nodeArgs` (`["--import", "tsx"]`, copied from the docs' example) made every killed mutant report `RuntimeError` ("Tap process exited with code 1", empty stderr): the docs' default is `["--test-reporter=tap", "-r", "{{hookFile}}", "{{testFile}}"]` (since 9.0), and an override drops the reporter flag. Fixed by adding `--test-reporter=tap`; before the fix the table read 0 killed, 61 errors; after, 40 killed, 21 compile errors. Disposition: resolved-here.
- The first run copied 1,086 files to the sandbox, including `_deprecated/`, and logged a parse failure from `DisableTypeChecksPreprocessor` on an HTML file. `ignorePatterns` now lists the large directories no spec reads and `disableTypeChecks` is limited to `web/**/*.{ts,tsx}`: 878 files, no warning. The specs pass with those directories absent (dry run: 57 test files). Disposition: resolved-here.
- The trial: file `web/app/derive/tree_key.ts`; 62 mutants; killed 40; timed out 0; survived 1; no coverage 0; compile errors 21; score 97.56 (40 of 41 run); wall 22 s. The 30-minute stop was not reached.
- Three survivors and what each shows:
  1. `tree_key.ts:29`, `ev.key === "Enter"` replaced by `true`: no spec presses a key other than Enter with Shift or Alt held, so the line that toggles or moves on a modified Enter would also fire on Shift+ArrowUp. The specs check the Enter case and never the guard.
  2. `editor_groups.ts:29`, `crossed(out.grid, out.panes, false) > MAX_GROUPS_DOWN` replaced by `false` (and its argument `false` replaced by `true`): no spec splits a fourth group down in a single column, so the three-down limit never decides a refusal; the specs refuse the fourth across (line 24) and the tenth group (line 33, refused by `splitPane`'s own cap of 9).
  3. `workspace_card.ts:30`, regex `/^\/Users\/[^/]+/` replaced by `/\/Users\/[^/]+/` (anchor dropped): both specs with a `/Users/...` path start with it, so a path that contains `/Users/x` mid-string would be rewritten to `~` and no spec would notice.
- Directory run (`04-derive-dir.log`, `04-derive-dir.mutation.json`): killed 2,128; timeout 37; survived 702; no coverage 244; compile error 1,219; total score 69.59. Lowest: `look.ts` 0.00, `terminal_type.ts` 0.00 (61 no-coverage), `control_notes.ts` 21.74.
- Tool-versus-card differences: the card names two dependencies; three were needed. The card says "the docs list a `command` runner"; the docs also list `@stryker-mutator/tap-runner` (`docs/tap-runner.md`: "the built-in node test runner" produces its TAP output), and `tap` fits `node:test` specs run through `tsx`.
- CI: the script is not in `.pre-commit-config.yaml` or `.github/workflows/ci.yml`.

**Dispositions:** as above.

### status_and_blockers

status: complete

### artifact_payloads

Created: `stryker.config.json`, `scripts/mutate_changed.sh`, this report. Modified: `package.json`, `package-lock.json`, `.gitignore`, `WORKING_AGREEMENT.md`.

Sources: https://raw.githubusercontent.com/stryker-mutator/stryker-js/master/docs/configuration.md (also published at stryker-mutator.io/docs/stryker-js/configuration/; `testRunner`, `coverageAnalysis`, `mutate`, `checkers`, `tsconfigFile`, `concurrency`, `reporters`, `ignorePatterns`, `disableTypeChecks`, `tempDirName`, `timeoutMS`), https://raw.githubusercontent.com/stryker-mutator/stryker-js/master/docs/tap-runner.md, https://raw.githubusercontent.com/stryker-mutator/stryker-js/master/docs/typescript-checker.md, and `npm view @stryker-mutator/core` (10.1.1, node >=22.0.0). `--mutate` on the command line replaces the config file's value (configuration.md, "Command Line vs. Config File").
