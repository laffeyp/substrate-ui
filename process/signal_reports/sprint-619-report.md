# SIGNAL_REPORT — Sprint 619

Logs: `runs/packaged/sprint-619-20261203T2330/` (git-ignored), `01`-`04` plus `plant-<N>.log` (one per plant size) and `th-<value>.log` (threshold semantics probe), each command log ending `exit=<n>`. The JSON report of the last run is `.jscpd-report/jscpd-report.json` (git-ignored).

## 1. Observed

### scope_confirmation

> jscpd 4.3.0 is an exact-pinned dev dependency, configured in `.jscpd.json` over `web/`, `electron/`, `harness/` and the Python modules and `scripts/`, run in the `web` job as `npm run dup` with `threshold` 8.95, today's duplicated-lines percentage. A planted copy raises the percentage and fails the command; the smallest failing copy is 6 lines. No commit, no push, no BLACKBOARD edit.

### work_performed

- Read the card, the plan (D3), `ci.yml`, `package.json`, `WORKING_AGREEMENT.md` "Dependency policy" and `.gitignore`; read jscpd's documentation, `--help`, and the threshold code in `node_modules/@jscpd/finder/dist/index.js`.
- Ran `npm install --save-dev --save-exact jscpd@4.3.0`; compared the old and new `package-lock.json`: 84 packages added, no existing package's version changed, none removed.
- Wrote `.jscpd.json`, added the `dup` script, the CI step `Duplicate code (jscpd)` after the build, a "Dependency policy" line, and `.jscpd-report/` to `.gitignore`.
- Measured the tree, set the threshold, planted copies of 40, 30, 20, 10, 8, 6, 5 and 4 lines of `records()` in `web/app/derive/records.ts` as `web/app/zz_plant_dup.ts`, removed the plant after each run.

### signal_trace

None. Configuration and a dev dependency only.

### signal_trace_tags

None.

## 2. Expected

