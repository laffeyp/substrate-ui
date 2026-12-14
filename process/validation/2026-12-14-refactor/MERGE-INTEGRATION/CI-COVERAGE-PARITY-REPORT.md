# CI coverage parity measurement

Completed 2026-12-14. Measurement only: no source, tests, workflows, thresholds, or user worktrees changed; no commits.

**Result: current head exceeds original pre-refactor main in all four aggregate coverage percentages using identical nyc instrumentation and scope.** It also exceeds the later corrective-stage baseline. This establishes aggregate coverage parity, not coverage equivalence for every moved behavior.

| Tree | Full SHA | Existing unit tests | Signals exit | Coverage command exit |
|---|---|---:|---:|---:|
| main | `0d7962b00b8b80cc319f68f0dd22af5aa1ac8ec0` | 372/372 pass; 0 fail/skip/cancel | 0 | 1 |
| corrective | `c0ad485763b0237105334a6135413ce1d516924b` | 482/482 pass; 0 fail/skip/cancel | 0 | 0 |
| current | `34f35c8c44e961b5a5b244dcd848348f32d6a68c` | 483/483 pass; 0 fail/skip/cancel | 0 | 0 |

Main coverage exit 1 is exclusively the unchanged current nyc floors rejecting historical coverage (45 statements / 36 branches / 36 functions / 46 lines). Its 372 existing tests passed, and all JSON/LCOV reports were emitted. No assertion was weakened and the failing coverage exit is retained.

| Metric | Original main covered/total (%) | Corrective c0ad covered/total (%) | Current covered/total (%) | Current minus main (percentage points) |
|---|---:|---:|---:|---:|
| statements | 4915/12110 (40.58%) | 5799/12442 (46.60%) | 6242/12549 (49.74%) | +9.16 |
| branches | 3289/9575 (34.34%) | 3663/9643 (37.98%) | 3840/9668 (39.71%) | +5.37 |
| functions | 765/2407 (31.78%) | 965/2554 (37.78%) | 1040/2569 (40.48%) | +8.70 |
| lines | 3934/8938 (44.01%) | 5128/10783 (47.55%) | 5548/10885 (50.96%) | +6.95 |

## Comparable execution

- Evidence root: `/private/var/folders/zy/6l9pgpls6fz1wmkf6m_5ct8m0000gn/T/ui-coverage-parity.i57ma5bu` (retained isolated worktrees, logs, JSON reports, full commands, and executable measurement script).
- Node 22.21.1, darwin arm64, used for every valid run. Isolated exact installation: `npm install --prefix <evidence-root>/node22 --no-audit --no-fund node@22.21.1`. PATH points to this Node for npm signals and child processes.
- All three trees installed their own committed lock via `npm ci --ignore-scripts --no-audit --no-fund`; all install exits 0. Install scripts were skipped because Electron binary downloads are unnecessary for these unit tests. Runtime modules resolve from each checkout’s own node_modules, not the current tree.
- nyc 18.0.0 is the single executable from the isolated current checkout, explicitly addressed as `<evidence-root>/current/node_modules/nyc/bin/nyc.js`. Its complete dependency tree comes from the current committed lock.
- Every checkout uses tsx 4.23.12 and TypeScript 5.9.3. No c8 metrics participate.
- The exact current `.nycrc.json` was copied byte-for-byte to `<evidence-root>/nyc-config.json` and explicitly passed with `--nycrc-path` for every tree. Same all-web TS/TSX include/exclude, parser plugins, extensions and check thresholds. Only output locations and additional JSON reporters were supplied on the CLI.
- Each tree’s own committed `test:unit:coverage` tsx test list was used, with globs expanded against that tree. Signals ran first. All selected assertions actually executed, as the spec logs and pass totals show.
- `--cwd` and all file arguments use canonical physical paths to avoid macOS `/var` versus `/private/var` path ambiguity.

Exact shared configuration:
```json
{
  "all": true,
  "include": ["web/**/*.ts", "web/**/*.tsx"],
  "exclude": ["**/__tests__/**", "web/dist/**", "**/*.gen.ts", "**/*.d.ts"],
  "extension": [".ts", ".tsx"],
  "parserPlugins": ["typescript", "jsx", "classProperties", "dynamicImport", "importMeta"],
  "reporter": ["text-summary", "lcovonly"],
  "report-dir": "coverage",
  "temp-dir": "coverage/.nyc",
  "check-coverage": true,
  "statements": 45,
  "branches": 36,
  "functions": 36,
  "lines": 46
}
```

Configuration SHA-256: `98558e8a9a4eb0500422a18854b43a86205cea3596a81fc258292e9f3f3b54e1`.

| Tree | Committed npm lock SHA-256 |
|---|---|
| main | `2d0c8f9634adeca55be9a02a4cba0e95370d1dedc0ae3f7a2d1f31f663ebb9a8` |
| corrective | `ae082b346cfeab9deed429ae1afb0c06763af948ae0c0e262b737d098fdf0608` |
| current | `ae082b346cfeab9deed429ae1afb0c06763af948ae0c0e262b737d098fdf0608` |

## Evidence and reproduction

- `measure.py`: full reproducible invocation construction; runs all three trees with the same Node/nyc/config.
- `{main,corrective,current}-provenance.json`: full SHA, exact command argv, Node/nyc/tsx versions, lock/config hashes, platform, signals/coverage exit codes.
- `{main,corrective,current}-install.log`, `*-signals.log`, `*-coverage.log`: actual command outputs and per-assertion results.
- `{main,corrective,current}-coverage/coverage-summary.json`: complete total and per-file numerators/denominators for statements, branches, functions, lines.
- Corresponding `coverage-final.json`, `lcov.info`, and `.nyc` raw data retained.

Run `python3 <evidence-root>/measure.py` to reproduce with the retained pinned installations. Each worktree is detached and isolated; no existing worktree was reset, cleaned, switched, or removed.

## Limitations and discarded attempt

- An initial Node25 attempt with noncanonical `/var` paths passed the tests but recorded zero executed coverage. Those logs and outputs are retained with `-node25-invalid` names and excluded from every result here. Both Node and physical paths were corrected before valid runs; no causal claim singles out one change.
- This is macOS arm64 Node22.21.1, whereas hosted CI is Linux Node22. Current percentages exactly match the recorded CI summary (49.74 / 39.71 / 40.48 / 50.96), supporting consistency; this is not a claim of identical operating environments.
- Each revision intentionally uses its existing unit tests, so the test count and covered denominator change. Module moves, transformed source maps and additional tests can alter counts. These are comparable aggregate metrics under one instrumentation method, not a per-file behavioral proof.
- Main is the whole-PR pre-refactor baseline. c0ad already contains the first modular refactor and only measures the later corrective stage.
- This report does not change CI policy or replace the separate paired execution/AST preservation audit.

## Contract and observation close

Artifact contract satisfied: three identical-tool measurements, JSON numerators/denominators, exact revision/config/tool provenance, complete logs and actual unit-test execution. No runtime model calls. Observation: all existing selected tests and vocabulary checks pass in all revisions; the historical baseline fails only today’s absolute coverage thresholds. No new signal vocabulary was authored. Rubber Duck check against the card: tests executed before reporting; coverage exits preserved; original and corrective baselines distinguished; no missing baseline test result or false pass.
