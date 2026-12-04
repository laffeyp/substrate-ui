# Sprint 609 — a complexity limit for TypeScript

```yaml
---
id: 609
status: closed
phase: analysis-tooling wave C
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card C1a)
---
```

## scope

Turn on ESLint's core `complexity` rule at a maximum of 10 for the files ESLint lints today (`web/**/*.ts`, `web/**/*.tsx`), as `"error"`, and record today's functions over 10 in ESLint's bulk-suppressions file, `eslint-suppressions.json`, which is the baseline. A new function over 10, or a new violation in a file whose suppression count is already used up, then fails `npm run lint`, which runs in the commit hook (the list's `eslint` hook) and in CI. Verifiable property: `npm run lint` exits 0 on the tree, and a planted function at complexity 11 in `web/` is refused by the commit hook.

**Verify first:** ESLint's documentation for the pinned ESLint 10 (`package-lock.json` gives the exact version): the `complexity` rule page (its options, its default maximum of 20, what it counts), and the "Bulk Suppressions" page (`--suppress-rule`, the file `eslint-suppressions.json`, `--prune-suppressions`, and that suppressions match by file path and count). Cite the URLs and the wording relied on.

## prerequisites

- 603 and 604 (closed): `npm run lint` runs in the hook and CI through the list.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — Scope (baselines follow moved code; every gate proves it can fail), Wave C.
- `eslint.config.mjs` — read in full; it holds two rules today and a comment explaining why it is kept narrow.
- `package.json` — the `lint` script (`eslint web/`).
- `.pre-commit-config.yaml` — the `eslint` hook (`npm run --silent lint`).

## signal contract

### Emits

None. Lint configuration only.

### Consumes

- `eslint.config.mjs`, the TypeScript under `web/`.

### Invariants

- The two existing rules (`id-length`, the envelope-kind literal ban) are unchanged.
- No source file under `web/` changes (the plant is reverted).
- Only the `complexity` rule is suppressed in the suppressions file (`--suppress-rule complexity`, not `--suppress-all`).

## artifact contract

### Files created

- `eslint-suppressions.json` — written by `npx eslint web/ --suppress-rule complexity`.
- `process/signal_reports/sprint-609-report.md` — includes the count of suppressed functions and the five with the highest complexity (file, function, number), from ESLint's own output.

### Files modified

- `eslint.config.mjs` — the `complexity` rule at 10, with a comment giving the reason for 10 (McCabe's limit, as the plan's source document gives it) and saying the suppressions file is the baseline.

### Content assertions

- `eslint.config.mjs` contains `complexity` set to `["error", 10]` or the equivalent object form the documentation gives.
- `eslint-suppressions.json` parses as JSON and names only the `complexity` rule.

### Command exit codes

Logs to `runs/packaged/sprint-609-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- Before suppressing: `npx eslint web/ --rule '{"complexity": ["error", 10]}' -f json -o <log dir>/complexity-before.json` — record the count of violations.
- `npm run lint` returns 0 after the suppressions file is written.
- Planted regression: append to `web/vm/kinds.ts` an exported function with complexity 11 (for example, eleven `if` statements on its argument); `git add` it; `git commit -m plant` returns non-zero, and the log shows the `eslint` hook failing with `complexity`. Unstage and revert the file (`git diff web/vm/kinds.ts` empty).
- `uvx pre-commit@4.7.0 run --all-files` returns 0.

## observation contract

### Input fixtures

- The tree at `HEAD`; the planted function, created and reverted within the card.

### Expected log substrings

- Plant: `eslint....Failed` and `complexity`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

ESLint enforces a complexity limit of 10 on `web/`; today's over-limit functions sit in `eslint-suppressions.json`; a new one is refused at commit.

## notes

- Do not commit (except the planted commit, which must fail) or push.
- Do not fix any over-limit function: fixing them is refactor work.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the ESLint config, the lint script and the hook.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: before count, lint exit, a plant, the full list.
- [x] Observation contract present.
- [x] Sprint sweet spot: two files; one concept.