> `Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

- jscpd on npm, https://www.npmjs.com/package/jscpd (registry metadata at https://registry.npmjs.org/jscpd read directly): dist-tags `latest` 5.4.3 (2026-11-08), `latest-4` 4.3.0 (2026-08-13), license MIT. The 5.x README states: "jscpd v5 is the Rust engine - a self-contained binary, no Node.js runtime. The TypeScript engine (v4: Node.js API, LevelDB/Redis stores) is maintained on the `master-v4` branch and published as `jscpd@4`." The card says 4.x, so 4.3.0 is pinned and 5.x is not used; see below.
- jscpd 4 README, https://github.com/kucherenko/jscpd/blob/master-v4/apps/jscpd/README.md, and `npx jscpd --help` for 4.3.0: config file `.jscpd.json` in the project root ("Put `.jscpd.json` file in the root of the projects"), keys in camelCase matching the options (`path`, `threshold`, `reporters`, `ignore`, `absolute`, `gitignore`, `minLines`, `minTokens`, `format`, `output`, `noTips`); defaults `minLines` 5, `minTokens` 50, `mode` mild, `reporters` console, `output` `./report/`, `gitignore` on ("Enabled by default"); `ignore`: "Glob patterns ... Patterns starting with `**/` match at any depth"; "Threshold: ... check if current level of duplications bigger than threshold jscpd exit with error." The `--help` text reads "in case duplications >= threshold jscpd will exit with error"; the README and `--help` disagree, and the code decides it (next item). `Exit code`: "By default, the tool exits with code 0 even when code duplications were detected" (a threshold error is separate).
- Threshold semantics, `node_modules/@jscpd/finder/dist/index.js:818`: `this.options.threshold < statistic.total.percentage` raises `ERROR: jscpd found too many duplicates (X%) over threshold (Y%)`. The comparison is strict and uses the percentage rounded to two decimals (`th-8.94.log`: threshold 8.94 exits 1; `th-8.95.log`, 8.96 and 9: exit 0). So `threshold` equal to today's rounded figure passes, and the first rounded figure above it fails. The README's "bigger than" is right; `--help`'s ">=" is not.

### Measurement (`01`, `02`)

435 files, 47014 lines, 486 clones, 4207 duplicated lines: 8.95% of lines (4207/47014 = 8.948%), 9.65% of tokens. By format (files / lines / clones / duplicated lines):

| Format | Files | Lines | Clones | Duplicated lines |
| --- | --- | --- | --- | --- |
| typescript | 344 | 36225 | 466 | 4022 (11.1%) |
| tsx | 39 | 5302 | 6 | 46 (0.87%) |
| javascript | 39 | 2633 | 13 | 118 (4.48%) |
| python | 13 | 2854 | 1 | 21 (0.74%) |
| Total | 435 | 47014 | 486 | 4207 (8.95%) |

`threshold` is 8.95. Five largest clones (JSON report, first file / second file, line ranges as the report gives them):

1. typescript, 22 lines: `harness/shakeout/editor_find.ts` 56-77 and `harness/shakeout/session_hunks.ts` 21-64.
2. python, 22 lines: `signals_gen.py` 393-414 and `signals_gen.py` 372-393.
3. typescript, 21 lines: `harness/shakeout/language_lens_bars.ts` 14-34 and `harness/shakeout/language_lens_views.ts` 15-35.
4. typescript, 20 lines: `harness/shakeout/tool_delegate_many.ts` 20-39 and `harness/shakeout/lib/tool_flow.ts` 28-47.
5. typescript, 20 lines: `harness/shakeout/slash_choice_keys.ts` 20-39 and `harness/shakeout/slash_tab_complete.ts` 26-39.

### Plant resolution (`plant-<N>.log`)

The plant is the first N lines of `records()` (`web/app/derive/records.ts` lines 95-134, a 40-line function), copied into the new file `web/app/zz_plant_dup.ts`:

| N | Clones | Duplicated lines | Total % | Exit |
| --- | --- | --- | --- | --- |
| 40 | 487 | 4246 | 9.02 | 1 (`over threshold (8.95%)`) |
| 30 | 487 | 4236 | 9.00 | 1 |
| 20 | 487 | 4226 | 8.98 | 1 |
| 10 | 487 | 4216 | 8.97 | 1 |
| 8 | 487 | 4214 | 8.96 | 1 |
| 6 | 487 | 4212 | 8.96 | 1 |
| 5 | 486 | 4207 | 8.95 | 0 |
| 4 | 486 | 4207 | 8.95 | 0 |

The smallest copy that fails is 6 lines (94 more duplicated tokens than the tree). A 5-line copy is not found as a clone at all: the clone count stays at 486. The gate's resolution is therefore jscpd's own detection floor (`minLines` 5 with `minTokens` 50), not the threshold: one more detected clone adds at least 5 duplicated lines to 4207, which moves the rounded percentage from 8.95 to 8.96. The plant file is removed (`ls web/app/zz*` finds nothing; `git status` shows none).

### What did not hold as the card wrote it

- The card says "current 4.x release"; npm's `latest` is 5.4.3, a Rust rewrite, so "current" and "4.x" differ. 4.3.0 (`latest-4`) is pinned as the card says; 5.x was not evaluated. Revisit if 4.x stops receiving releases.
- The gate measures a share of lines, not a count. Adding clean code raises the headroom (about 90 lines of new clones fit under 8.95% after 1000 clean lines are added), and removing a clone elsewhere lets a new one in. It still fails every new clone against today's tree, as the plant shows.
- Where the clones are: of 972 clone endpoints (486 clones, two files each), 924 are TypeScript files under `harness/`; the Python clone is inside `signals_gen.py`, a generated file. Generated files (`*.gen.ts`, `signals_gen.py`) are in the measured set because the card's ignore list does not exclude them.
- jscpd lists 39 files under `javascript` and 39 under `tsx`, and its total adds both rows. The entries under `javascript` that were read in the JSON report are `.tsx` paths (the tracked tree has no `.js` file in the measured paths except `harness/fixtures/code/aws4.js`, which is ignored), so jscpd counts the embedded JavaScript of `.tsx` files as a second format; the 8.95% therefore counts those lines in both rows. Nothing was done about it; the figure is what the tool reports for this configuration.
- `.gitignore` gained `.jscpd-report/` and `package.json` gained a `dup` script (`jscpd --config .jscpd.json`); the card lists both as allowed.
- `path` lists the six Python modules by name (plus `scripts`), not the repository root, so `tests/` Python files are not scanned; `format` is limited to typescript, tsx, javascript, jsx and python so that CSS, HTML and JSON under `web/` are not counted (the card names TypeScript and Python).
- `noTips: true` in the config removes the promotional lines jscpd prints after a run.

### dual_contract_self_grade

**signal contract:** `Emits` empty. Pass.

**artifact contract:**

- `.jscpd.json` exists; `threshold` is 8.95; `ignore` has `**/harness/fixtures/**`, `**/node_modules/**`, `**/web/dist/**`, `**/dist-main/**`, `**/_deprecated/**`. [pass]
- `process/signal_reports/sprint-619-report.md` exists with the percentage by format, the threshold, the five largest clones and the plant resolution. [pass]
- `package.json` has `"jscpd": "4.3.0"` in `devDependencies` (exact, no caret) and the `dup` script; `package-lock.json` updated (84 packages added, none changed); `ci.yml` has one step `Duplicate code (jscpd)`; `WORKING_AGREEMENT.md` "Dependency policy" has the line. [pass]
- No source file changed: `git status` lists only configuration, the lockfile, the signal reports and `.jscpd.json`. [pass]

**command exit codes:**

| Log | Command | Result |
| --- | --- | --- |
| `02` | `npm run dup` (the CI step's command) | exit 0; `4207 (8.95%)`, 486 clones [pass] |
| `plant-40` ... `plant-6` | `npm run dup` with the plant | exit 1; for 40 lines: `ERROR: jscpd found too many duplicates (9.02%) over threshold (8.95%)` [pass] |
| `plant-5`, `plant-4` | same, smaller copies | exit 0 (below detection floor) |
| `03` | YAML parse of `ci.yml` | exit 0; the `web` job lists `Duplicate code (jscpd)` after the build [pass] |
| `04` | `uvx pre-commit@4.7.0 run --all-files` | exit 0; 11 hooks passed [pass] |

Plant refusal line (`plant-40.log`): `ERROR: jscpd found too many duplicates (9.02%) over threshold (8.95%)`. Plant removed.

**overall:** pass.

### blackboard_append

Not written (the card forbids editing BLACKBOARD). Proposed for the Supervisor:

```
- **2026-12-03 agent-resolved** — jscpd major and threshold. Decision: jscpd 4.3.0 (the 4.x the card names; npm latest is the 5.x Rust rewrite); threshold 8.95, today's rounded duplicated-lines percentage; jscpd fails only when the rounded figure is strictly above it. Grounds: project — card 619; SDD — n/a; practice — @jscpd/finder 4.3.0 index.js line 818 (`threshold < percentage`), jscpd 4 README. Revisit if: 4.x stops receiving releases, or the refactor stages move code (the percentage then changes with the tree; lower the threshold with each reduction).
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** none fired; the signal trace is empty by contract.

**Observations:**

- Payload anomaly: `--help` and the README disagree on `>=` versus `>`; the code (strict `<`) settled it by test, not by reading either text.
- Vocabulary gap: none.
- Timing: the run takes 2.2-2.5 s (`time:` line of each log).

**Dispositions:** the `--help` text disagreement is `resolved-here` (probed at thresholds 8.94, 8.95, 8.96, 9); the major-version question (4 versus 5) is `recorded` above.

### status_and_blockers

`status: complete`

### artifact_payloads

Files changed: `.jscpd.json` (new), `package.json` (`jscpd` 4.3.0, `dup`), `package-lock.json`, `.github/workflows/ci.yml` (one step), `WORKING_AGREEMENT.md` (one line), `.gitignore` (`.jscpd-report/`), `process/signal_reports/sprint-619-report.md` (this file). The contents are on disk at those paths.
