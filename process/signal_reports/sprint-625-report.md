# SIGNAL_REPORT — Sprint 625

## 1. Observed

### scope_confirmation

Add dependency-cruiser as an exact-pinned dev dependency, one rule `no-circular` over `web/`, `electron/` and `harness/` (not `harness/fixtures/`), today's cycles held in the tool's known-violations file, the check in the hook list and so in CI. No forbidden-edge rules. The card's version was not used as written: see "What did not hold".

### work_performed

- Installed `dependency-cruiser` 17.4.3 with `npm install --save-dev --save-exact` (`package.json`, `package-lock.json`).
- Wrote `.dependency-cruiser.cjs`: one rule `no-circular`, severity `error`, `to: { circular: true }`; `tsConfig` `tsconfig.json`; `tsPreCompilationDeps: true`; `harness/fixtures`, `web/dist`, `dist-main` excluded.
- Wrote `.dependency-cruiser-known-violations.json` with `npx depcruise-baseline web electron harness` (4 entries).
- Added `npm run cycles` (`depcruise web electron harness --config .dependency-cruiser.cjs --ignore-known`) and the hook `import-cycles` in `.pre-commit-config.yaml`; hook count in `WORKING_AGREEMENT.md` (two places, plus a new "Import-graph rules" dependency entry) and `.githooks/pre-commit` is thirteen.
- Planted a two-module cycle; the commit was refused by `import-cycles`; plant removed, index reset.

### signal_trace

None; the card's `Emits` is empty.

### signal_trace_tags

None.

## 2. Expected

`Emits` is empty. Expected: the check exits 0 on the tree with the known violations, and a planted cycle is refused at commit.

## 3. Delta

### Sources (Verify first)

dependency-cruiser documentation at the pinned tag v17.4.3 (fetched from raw.githubusercontent.com, `doc/` folder):

