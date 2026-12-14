---
id: 2
card: test harness 1 T2
status: closed
pass_kind: tooling
---

# Sprint 2 — the harness's import contract, and lines at 100 columns

## scope

Three contracts start to hold:

1. Harness code imports a product module only when `harness/library/product_imports.json` names it (master plan ruling 16). Today the harness imports 23 product modules; the list holds exactly those, and the rule fails a new one.
2. ESLint fails a line over 100 columns (`max-len`).
3. ESLint's `id-length` allows only `_` as a short name (master plan section 1: names are full words).

Every line and name over the limit today is recorded in `eslint-suppressions.json`, so `npm run lint` passes now and fails on any new one. This is card T2 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`. The card's plan text names "part 2's harness rules" and a Node-test rule on `harness/gates/hosts/…`: those folders do not exist until stage 10, so in stage 1 the one list rule above stands for both, over today's paths.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `.dependency-cruiser.cjs`, `eslint.config.mjs`, `package.json` (scripts `lint` and `cycles`), all of each
- `eslint-suppressions.json`: its shape only (the first 40 lines)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push after each commit.

## the commits, in this order

1. **`harness/library/product_imports.json`.** A JSON array of repository paths, sorted, each the file a harness import resolves to today. Build it from the import graph: `npx depcruise harness --config .dependency-cruiser.cjs --output-type json`, keep each module under `harness/`, keep each of its dependencies whose resolved path starts `web/` or `electron/`, and list each such path once. Today's count is 23 (from `git ls-files harness | grep -E '\.tsx?$' | xargs grep -hoE 'from "(\.\./)+(web|electron)/[^"]+"'`, which names `web/vm/signals.gen`, `web/vm/session_controller`, `electron/window_host/requests` and 20 more). Report the count you get and any path that differs from that grep. Commit: `harness/library/product_imports.json: the product modules the harness imports today`.
2. **`.dependency-cruiser.cjs`.** Add a rule, `harness-imports-listed-product-only`, severity `error`: `from: { path: "^harness/" }`, `to: { path: "^(web|electron)/", pathNot: <the list> }`, where the config reads `harness/library/product_imports.json` with `require` and builds `pathNot` as an anchored, escaped alternation of its paths. Its `comment` states what the rule holds. The file's header comment states what the file holds and how it runs, with no sprint numbers. Commit: `.dependency-cruiser.cjs: harness code imports only the listed product modules`.
3. **`eslint.config.mjs` and `eslint-suppressions.json`.** In every block that sets `id-length`, `exceptions` becomes `["_"]`. Add `"max-len": ["error", { code: 100, ignoreUrls: true }]` beside it in every such block. The header comments state what each block holds, with no sprint numbers. Then record today's findings: `npx eslint web/ harness/ electron/ --suppress-rule max-len --suppress-rule id-length`. Commit: `eslint.config.mjs: lines at 100 columns, full-word names; today's findings recorded`.

## the rules

- Write no comments of your own beyond the header and rule comments named above, which state what the code holds.
- No source file other than the four named changes.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none. The change is tooling and emits no vocabulary tag.

### Consumes

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Files created or modified

- `harness/library/product_imports.json` (new)
- `.dependency-cruiser.cjs`, `eslint.config.mjs`, `eslint-suppressions.json`

### Content assertions

- `product_imports.json` is a sorted JSON array of paths, each under `web/` or `electron/`.
- `.dependency-cruiser.cjs` reads `harness/library/product_imports.json`; no product path is written in the config itself.
- Every `id-length` in `eslint.config.mjs` has `exceptions: ["_"]`, and every block that has it also has `max-len` with `code: 100`.
- No comment in the two config files names a sprint number.

### Command exit codes

Run from `substrate-ui/`.

| Command | Exit | Output |
|---|---|---|
| `npm run cycles` | 0 | no violation |
| `npm run lint` | 0 | |
| `npm run build` | 0 | |
| A scratch harness file that imports a product module not on the list (for example `web/vm/types` removed from the list for the test, or a new import of `web/app/App.tsx`), run through `npm run cycles`, then removed uncommitted | 1 | names `harness-imports-listed-product-only` |
| A scratch line of 101 columns in a harness file, run through `npx eslint` on that file, then removed uncommitted | 1 | names `max-len` |

## signal report

In your final message: each commit's hash; each command's exit code and the tail of its output; the count of paths in `product_imports.json` and any that differ from the grep; the number of entries `eslint-suppressions.json` gained for `max-len` and for `id-length`.

## close

Closed 2026-12-10 by the supervisor. Commits `1c31424d`, `691a5650`, `6fed965e`. Re-run by the supervisor: `npm run cycles`, `npm run lint` and `npm run build` exit 0; the list holds 25 sorted paths under `web/` and `electron/`; the config reads the list and names no product path; every `id-length` has `exceptions: ["_"]` beside `max-len` at 100; no comment names a sprint. The list holds 25, not the card's 23: `web/vm/daemon.ts` and `web/vm/window_link.ts` are loaded by `await import` in `harness/request_deadlines.ts:261`, `daemon_fetch_parity.ts:327` and `daemon_events_parity.ts:457`, which the card's grep of static imports missed. The baseline in `eslint-suppressions.json`: `max-len` 14,731 findings in 477 files; `id-length` 4,897 findings in 396 files (165 before). Signal contract: no tag, as declared.
