# SIGNAL_REPORT — Sprint 621

Logs: `runs/packaged/sprint-621-20261204T0000/` (git-ignored by `runs/packaged/sprint-*/`). Every run used Node 22.23.5 (installed with `npm install node@22.23.5` into the session scratch directory, nothing system-wide, put first on `PATH`), the 22.x line CI's `setup-node` `node-version: "22"` resolves to. This machine's own Node is v25.9.0.

## 1. Observed

### scope_confirmation

> Replace Node's order-dependent coverage merge with c8 and adopt it only if 20 identical runs give identical totals and an identical LCOV file; otherwise leave sprint 618's Node setup and report the mechanism. Separately, move the jscpd, spec-coverage and LCOV diff-cover steps of the `web` job before `npm run build`. Result: c8 gave identical totals but not an identical LCOV file, so it is not adopted and 618's setup stands; the step order is fixed. No commit, no push, no BLACKBOARD edit.

### work_performed

- Read the card, `process/signal_reports/sprint-618-report.md`, `package.json`, `ci.yml`, `.gitignore`, `WORKING_AGREEMENT.md` "Dependency policy"; read c8's README and GitHub's workflow documentation (below).
- Installed `c8@12.0.0` exact (`npm install --save-dev --save-exact`), rewrote `test:unit:coverage` to run through c8, and ran it 40 times (two sets of 20) plus per-spec diagnosis runs.
- Because the LCOV files were not identical, restored `package.json` and `package-lock.json` to their prior contents (`git diff package.json package-lock.json` is empty) and saved the c8 variant as `runs/packaged/sprint-621-20261204T0000/c8-variant.patch` (521 lines, both files).
- Moved the `web` job's Build step after the three measuring steps in `.github/workflows/ci.yml` and rewrote the two comments that said the opposite.
- Ran the plant and the other commands against the retained Node setup.

### signal_trace

None (`Emits` empty).

### signal_trace_tags

None.

## 2. Expected

