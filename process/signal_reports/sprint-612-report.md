# SIGNAL_REPORT — Sprint 612 (ESLint over harness/)

Logs: `runs/packaged/sprint-612-20261203T215003/` (files `01` to `06`, plus `before-suppress.json`).

## 1. Observed

### scope_confirmation

`harness/` (197 `.ts` files outside `harness/fixtures/`) is linted with `id-length`, `complexity` at 10 and `recommended-type-checked`; `harness/fixtures/**` is the only harness path left in `ignores`; `lint` is `eslint web/ harness/`; today's harness reports are the baseline.

### work_performed

- Docs read: ESLint configuration files (https://eslint.org/docs/latest/use/configure/configuration-files): "When ignores is used without any other keys (besides name) in the configuration object, then the patterns act as global ignores ... patterns in global ignores can match directories (dir/) in addition to ..."; a `files` plus `ignores` object scopes a config to a path. typescript-eslint parser page (https://typescript-eslint.io/packages/parser) lists `projectService?: boolean | ProjectServiceOptions`; with `true` the service takes each file's nearest `tsconfig.json`, which for `harness/**` is `harness/tsconfig.json` (extends the root one, `include: ["."]`). No fatal or project-service error across the 197 files confirms it.
- `eslint.config.mjs`: `harnessFiles = ["harness/**/*.ts"]`; the type-checked configs and the `id-length`/`complexity` block now apply to `web` and `harness`; the hooks rules and `no-restricted-syntax` moved into a second block scoped to `web/` only (same settings); the global `ignores` entry `harness/**` became `harness/fixtures/**`.
- `package.json`: `"lint": "eslint web/ harness/"`.
- Searches: `harness/` has no `.tsx`, and no `react`, `useEffect`, `useState` or `useRef` import, so the hooks rules stay on `web/`. No harness file mentions `EnvelopeKind`, while 128 raw envelope-kind string literals occur in 58 harness files, so the kind ban is left to `web/` (applying it would flag 128 uses the gates make on purpose, by comparing the wire strings).
- Suppressed the 1345 reports with `--suppress-rule` per rule.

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

- `grep -n '"lint"' package.json` shows `12:    "lint": "eslint web/ harness/",`. pass.
- `eslint.config.mjs` ignores `harness/fixtures/**` and not `harness/**`. pass.
- No file under `harness/` changed (`git diff --stat -- harness` empty); `web/` suppression entries equal the pre-card copy (130 web files, compared key by key). pass.

**command exit codes:**

| step | log | exit |
|---|---|---|
| `npx eslint harness/ -f json -o before-suppress.json` | `01-eslint-json.log` | 1 (1345 reports in 186 of 197 files, 0 fatal), real 3.31 s |
| `npx eslint harness/ --suppress-rule ...` | `02-suppress.log` | 0 |
| `npm run lint` | `03-lint.log` | 0, real 6.97 s |
| `npx tsc -p harness` | `04-tsc-harness.log` | 0 |
| plant `const z = 1;` in `harness/shakeout/csp_holds.ts`, `git commit -m plant` | `05-plant.log` | 1 |
| `uvx pre-commit@4.7.0 run --all-files` | `06-precommit-all.log` | 0, ten hooks Passed |

Lint run time: 4.34 s before (web only, sprint 611's `05-lint-after.log`), 6.97 s after (web and harness).

**Plant refusal:** `eslint...................................................................Failed`, with `85:7   error  Identifier name 'z' is too short (< 2)  id-length` (staged beside every file changed so far, then `git reset -q HEAD`, file restored, `git diff` empty). The same run also printed three earlier findings in that file (`16:38 'Page' is defined but never used`, `32:13 Identifier name 'w' is too short`, `85:7 'z' is assigned a value but never used`): once a file's suppressed count for a rule is exceeded, ESLint reports every violation of that rule in the file, not only the new one.

**suppressions added for `harness/` (1345; top ten):**

| count | rule |
|---|---|
| 287 | @typescript-eslint/no-unsafe-member-access |
| 218 | @typescript-eslint/no-unnecessary-type-assertion |
| 168 | id-length |
| 157 | @typescript-eslint/no-unsafe-call |
| 155 | @typescript-eslint/no-floating-promises |
| 124 | complexity |
| 80 | @typescript-eslint/no-explicit-any |
| 53 | @typescript-eslint/no-unsafe-assignment |
| 25 | @typescript-eslint/require-await |
| 22 | @typescript-eslint/no-unsafe-return |

Remaining: 15 `restrict-template-expressions`, 13 `no-unused-vars`, 11 each `no-base-to-string` and `no-unsafe-argument`, 2 each `unbound-method` and `no-require-imports`, 1 each `prefer-const` and `restrict-plus-operands`. The three `eslint-disable-line @typescript-eslint/no-explicit-any` comments (`editor_follow.ts:31`, `editor_inspector.ts:60`, `:86`) are live and silence their lines; they remain unchanged.

**overall:** pass.

### blackboard_append

Not written (reserved to the Supervisor).

## 4. Hypothesis

### rubber_duck_observations

- Missing pair, order, vocabulary, payload, timing, tone: none.
- Card text "`harness/fixtures/**`" vs ESLint: global ignore pattern as written matched; fixtures files are skipped (`197` linted files equals the card's count).

### status_and_blockers

status: complete

### artifact_payloads

Changed files: `eslint.config.mjs`, `package.json`, `eslint-suppressions.json`, this report. Diffs are in the working tree.
