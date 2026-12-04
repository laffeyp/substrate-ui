# Sprint 612 — ESLint over `harness/`

```yaml
---
id: 612
status: closed
phase: analysis-tooling wave C
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card C3)
---
```

## scope

Bring `harness/` (the gates that grade the app: 197 TypeScript files outside `harness/fixtures/`) under ESLint with the rules `web/` has after sprints 609 and 611: `id-length`, `complexity` at 10, `recommended-type-checked`. The hooks rules stay on `web/` only (the harness holds no React components; confirm by search and say so). Today `eslint.config.mjs` lists `harness/**` in `ignores`, and `npm run lint` is `eslint web/`, so both change: `harness/` leaves `ignores` (except `harness/fixtures/**`, which holds test inputs read as given, not source), and `lint` becomes `eslint web/ harness/`. The envelope-kind literal ban applies to `harness/` too only if its search finds the gates use `EnvelopeKind`; otherwise say why it is left to `web/`. Today's reports go into `eslint-suppressions.json`. Kit Addendum A4 holds the observer to the same bar as the observed: a gate is code. Verifiable property: `npm run lint` exits 0 and covers `harness/`; a planted `const z = 1;` in a gate is refused at commit.

**Verify first:** ESLint's flat-config documentation for `files`, `ignores` (global vs per-config) and how a config object applies to a path; typescript-eslint's `projectService` behaviour for files covered by `harness/tsconfig.json` (which extends the root `tsconfig.json` and includes `.`). Cite the URLs.

## prerequisites

- 611 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `eslint.config.mjs` — read in full.
- `package.json` — the `lint` script.
- `harness/tsconfig.json`.
- `harness/shakeout/editor_follow.ts` and `harness/shakeout/editor_inspector.ts` — they carry `eslint-disable-line @typescript-eslint/no-explicit-any` comments that become live under this card; read their lines 31, 60, 86.

## signal contract

### Emits

None. Lint configuration only.

### Consumes

- `eslint.config.mjs`, the TypeScript under `harness/`.

### Invariants

- No file under `harness/` changes (plants are reverted). The three existing disable comments stay as they are; sprint 613 adds their reasons.
- `web/`'s rules and suppressions are unchanged.

## artifact contract

### Files created

- `process/signal_reports/sprint-612-report.md` — counts suppressed per rule for `harness/`, and the lint run time before and after.

### Files modified

- `eslint.config.mjs`, `package.json` (`lint` script), `eslint-suppressions.json` (generated).

### Content assertions

- `grep -n '"lint"' package.json` shows `eslint web/ harness/`.
- `eslint.config.mjs` ignores `harness/fixtures/**` and not `harness/**`.

### Command exit codes

Logs to `runs/packaged/sprint-612-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- After configuring and before suppressing: `npx eslint harness/ -f json -o <log dir>/before-suppress.json` — counts per rule.
- `npm run lint` returns 0 after suppressing; record the time.
- `npx tsc -p harness` returns 0 (unchanged).
- Plant: append `const z = 1;` to `harness/shakeout/csp_holds.ts`; staged; `git commit -m plant` returns non-zero naming `id-length`. Revert.
- `uvx pre-commit@4.7.0 run --all-files` returns 0.

## observation contract

### Input fixtures

- The tree at `HEAD`; the plant, created and reverted.

### Expected log substrings

- Plant: `eslint....Failed` and `id-length`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

ESLint lints the gates with `web/`'s rules, today's reports baselined; a new violation in a gate is refused at commit.

## notes

- Do not commit (except the planted commit) or push. Do not fix reported violations.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the config, the script and the live directives.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: two hand-edited files (suppressions generated); one concept.
