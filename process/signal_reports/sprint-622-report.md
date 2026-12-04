# SIGNAL_REPORT — Sprint 622

Logs: `runs/packaged/sprint-622-20261203T2248/` (git-ignored by `runs/packaged/sprint-*/`), each ending `exit=<n>`. Every command ran under bash with `set -o pipefail` and Node 22.23.5 first on `PATH` (installed with `npm install node@22.23.5` into the session scratch directory; this machine's own Node is v25.9.0, and CI's `node-version: "22"` resolves to the 22.x line).

## 1. Observed

### scope_confirmation

> Adopt c8 12.0.0 for the client specs' coverage in place of Node's own coverage, using sprint 621's saved variant, with thresholds at the measured levels rounded down (lines 42, branches 80, functions 78); keep the LCOV diff-cover step pointed at c8's LCOV file; record c8 in "Dependency policy". The acceptance test is five identical totals and five identical covered-set hashes, a threshold-miss probe, and a planted untested function that diff-cover refuses. No commit, no push, no BLACKBOARD edit.

### work_performed

- Read c8's README at tag v12.0.0 (below) and `lib/commands/check-coverage.js`; applied `runs/packaged/sprint-621-20261204T0000/c8-variant.patch` with `git apply` (`package.json` +1/-1 and +1, `package-lock.json` +405) and changed the placeholder thresholds `--lines 41 --branches 78 --functions 70` to `--lines 42 --branches 80 --functions 78`.
- Ran `npm ci`, then five runs of `npm run test:unit:coverage`, keeping each LCOV file, and hashed each LCOV with every `DA`, `BRDA` and `FNDA` count reduced to 0 or 1 (`normalise.sh`, below).
- Ran the same command with `--lines 43`; ran diff-cover over c8's LCOV; planted an exported untested function in `web/app/derive/anchor.ts`, ran coverage and diff-cover, and restored the file from a copy taken before the plant.
- Rewrote the two comment blocks above the coverage and LCOV diff-cover steps in `.github/workflows/ci.yml` (they described Node's coverage and said uncovered files are not counted); no step's command changed. Added the c8 entry to "Dependency policy".
- Ran the YAML parse and `uvx pre-commit@4.7.0 run --all-files`.

### signal_trace

None (`Emits` empty).

### signal_trace_tags

None.

## 2. Expected

> `Emits` is empty; none expected, none fired. The specs' behaviour is unchanged: 274 passed, 0 failed in every run.

## 3. Delta

### Sources (Verify first)

- c8 README, tag v12.0.0: https://github.com/bcoe/c8/blob/v12.0.0/README.md (raw: https://raw.githubusercontent.com/bcoe/c8/v12.0.0/README.md). Options table: `-r, --reporter` (default `['text']`), `-o, --reports-dir, --report-dir` (default `./coverage`), `--all`, `--src`, `-n, --include`, `-x, --exclude`, `--check-coverage` ("check whether coverage is within thresholds provided", default false); the section "Checking for 'full' source coverage using --all"; `c8 --check-coverage --lines 100 npm test` "both run tests and check that coverage falls within the threshold provided", and "The above check fails if coverage falls below 100%"; `--lines`, `--functions`, `--branches` thresholds appear in its `c8 check-coverage --lines 95 --functions 95 --branches 95` example.
- Exit code on a missed threshold: `lib/commands/check-coverage.js` at v12.0.0 (https://raw.githubusercontent.com/bcoe/c8/v12.0.0/lib/commands/check-coverage.js), line 59 `process.exitCode = 1`. Measured: exit 1 (log `08`).
- The README does not state the exit code; the source and the measurement do.

### The five runs (`02`-`06`, LCOV copies `lcov-run1.info`-`lcov-run5.info`)

Each run: exit 0, `ℹ pass 274`, `ℹ fail 0`, and the same totals line: `Statements 42.29% (8363/19772)`, `Branches 80.58% (2968/3683)`, `Functions 78.19% (886/1133)`, `Lines 42.29% (8363/19772)`.

Covered-set hash (`07-covered-set-hashes.log`; `normalise.sh` in the log folder: for each `DA:line,count` keep `1` if count > 0 else `0`; for each `BRDA:line,block,branch,taken` the same on `taken` (`-` is 0); for each `FNDA:count,name` the same on count; every other line unchanged; `shasum -a 256` of the result):

| Run | raw LCOV sha256 (first 16) | covered-set sha256 |
| --- | --- | --- |
| 1 | 062b4f5d46b8e827 | ff6bb5c048cf9a9e7759a90040e5abc4421d4efb81dd30983b06a396a56b60df |
| 2 | 8fd7b4cb10a20b94 | ff6bb5c048cf9a9e7759a90040e5abc4421d4efb81dd30983b06a396a56b60df |
| 3 | 785e93bf0d967a56 | ff6bb5c048cf9a9e7759a90040e5abc4421d4efb81dd30983b06a396a56b60df |
| 4 | 3f5a85130046ddec | ff6bb5c048cf9a9e7759a90040e5abc4421d4efb81dd30983b06a396a56b60df |
| 5 | 21b78fdb95f0fdf5 | ff6bb5c048cf9a9e7759a90040e5abc4421d4efb81dd30983b06a396a56b60df |

Five identical totals, five identical covered-set hashes, five distinct raw hashes (hit counts in `web/reveal/__tests__/batch_fold.spec.ts`'s path, as sprint 621 found). The LCOV has 19,772 `DA` and 3,683 `BRDA` lines.

### Thresholds

`--check-coverage --lines 42 --branches 80 --functions 78` (measured 42.29 / 80.58 / 78.19, rounded down). The `--lines 43` probe (log `08`, same command, `--lines 43`): exit 1, `ERROR: Coverage for lines (42.29%) does not meet global threshold (43%)`.

### What did not hold as the card wrote it

- The card's "point the LCOV diff-cover step in `ci.yml` at c8's LCOV file" needed no change to the command: c8 with `--reports-dir coverage --reporter=lcovonly` writes `coverage/lcov.info`, the path the step already read (`SF:` lines are repo-relative, `SF:web/reveal.ts`). Only the comments above the two steps changed.
- The plant added six lines (a blank line and a five-line function); diff-cover reported `Total: 7 lines` because the plant sits beside one line of `web/vm/envelope_kinds.gen.ts`, which `HEAD` differs from `origin/main` by (`web/vm/envelope_kinds.gen.ts (100%)` also appears with no plant).
- `package-lock.json` gains 28 package entries and changes none (`git diff package-lock.json`: 28 added `node_modules/` keys, 0 removed).
- `--exclude 'web/dist/**'` stays in the script: a local build leaves compiled `.js` under `web/dist/` (sprint 621); CI runs this step before the build.

### dual_contract_self_grade

**signal contract:** `Emits` empty. Pass.

**artifact contract:**

- `package.json` has `"c8": "12.0.0"` (exact, no caret) and `test:unit:coverage` runs `c8 ... --check-coverage --lines 42 --branches 80 --functions 78 tsx --test ...`. [pass]
- `ci.yml`'s LCOV diff-cover step runs `uvx diff-cover@12.0.0 coverage/lcov.info ...`, c8's output path. [pass]
- `package-lock.json`, `WORKING_AGREEMENT.md` ("Dependency policy" bullet "Client-spec coverage (sprint 622)") modified. [pass]
- `process/signal_reports/sprint-622-report.md` exists with the five runs' totals, hashes, the normalising command and the thresholds. [pass]
- `test:unit` unchanged (`git diff package.json` touches only the `test:unit:coverage` line and adds `c8`). [pass]

**command exit codes:**

| Log | Command | Result |
| --- | --- | --- |
| `01` | `npm ci` | exit 0 |
| `02`-`06` | `npm run test:unit:coverage` x5 | each exit 0, 274 pass, 0 fail, identical totals |
| `07` | covered-set hashing of the five LCOVs | one distinct hash |
| `08` | same command with `--lines 43` | exit 1, names lines (42.29% vs 43%) |
| `09` | `uvx diff-cover@12.0.0 coverage/lcov.info --compare-branch=origin/main --fail-under=90` | exit 0, `Coverage: 100%` |
| `10`-`11` | plant `zzPlantUntested` in `web/app/derive/anchor.ts`; coverage (exit 0); diff-cover | exit 1 |
| `12` | YAML parse of `ci.yml` | exit 0; jobs `server-tests`, `web`, `secrets`; web steps in the order pre-commit, jscpd, coverage, LCOV diff-cover, build |
| `13` | `uvx pre-commit@4.7.0 run --all-files` | exit 0; 11 hooks passed |

Plant refusal line (log `11`): `web/app/derive/anchor.ts (33.3%): Missing lines 183-186`, `Failure. Coverage is below 90%.`, `Total: 7 lines, Missing: 4 lines, Coverage: 42%`. The file was restored from `anchor.ts.before-plant`; `git diff web/app/derive/anchor.ts` is empty.

**overall:** pass.

### blackboard_append

Not written (the card forbids editing BLACKBOARD). Proposed:

```
- **2026-12-04 agent-resolved** — Adopt c8 12.0.0 for client-spec coverage. Decision: yes, with `--all` over web/ and thresholds 42/80/78. Grounds: project — BLACKBOARD 2026-12-03 acceptance test (the gates read percentages and covered-or-not); SDD — n/a; practice — c8 README v12.0.0 and check-coverage.js (exit 1 on a miss); measured: five runs, identical totals (42.29 / 80.58 / 78.19) and one covered-set hash. Revisit if: a spec change makes batch_fold.spec.ts fold a fixed frame count (raw LCOV bytes would then also match), or the covered-set hash differs between runs.
- **2026-12-04 built** — Sprint 622 closed. Files: package.json, package-lock.json, .github/workflows/ci.yml, WORKING_AGREEMENT.md, process/signal_reports/sprint-622-report.md.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** none fired; the signal trace is empty by contract.

**Observations:**

- Payload anomaly: raw LCOV bytes still differ between runs (five distinct hashes); covered sets do not. Disposition: `recorded` (above).
- With `--all`, a changed line in a `.tsx` file no spec loads now counts as missing in diff-cover (0% there); before, it was not counted. This is stricter than 618's gate and follows from the card's "counts all of `web/`".
- Vocabulary gap, missing pair, timing, tone: none.

### status_and_blockers

`status: complete`

### artifact_payloads

Files changed: `package.json` (`test:unit:coverage` line, `c8` in `devDependencies`), `package-lock.json` (28 entries added), `.github/workflows/ci.yml` (two comment blocks), `WORKING_AGREEMENT.md` (one bullet), `process/signal_reports/sprint-622-report.md`. Contents are on disk at those paths.