- `--ignore-known`, `depcruise-baseline`, the `baseline` reporter: https://github.com/sverweij/dependency-cruiser/blob/v17.4.3/doc/cli.md (sections "--ignore-known" and "depcruise-baseline"; default file `.dependency-cruiser-known-violations.json`; `depcruise-baseline src` assumes a `.dependency-cruiser.{js,cjs,json}`).
- `circular: true`, `via`/`viaOnly`, `dependencyTypesNot: ['type-only']`: https://github.com/sverweij/dependency-cruiser/blob/v17.4.3/doc/rules-reference.md ("circular", "`via` and `viaOnly`").
- `tsConfig`, `tsPreCompilationDeps`: https://github.com/sverweij/dependency-cruiser/blob/v17.4.3/doc/options-reference.md.
- The current (18.9.0) CLI doc, https://github.com/sverweij/dependency-cruiser/blob/main/doc/cli.md, says `--baseline` (from 18.3.0) replaces `depcruise-baseline` (now an alias) and adds `--baseline-mode shrink-only`. 17.4.3 has no `--baseline`; its command is `depcruise-baseline`, which the baseline is written with here.
- `depcruise --init` is interactive (https://github.com/sverweij/dependency-cruiser/blob/v17.4.3/doc/cli.md, "--init"); the config was written by hand from the rules and options references, one rule only.

The issue on type-only imports and `no-circular` is https://github.com/sverweij/dependency-cruiser/issues/695, "no-circular does not follow dependencyTypesNot: ['type-only'] over entire cycle". It is closed, not open: the maintainer closed it on 2023-12-28 with the fix in 16.0.0 (`viaOnly` with `dependencyTypesNot`, per the issue's last comment). 17.4.3 contains it. The `type-only` dependency type marks only explicit `import type` / `export type` (issue comment, and rules-reference "dependencyTypes").

### What did not hold as the card wrote it

1. The card's "verify the current release": 18.9.0 (published 2026-11-22) declares `engines.node` `^22||^24||>=26`, and its CLI refuses to start on this machine's default Node 25.9.0: `ERROR: Your node version (25.9.0) is not supported` (thrown by `src/cli/assert-node-environment-suitable.mjs`, no override). The hook would fail every commit here. 17.4.3 (published 2026-05-29, the last 17.x) declares `^20.12||^22||>=24`, which covers CI's Node 22 and Node 25. The pin is 17.4.3; the log of the 18.9.0 install is `01-npm-install.log`, the switch `02-npm-install-17.4.3.log`. Revisit if: the development machine moves to Node 24 or 26, then 18.x with `--baseline --baseline-mode shrink-only` is available.
2. The plan's "open issue" is closed (above).
3. The card asks for "the five shortest" cycles; four exist.

### Cycles today (log `03-first-run-no-known.log`, exit 4)

425 modules, 1632 dependencies cruised, 4 violations of `no-circular`, in two groups of three modules, all under `web/app/editor/`. An independent strongly-connected-components pass over the JSON output found the same 2 components (scratch script, not committed).

1. `Centre.tsx` -> `links.ts` -> `Centre.tsx` (length 2)
2. `EditorView.tsx` -> `Inspector.tsx` -> `EditorView.tsx` (length 2)
3. `EditorView.tsx` -> `Search.tsx` -> `EditorView.tsx` (length 2)
4. `Centre.tsx` -> `MarkdownView.tsx` -> `links.ts` -> `Centre.tsx` (length 3)

### Type-only imports in this repository

`tsPreCompilationDeps` false (the default) drops imports the compiler erases; true keeps them; `"specify"` keeps them and marks which exist only before compilation (options-reference). Measured on the same tree with each value:

| tsPreCompilationDeps | dependencies | type-only edges | pre-compilation-only edges | violations | components |
|---|---|---|---|---|---|
| false | 1539 | 0 | 0 | 4 | 2 |
| true | 1632 | 130 | 0 | 4 | 2 |
| "specify" | 1632 | 130 | 100 | 4 | 2 |

The repository is not affected by the issue: none of the 11 edges inside the two components is type-only or pre-compilation-only (checked under `"specify"`), so every standing cycle is a runtime import and `dependencyTypesNot`/`viaOnly` is not needed. `true` is kept: a future cycle made only of `import type` edges (93 more edges are in the graph than under false) is reported. Revisit if: a type-only cycle is wanted and allowed, then use a `viaOnly: { dependencyTypesNot: ["type-only"] }` rule as in rules-reference.

### dual_contract_self_grade

**signal contract:** `Emits` empty. Pass.

**artifact contract:**

- `.dependency-cruiser.cjs` exists; one rule `no-circular`, `severity: "error"`. [pass]
- `.dependency-cruiser-known-violations.json` exists, 2490 bytes, 4 entries. [pass]
- `process/signal_reports/sprint-625-report.md` (this file). [pass]
- `package.json`, `package-lock.json`, `.pre-commit-config.yaml` (hook `import-cycles`), `WORKING_AGREEMENT.md`, `.githooks/pre-commit` (thirteen, list updated) modified. [pass]
- `git status` after: no plant file remains (`ls web/app/zz_*` finds none). [pass]

**command exit codes** (logs in `runs/packaged/sprint-625-20261203T*/`, each ending `exit=<n>`):

| log | command | exit |
|---|---|---|
| `01` | `npm install --save-dev --save-exact dependency-cruiser@18.9.0` | 0 |
| `02` | `npm install --save-dev --save-exact dependency-cruiser@17.4.3` | 0 |
| `03` | `npx depcruise web electron harness --config .dependency-cruiser.cjs --output-type err`, no known-violations file | 4 (4 cycles) |
| `04` | `npx depcruise-baseline web electron harness` | 0 |
| `05` | `npm run --silent cycles` (the hook's command, `--ignore-known`) | 0: "no dependency violations found (425 modules, 1632 dependencies cruised); 4 known violations ignored" |
| `06` | `npx knip --no-progress` (the new dev dependency and config leave knip clean) | 0 |
| `07` | plant: `git commit -m plant` | 1 |
| `08` | `uvx pre-commit@4.7.0 run --all-files` | 0 (13 hooks passed) |

Plant refusal (`07-plant-commit.log`): `import-cycles....Failed` / `error no-circular: web/app/zz_plant_a.ts → web/app/zz_plant_b.ts → web/app/zz_plant_a.ts` / `x 1 dependency violations (1 errors, 0 warnings). 427 modules, 1634 dependencies cruised.` / `[pre-commit] BLOCKED — a hook above failed.` Every other hook passed or skipped (no Python staged). After it: `git reset -q HEAD`, then the two plant files removed.

**overall:** pass, with the pin at 17.4.3 instead of the current release.

### Other facts

- The `npm install` printed 25 vulnerabilities (19 moderate, 5 high, 1 critical), against the 21 of sprint 601's log. The new packages are not the cause: the `HEAD` lockfile alone audits at 25 today, the same 25 packages (sprint 627, logs `01` and `02`), and `dependency-cruiser` is in none of their dependency paths.
- The lockfile moved three root packages beyond the new ones: `acorn` 8.18.0 to 8.19.0, `ignore` 7.0.10 to 7.0.16, `semver` 7.8.5 to 7.8.6 (npm resolved them within existing ranges when adding the new package).
- CI needs no edit: the `web` job runs `uvx pre-commit@4.7.0 run --all-files` after `npm ci`, so `import-cycles` runs there.

### blackboard_append

Not written (the brief: no BLACKBOARD edits). Proposed `agent-resolved` entry for the Supervisor: dependency-cruiser pinned at 17.4.3, not 18.9.0. Grounds: project, `package.json` has no `engines` and the development machine's Node is 25.9.0; practice, the package's own `engines.node` and CLI guard. Revisit if: Node 24 or 26 becomes the default.

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** none fired; the trace is empty by contract.

**Observations:**

- Vocabulary gap: none.
- Payload anomaly: the "five shortest" cycles in the card; four exist. Recorded above.
- Timing surprise: none.

**Dispositions:** the version pin is recorded for the Supervisor; the other two need no action.

### status_and_blockers

`status: complete`

### artifact_payloads

The payloads are the files on disk: `.dependency-cruiser.cjs`, `.dependency-cruiser-known-violations.json`, and the edits to `package.json` (one `devDependencies` line `"dependency-cruiser": "17.4.3"` and the `cycles` script), `package-lock.json`, `.pre-commit-config.yaml`, `WORKING_AGREEMENT.md`, `.githooks/pre-commit`.