> `Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

- c8 README (https://github.com/bcoe/c8, `README.md` on `main`; npm `latest` is 12.0.0, modified 2026-07-16, `engines.node` `^20.19.0 || ^22.12.0 || >=23`; its dependencies include `v8-to-istanbul` ^9, `istanbul-lib-coverage`, `istanbul-reports`, `foreground-child`): "Code-coverage using Node.js' built in functionality" (`NODE_V8_COVERAGE`); `--all` ("all files in directories specified with `--src` (defaults to `cwd`) that pass the `--include` and `--exclude` flag checks, will be loaded into the report. If any of those files remain uncovered they will be factored into the report with a default of 0% coverage"); `--src`, `-n/--include`, `-x/--exclude` (default: istanbuljs's default-exclude list, replaced when given); `-r/--reporter` (default `['text']`); `--reports-dir` (default `./coverage`); `--check-coverage` with `--lines`, `--branches`, `--functions`; "c8 can handle source-maps, for remapping coverage from generated code to original source files (useful for TypeScript, JSX, etc)"; `--temp-directory` defaults to `process.env.NODE_V8_COVERAGE`; `--clean` default true. The README says nothing about `tsx` or forked child processes; measured instead: with `c8 ... tsx --test <specs>` the LCOV `SF:` lines name the `.ts` and `.tsx` sources (not compiled output), and all 274 specs' processes contributed (`ℹ pass 274`).
- GitHub Actions expressions, status check functions (https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#status-check-functions; read from the `github/docs` repository source): "A default status check of `success()` is applied unless you include one of these functions"; `success()` returns true when all previous steps have succeeded. So every step after a failing one is skipped unless it sets `if: always()` or similar; the order of the steps is the only thing that decides whether the measuring steps run after a failed build.
- Node's merge mechanism, from sprint 618's report (`lib/internal/test_runner/coverage.js`, Node 22.23.5, lines 323-343 and 640-690): not re-read here; c8's results below are what is new.

### c8 measurement (script as run: `c8 --all --src web --include 'web/**' --exclude '**/__tests__/**' --exclude 'web/dist/**' --reporter=lcovonly --reporter=text-summary --reports-dir coverage --check-coverage --lines 41 --branches 78 --functions 70 tsx --test --test-reporter=spec <the two spec globs>`; thresholds there were placeholders under the measured level)

- Totals, identical in all 40 runs: lines 42.29% (8363/19772), branches 80.58% (2968/3683), functions 78.19% (886/1133); statements equal lines. Each run: `exit=0`, `ℹ pass 274`, `ℹ fail 0`. (`--exclude 'web/dist/**'` is needed locally, where a build leaves 119 compiled `.js` files under `web/dist/`; CI runs this step before the build, so none exist there.)
- Files measured with `--all`: 129 (88 `.ts`, 41 `.tsx`), against 63 in Node's report. The 41 `.tsx` files no spec loads count at 0%, which is why lines read 42% where Node reads 82% over loaded files only.
- First set of 20 runs (`run-01`-`run-20.log`, `runs-summary.tsv`): 20 identical totals; 14 distinct `shasum -a 256` values of `coverage/lcov.info`.
- Second set of 20 runs, each LCOV file kept (`set20/`): 20 identical totals; 17 distinct raw hashes; and 1 distinct hash of the covered sets (for every `DA`, `FNDA` and `BRDA` entry, whether its count is above zero).
- Mechanism of the byte differences: 131 of 24,386 counters differ across the saved files, none crossing zero. They sit in `web/vm/session_controller.ts` (88 entries), `web/vm/instrumentation/sdd.ts` (35) and a few in `signals.gen.ts` and `vocabulary.ts`, and are hit counts only, for example `FNDA:3351,trimStreamText` against `FNDA:3353`, `FNDA:50,beginBatch` against `FNDA:51`. Running each of the 57 spec files alone three times under c8 isolates one spec whose counts vary: `web/reveal/__tests__/batch_fold.spec.ts` (line 275 of `session_controller.ts`: 3348, 3349, 3348; line 1673: 21, 22, 21). It drives 30,000 envelopes through the controller, and the number of frames folded varies by one or two between runs. This is the spec's own execution count, not c8's merge: c8 counts what ran.

### What did not hold as the card wrote it

- **c8 is deterministic in totals and in which lines, branches and functions are covered, and is not deterministic in the bytes of the LCOV file.** The card's acceptance test is "identical totals and an identical LCOV file". The second half failed in both sets of 20 (14 and 17 distinct hashes). By the card's rule c8 is not adopted. The consequence for the gate's purpose: diff-cover reads whether a changed line's count is above zero, and no counter crossed zero in any compared file, so a diff-cover verdict would not flip. That is a finding for the Supervisor; it does not change what the card ordered.
- **Rest of the card stands as the note says:** `package.json`, `package-lock.json` and `WORKING_AGREEMENT.md` ("Dependency policy") are unchanged, no threshold is set, `test:unit` and `test:unit:coverage` are as 618 left them. `node_modules/` still holds the c8 packages from the install; the lockfile does not list them, so `npm ci` removes them.
- To adopt c8 anyway: `git apply runs/packaged/sprint-621-20261204T0000/c8-variant.patch`, then record c8 12.0.0 in "Dependency policy" and set the thresholds to the measured levels rounded down (lines 42, branches 80, functions 78 on Node 22.23.5). The `.gitignore` already covers `coverage/`; c8's `lcovonly` writes the same `coverage/lcov.info` path, so `ci.yml`'s diff-cover step needs no change. A repeatable LCOV file would need `batch_fold.spec.ts` to run a fixed number of frames; that is a spec change outside this card.
- The plant added six lines (a blank line, then a five-line function), not five; diff-cover counted the function's lines as 182-187.
- Under the retained Node setup the totals on this run were lines 82.04, branches 82.19, functions 76.80 (log `20`), inside 618's measured range.

### dual_contract_self_grade

**signal contract:** `Emits` empty. Pass.

**artifact contract:**

- `process/signal_reports/sprint-621-report.md` exists with c8's version, the totals and hashes of the runs, the thresholds (none set; reason above), the total coverage with `--all` and the file count. [pass]
- `package.json` pins c8 exactly: not applicable, c8 is not adopted (the card's own rule for a non-deterministic c8). [not applicable]
- In `ci.yml`'s `web` job the steps running `npm run dup` (index 7), `npm run test:unit:coverage` (8) and the LCOV diff-cover (9) come before `npm run build` (10). [pass]
- The steps keep their commands: `git diff` shows only the Build step's move and two comment blocks. [pass]

**command exit codes:**

| Log | Command | Result |
| --- | --- | --- |
| `run-01`-`run-20` | 20 runs of `npm run test:unit:coverage` under c8 | each exit 0, `ℹ pass 274`, `ℹ fail 0`; totals identical; 14 distinct LCOV hashes (`runs-summary.tsv`) [identical-LCOV criterion failed] |
| `set20/run-01`-`run-20` | 20 more, LCOV kept | each exit 0; totals identical; 17 distinct raw hashes; 1 covered-set hash |
| `20` | `npm run test:unit:coverage` after the restore (Node's setup) | exit 0; `ℹ pass 274`; `all files 82.04 / 82.19 / 76.80` [pass] |
| `21` | YAML parse of `ci.yml` with an assertion on step order | exit 0; jobs `server-tests`, `web`, `secrets`; order jscpd < coverage < diff-cover < build [pass] |
| `22` | `uvx diff-cover@12.0.0 coverage/lcov.info --compare-branch=origin/main --fail-under=90` (Node's LCOV) | exit 0; `web/vm/envelope_kinds.gen.ts (100%)`, `Coverage: 100%` [pass] |
| `23`-`24` | plant: exported untested function appended to `web/app/derive/anchor.ts`; coverage run (exit 0, 274 pass); diff-cover | diff-cover exit 1: `web/app/derive/anchor.ts (14.3%): Missing lines 182-187`, `Total: 8 lines, Missing: 6 lines, Coverage: 25%`; reverted, `git diff web/app/derive/anchor.ts` is empty [pass] |
| `25` | `uvx pre-commit@4.7.0 run --all-files` | exit 0; 11 hooks passed [pass] |

Plant refusal line (log `24`): `web/app/derive/anchor.ts (14.3%): Missing lines 182-187`, then `Failure. Coverage is below 90%.` The plant ran against Node's LCOV, because c8 is not adopted.

**overall:** partial. The step-order change and its checks pass; c8 failed the card's identical-LCOV test and is not adopted.

### blackboard_append

Not written (the card forbids editing BLACKBOARD). Proposed:

```
- **2026-12-04 agent-resolved** — Adopt c8 for client-spec coverage? Decision: no; sprint 618's Node setup stays. Grounds: project — card 621 ("Accept c8 only if it is deterministic: 20 consecutive runs ... identical totals and an identical LCOV file"); SDD — n/a; practice — 40 runs of c8 12.0.0 on Node 22.23.5: totals identical (42.29 / 80.58 / 78.19 with --all, 129 files), LCOV bytes 14 and 17 distinct hashes of 20, covered sets identical; the byte differences are hit counts from web/reveal/__tests__/batch_fold.spec.ts (30,000 envelopes, frame count varies by 1-2). Revisit if: the Supervisor accepts identical covered sets as the criterion (the patch is at runs/packaged/sprint-621-20261204T0000/c8-variant.patch), or batch_fold.spec.ts is made to fold a fixed frame count.
- **2026-12-04 built** — Sprint 621 closed partial. ci.yml web job: jscpd, client-spec coverage and LCOV diff-cover now precede the build.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** none fired; the signal trace is empty by contract.

**Observations:**

- Payload anomaly: LCOV hit counts vary run to run in one spec's controller path (above); not a coverage-tool fault.
- Vocabulary gap, missing pair, timing: none. A coverage run takes about 2.3 s of wall time under c8, 3.5 s under Node's setup (618).
- Other: with the build moved last, the `pre-commit` step (index 6) still precedes the measuring steps; a failure there still skips them. The card names the build only, so that step is where it was.

**Dispositions:**

- c8 adoption: `recorded` (agent-resolved entry above).
- Pre-commit ahead of the measuring steps: `deferred`; re-visit if the Supervisor wants the measuring steps independent of the hook list too.

### status_and_blockers

`status: complete-partial; deferred: c8 not adopted, LCOV bytes differ between identical runs (hit counts in batch_fold.spec.ts); re-visit: if the identical-covered-set criterion is accepted (apply c8-variant.patch) or the spec folds a fixed frame count.`

### artifact_payloads

Files changed: `.github/workflows/ci.yml` (the `web` job: Build step moved last; comments above jscpd rewritten), `process/signal_reports/sprint-621-report.md` (this file). `package.json`, `package-lock.json` and `WORKING_AGREEMENT.md` are unchanged. The contents are on disk at those paths.
