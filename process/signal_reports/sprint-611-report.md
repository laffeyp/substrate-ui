# SIGNAL_REPORT — Sprint 611 (type-aware lint and the React hooks rules)

Logs: `runs/packaged/sprint-611-<stamp>/` (the stamp is in the directory name; files `01` to `10`, plus `before-suppress.json`).

## 1. Observed

### scope_confirmation

typescript-eslint's `recommended-type-checked` and the React hooks plugin's `rules-of-hooks` and `exhaustive-deps` are turned on as errors for `web/**/*.ts` and `web/**/*.tsx`, with today's reports held as baseline in `eslint-suppressions.json` beside the 125 `complexity` entries from sprint 609.

### work_performed

- Read the docs: typescript-eslint typed-linting (https://typescript-eslint.io/getting-started/typed-linting) shows `extends: [tseslint.configs.recommendedTypeChecked]` and `languageOptions.parserOptions.projectService: true`, from the `typescript-eslint` package (the installed `@typescript-eslint/eslint-plugin` 8.70.1 also exports `flat/recommended-type-checked`, but the docs name only the `typescript-eslint` package, so that is used). react.dev (https://react.dev/reference/eslint-plugin-react-hooks): "These rules are included in the recommended preset in eslint-plugin-react-hooks: exhaustive-deps ... rules-of-hooks ... component-hook-factories ..."; the preset carries the React Compiler diagnostics too, so the card's two-rule scope uses the plugin README's "fine-grained" form (`plugins: { 'react-hooks': reactHooks }`, `'react-hooks/rules-of-hooks': 'error'`; `node_modules/eslint-plugin-react-hooks/README.md`). ESLint bulk suppressions (https://eslint.org/docs/latest/use/suppressions): "Only rules configured as "error" are suppressed"; `--suppress-rule` may be repeated; `--fix` is recommended there and was not used (no source change).
- `npm install --save-dev typescript-eslint@8.70.1 eslint-plugin-react-hooks@7.1.1 --save-exact` (typescript-eslint peers `eslint ^10`, `typescript <6.1`; react-hooks 7.1.1 peers `eslint ^10`). The lockfile diff is 559 additions, 0 deletions.
- `eslint.config.mjs`: `tseslint.configs.recommendedTypeChecked` mapped onto `files: webFiles`; `projectService: true` and `tsconfigRootDir: import.meta.dirname` in the existing web block; `react-hooks` plugin and the two rules as `"error"`. `id-length`, `no-restricted-syntax`, `complexity` unchanged. `harness/**` stays in `ignores`.
- Suppressed the 694 reports with `--suppress-rule` once per rule that fired.
- `WORKING_AGREEMENT.md` "Dependency policy": one clause added for the two packages.

### signal_trace

None emitted (card: Emits none).

### signal_trace_tags

None.

## 2. Expected

No signals declared; none expected.

## 3. Delta

### dual_contract_self_grade

**signal contract:** none declared. pass.

**artifact contract:**

- `eslint.config.mjs` applies the type-checked config and two hooks rules to `web/**/*.ts`, `web/**/*.tsx` only; `harness/**` still ignored. pass.
- `eslint-suppressions.json` holds 125 `complexity` suppressions (compared with the pre-card copy: 125 before, 125 after). pass.
- `package.json`: `typescript-eslint` `8.70.1`, `eslint-plugin-react-hooks` `7.1.1` (exact). pass.

**command exit codes:**

| step | log | exit |
|---|---|---|
| `npm run lint` before | `01-lint-before.log` | 0, real 1.03 s |
| `npm install --save-dev ...` | `02-npm-install.log` | 0 |
| `npx eslint web/ -f json -o before-suppress.json` | `03-eslint-json.log` | 1 (694 reports), real 4.75 s |
| `npx eslint web/ --suppress-rule ...` | `04-suppress.log` | 0 |
| `npm run lint` after | `05-lint-after.log` | 0, real 4.34 s |
| `npm run build` | `06-build.log` | 1 at mypy: the five `server.py` errors named in the brief (lines 793, 810, 831, 6159, 6186); `tsc` steps before it passed |
| `npm run lint` (later build step) | `05-lint-after.log` | 0 |
| `npx vite build` | `07-vite-build.log` | 0 |
| plant 1, `git commit -m plant` | `08-plant1.log` | 1 |
| plant 2, `git commit -m plant` | `09-plant2.log` | 1 |
| `uvx pre-commit@4.7.0 run --all-files` | `10-precommit-all.log` | 0, ten hooks Passed |

Lint run time: 1.03 s before (syntax rules only), 4.34 s after (type-aware, over the whole `web/` program).

**Plants** (each staged beside the card's other changed files, then `git reset -q HEAD` and the plant file restored; `git diff` on both plant files is empty):

- Plant 1, `web/vm/kinds.ts` `fetch("x");` unawaited: `eslint...................................................................Failed`, `55:3  error  Promises must be awaited, end with a call to .catch, ... @typescript-eslint/no-floating-promises`, `[pre-commit] BLOCKED`, exit 1.
- Plant 2, `web/app/ActivityLine.tsx` `useEffect` reading `props.label` with `[]`: `eslint...................................................................Failed`, `113:6  error  React Hook useEffect has a missing dependency: 'props.label'. Either include it or remove the dependency array  react-hooks/exhaustive-deps`, exit 1.

**suppressions added, per rule (all 15 rules, 694 reports; top ten shown, total file now 819 entries with the 125 `complexity`):**

| count | rule |
|---|---|
| 281 | @typescript-eslint/no-floating-promises |
| 166 | @typescript-eslint/unbound-method |
| 79 | @typescript-eslint/no-base-to-string |
| 34 | @typescript-eslint/no-unsafe-member-access |
| 33 | @typescript-eslint/no-unnecessary-type-assertion |
| 27 | react-hooks/exhaustive-deps |
| 20 | @typescript-eslint/no-unsafe-assignment |
| 16 | @typescript-eslint/no-unsafe-enum-comparison |
| 15 | @typescript-eslint/require-await |
| 12 | @typescript-eslint/no-unused-vars |

Remaining: 5 `no-unsafe-argument`, 3 `no-explicit-any`, 1 each `no-unused-expressions`, `no-unsafe-return`, `restrict-template-expressions`. `react-hooks/rules-of-hooks`: 0 reports. 109 files carry at least one report. No fatal (parse or project-service) errors.

**overall:** pass.

### blackboard_append

Not written (the brief reserves BLACKBOARD.md to the Supervisor).

## 4. Hypothesis

### rubber_duck_observations

- The `react-hooks` `recommended` preset in 7.x includes React Compiler rules; only the two rules the card names are on. Recorded here.
- The card's "five errors" at mypy held exactly (five `server.py` lines).
- `npm run build` runs `rm -rf dist-main` as its own step; it ran as written.

### status_and_blockers

status: complete

### artifact_payloads

Changed files: `eslint.config.mjs`, `package.json`, `package-lock.json`, `eslint-suppressions.json`, `WORKING_AGREEMENT.md`, this report. Diffs are in the working tree.
