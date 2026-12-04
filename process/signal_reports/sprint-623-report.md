# SIGNAL_REPORT — Sprint 623

Logs: `runs/packaged/sprint-623-20261203T2250/` (git-ignored), each ending `exit=<n>`, run under bash with `set -o pipefail` and Node 22.23.5 first on `PATH` (the 22.x line CI resolves to; knip 6.51.0's `engines.node` is `^20.19.0 || >=22.12.0`).

## 1. Observed

### scope_confirmation

> Add knip as an exact-pinned dev dependency with a `knip.jsonc`, entries as the card names them, every first-run finding held in the ignore configuration with a reason and grouped by kind, and run it as a CI step in the `web` job before the build. The CI command must exit 0 on the tree and exit non-zero on a planted unused export. No source file changes, nothing fixed or deleted. No commit, no push, no BLACKBOARD edit.

### work_performed

- Read knip's documentation (sources below), installed `knip@6.51.0` (`npm install --save-dev --save-exact`), and ran it with a config holding only `entry` and `project` to get the first-run counts.
- Wrote `knip.jsonc` with the entries, the `project` globs, and one ignore per finding, each under a comment giving its reason, grouped by kind.
- Added the script `"knip": "knip --no-progress"` to `package.json` and the step "Dead code and dependencies (knip)" to the `web` job in `ci.yml`, directly before the Build step.
- Planted `export function zzPlantUnused(): number { return 1; }` in `web/app/derive/anchor.ts`, ran the command, and restored the file from a copy taken before.
- Added the knip entry to "Dependency policy"; ran the YAML parse and `uvx pre-commit@4.7.0 run --all-files`.

### signal_trace

None (`Emits` empty).

### signal_trace_tags

None.

## 2. Expected

> `Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

Read from the knip repository's documentation sources (the pages knip.dev renders), at `main`, with the installed `node_modules/knip/schema.json` checked for the option names:

- Configuration: https://knip.dev/reference/configuration (source: https://raw.githubusercontent.com/webpro-nl/knip/main/packages/docs/src/content/docs/reference/configuration.md). `entry` and `project` ("Array of glob patterns", `!` negates); `ignoreFiles` ("exclude from the 'Unused files' section only"); `ignoreDependencies`; `ignoreBinaries`; `ignoreIssues` (keys are file globs, values are arrays of issue types: "ignoring specific issues (like unused exports) in generated files while still reporting other issues in those same files"); `ignoreExportsUsedInFile` ("when something is also no longer used internally, it will be reported as unused"); JSONC: "Use JSONC if you want to use comments and/or trailing commas", with `"$schema": "https://unpkg.com/knip@6/schema-jsonc.json"`.
- CLI: https://knip.dev/reference/cli (source `.../reference/cli.md`). Default config locations include `knip.jsonc`; exit codes `0` no issues, `1` "Knip ran successfully, but there is at least one lint issue", `2` bad input or internal error; `--include` and `--exclude` take issue types (`files`, `dependencies`, `unlisted`, `binaries`, `exports`, `types`, `enumMembers`, ...); `--no-exit-code`, `--max-issues`.
- Script parsing: https://knip.dev/features/script-parser. `package.json` `scripts` are parsed: "The first positional argument is usually an entry file", and `node --loader tsx server.ts` adds `server.ts`. Measured: this covers `npx tsx harness/...` (below).
- npm: `knip` latest 6.51.0, modified 2026-12-03; installed exact.

### First run: only `entry` (the scope's six patterns plus the 140 harness scripts) and `project` (`web/**/*.{ts,tsx}`, `electron/**/*.ts`, `harness/**/*.ts`), no ignores (logs `02`, `03`)

Exit 1. Counts by kind (symbols or files, from `--reporter json`; files-with-findings in parentheses where the text report counts those):

| Kind | Count |
| --- | --- |
| Unused files | 29 |
| Unused dependencies | 7 (`@codemirror/lang-css`, `lang-html`, `lang-javascript`, `lang-json`, `lang-markdown`, `lang-python`, `@codemirror/legacy-modes`) |
| Unused devDependencies | 2 (`@electron/notarize`, `@typescript-eslint/eslint-plugin`) |
| Unlisted dependencies | 2 (`@lezer/highlight`, in `web/app/editor/Centre.tsx` and `web/reveal/transcript/ToolText.tsx`) |
| Unlisted binaries | 6 (`uv`: `package.json` and five `harness/shakeout/*.ts` files) |
| Unused exports | 62 (35 files) |
| Unused exported types | 162 (28 files) |
| Unused exported enum members | 56 (2 files: `electron/signals.gen.ts` 40, `web/vm/signals.gen.ts` 16) |

With `ignoreExportsUsedInFile: true` added (an export its own file also uses is not reported): exports 62 to 7, types 162 to 28, the rest unchanged (log `04`, from a copy of the config in the session scratch directory). The 7 exports are `withTiming`, `lineCount`, `TWEAK_PROPS`, `openExport`, `SessionController` and two in `*.gen.ts`.

### Entry list

`knip.jsonc` `entry`: `web/reveal.ts`, `electron/main.ts`, `electron/preload.ts`, `web/reveal/__tests__/*.spec.ts`, `web/app/__tests__/*.spec.ts`.

### What did not hold as the card wrote it

- **The card's entry list names `web/vm/tools/check-vocabulary-parity.ts` and every `harness/` script `package.json` runs. They are not in `knip.jsonc`.** A config that listed all of them (141 files; saved as `knip.jsonc.explicit-entries` in the log folder) drew 141 configuration hints, `Remove redundant pattern from knip.jsonc -> entry`, one per file (log `05-hints-explicit.log`): knip already took each from `package.json`'s `scripts` through its script parser. The 141 hints are the evidence that all 141 are entry files. `knip.jsonc`'s comment says so. The content assertion "the config lists every entry file named in the scope" holds literally for `web/reveal.ts`, `electron/main.ts`, `electron/preload.ts` and the two spec globs, and by knip's own report for `web/vm/tools/check-vocabulary-parity.ts` and the 140 harness scripts.
- The card asks for each finding to be held "with a reason (a `//` comment in a `knip.jsonc`)". Unused exports cannot be held by name: `ignoreIssues` maps a file glob to issue types, so a held export turns off the `exports` or `types` check for the whole file. The files held this way are `web/vm/index.ts`, `web/reveal/transcript/index.ts`, `web/vm/kinds.ts`, `web/app/derive/search.ts`, `harness/shakeout/lib/flow.ts`, `harness/shakeout/lib/multipane.ts`, `web/app/App.tsx`, `web/app/state/dialogs.ts`, and `**/*.gen.ts`; a new dead export in one of them is not reported. The plant sits in `web/app/derive/anchor.ts`, which has no hold, so it is reported.
- `ignoreExportsUsedInFile: true` is a choice not in the card (a documented option the card's Verify line names). It drops 55 exports and 134 types that their own files use. Recorded below.
- The first run drew no configuration hints other than the 141 above.

### Ten notable findings

1. `withTiming` (`harness/shakeout/lib/flow.ts:22`), `lineCount` (`harness/shakeout/lib/multipane.ts:39`), `openExport` (`web/app/state/dialogs.ts:41`) and `TWEAK_PROPS` (`web/app/App.tsx:134`): each name appears once in `web/`, `harness/` and `electron/`, at its definition. Dead.
2. `@lezer/highlight` is imported by two files and declared nowhere; it resolves through `@codemirror/language`.
3. Seven `@codemirror/lang-*` and `legacy-modes` packages sit in `dependencies` (pinned by the policy) and no file imports them; `@codemirror/language-data` loads them.
4. `@typescript-eslint/eslint-plugin` is declared and `eslint.config.mjs` imports only `@typescript-eslint/parser` and `typescript-eslint`.
5. `@electron/notarize` is reached only through electron-builder's `mac.notarize: true`.
6. 29 harness files no `package.json` script runs: six need a live model or Claude Code (`handoff_live`, `topologies_live`, ...), three are probes, seven measure the running app, ten are single-sprint gates never added to `gates:electron` (including `renderer_crash_recovery.ts`, sprint 528, and `long_session_open.ts`, sprint 523), one renders design frames, two are helpers.
7. `web/vm/index.ts` re-exports `SessionController` and 14 types that no file imports through the barrel.
8. `web/reveal/transcript/index.ts` re-exports `TranscriptProps`, which nothing imports from it.
9. `electron/signals.gen.ts` has 40 unused enum members and `web/vm/signals.gen.ts` 16: the generator emits the whole vocabulary.
10. `harness/shakeout/lib/flow.ts` exports `RunResult`, which `report.ts` defines and `flow.ts` itself only imports.

### dual_contract_self_grade

**signal contract:** `Emits` empty. Pass.

**artifact contract:**

- `knip.jsonc` exists (JSONC, so reasons are comments) and holds the six entry patterns, `project`, and the ignores each under a reason comment. [pass for existence; the entry assertion is as above]
- `package.json`: `"knip": "6.51.0"` in `devDependencies` (exact) and the script `knip`. `package-lock.json`: 61 packages added beyond c8's 28 (89 added in the worktree against `HEAD`, none changed, none removed). `ci.yml`: one step before Build. `WORKING_AGREEMENT.md`: "Dependency policy" bullet. [pass]
- No source file changed: `git status` lists none under `web/`, `electron/`, `harness/`; `web/app/derive/anchor.ts` equals its pre-plant copy. [pass]

**command exit codes:**

| Log | Command | Result |
| --- | --- | --- |
| `01` | `npm install --save-dev --save-exact knip@6.51.0` | exit 0 |
| `02`, `03` | `npx knip --no-progress --reporter compact` / `--reporter json`, config with `entry` and `project` only | exit 1; counts above |
| `05` | the same with 141 explicit entries and the held findings | exit 0; 141 hints |
| `06` | `npx knip --no-progress` with the baseline and the short entry list | exit 0, no output |
| `07` | `npm run knip` | exit 0 |
| `08` | plant `zzPlantUnused` in `web/app/derive/anchor.ts`; `npm run knip` | exit 1: `Unused exports (1)` / `zzPlantUnused  function  web/app/derive/anchor.ts:182:17`; restored |
| `09` | YAML parse of `ci.yml` | exit 0; the knip step sits between "Coverage of changed lines (diff-cover, LCOV)" and "Build (tsc, eslint, vite)" |
| `10` | `uvx pre-commit@4.7.0 run --all-files` | exit 0; 11 hooks passed |

**overall:** pass, with the entry-list deviation above.

### blackboard_append

Not written (the card forbids editing BLACKBOARD). Proposed:

```
- **2026-12-04 agent-resolved** — knip: report an export that its own file also uses? Decision: no (`ignoreExportsUsedInFile: true`). Grounds: project — card 623 names the option in its Verify line; SDD — n/a; practice — knip docs (reference/configuration): with it, "when something is also no longer used internally, it will be reported as unused"; measured: 62 exports and 162 types drop to 7 and 28, a plant unused everywhere is still reported. Revisit if: an export used only in its own file should lose its `export` keyword as policy.
- **2026-12-04 agent-resolved** — knip entry list: name the 141 package.json-run files? Decision: no; knip reads them from `scripts`. Grounds: practice — knip.dev/features/script-parser; measured: listing them drew 141 "redundant pattern" hints. Revisit if: a script runs a harness file through a form knip does not parse.
- **2026-12-04 built** — Sprint 623 closed. Files: knip.jsonc, package.json, package-lock.json, .github/workflows/ci.yml, WORKING_AGREEMENT.md, process/signal_reports/sprint-623-report.md.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** none fired; the signal trace is empty by contract.

**Observations:**

- Payload anomaly: 29 files held as unused are not unused in intent; they are run by hand. Disposition: `recorded` (reasons in `knip.jsonc`).
- Missing pair: none. Order, timing, tone: none.
- Vocabulary gap: none.
- The per-file holds in `ignoreIssues` also silence future dead exports in those nine files. Disposition: `deferred`; re-visit when the four genuinely dead exports in finding 1 are removed, after which the hold on `flow.ts`, `multipane.ts`, `App.tsx`, `dialogs.ts` can go.

### status_and_blockers

`status: complete`

### artifact_payloads

Files created: `knip.jsonc`, `process/signal_reports/sprint-623-report.md`. Files modified: `package.json` (`knip` script, `knip` in `devDependencies`), `package-lock.json`, `.github/workflows/ci.yml` (one step, a comment above it), `WORKING_AGREEMENT.md` (one bullet). Contents are on disk at those paths.
