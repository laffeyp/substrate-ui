# Sprint 613 — a reason on every ESLint disable comment

```yaml
---
id: 613
status: closed
phase: analysis-tooling wave C
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card C2b)
---
```

## scope

Add a local hook to `.pre-commit-config.yaml`, id `eslint-directive-reasons`, that fails when an `eslint-disable`, `eslint-disable-line` or `eslint-disable-next-line` comment in `web/`, `harness/` or `electron/` (outside `harness/fixtures/`, `web/dist/` and `node_modules/`) carries no reason after `--`. This is the TypeScript side of the kernel's rule for `noqa: BLE001` (`../substrate/.githooks/pre-commit` line 22 greps for a `noqa: BLE001` with no rationale), and it keeps the bulk suppressions file as the only place a finding is silenced without a written reason. Today four such comments exist, none with a reason: `web/vm/envelope_kinds.gen.ts` line 7 (`/* eslint-disable no-restricted-syntax */`, written by `scripts/gen_kinds.py`), and `harness/shakeout/editor_follow.ts` line 31, `harness/shakeout/editor_inspector.ts` lines 60 and 86 (each `// eslint-disable-line @typescript-eslint/no-explicit-any`). Give each a reason that states why the rule does not apply at that line, read from the code around it; the generated file's reason goes into `scripts/gen_kinds.py`, which then regenerates the file. Verifiable property: the hook passes on the tree; a planted disable comment without a reason is refused, and the same comment with `-- <reason>` passes.

**Verify first:** ESLint's documentation for descriptions on directive comments ("Configure Rules", disabling rules with comments, the `--` description syntax, and whether two or more dashes are required) for ESLint 10. Cite the URL and the wording.

## prerequisites

- 612 (closed): `harness/` is linted, so its directives are live.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `.pre-commit-config.yaml`.
- `../substrate/.githooks/pre-commit` — lines 16–25, the kernel's BLE001 rationale gate, for the shape of the check.
- `scripts/gen_kinds.py` — where `envelope_kinds.gen.ts`'s header and directive are written; read in full.
- `web/vm/envelope_kinds.gen.ts` — the generated file (first 20 lines).
- `harness/shakeout/editor_follow.ts`, `harness/shakeout/editor_inspector.ts` — the three directives and the code around them.

## signal contract

### Emits

None. A hook and four comments.

### Consumes

- The TypeScript under `web/`, `harness/`, `electron/`.

### Invariants

- No code changes, only comments, and the generator's output differs only in that one comment line (`git diff` on the other three `web/vm/*.gen.ts` files is empty after regenerating).
- `gen_kinds.py --check` passes after regenerating.

## artifact contract

### Files created

- `process/signal_reports/sprint-613-report.md` — each directive, its reason, and what in the code it rests on.

### Files modified

- `.pre-commit-config.yaml` — the hook.
- `scripts/gen_kinds.py`, `web/vm/envelope_kinds.gen.ts` (regenerated), `harness/shakeout/editor_follow.ts`, `harness/shakeout/editor_inspector.ts` — reasons only.

### Content assertions

- Every `eslint-disable` comment in the three directories outside the excluded paths contains ` -- ` followed by text.

### Command exit codes

Logs to `runs/packaged/sprint-613-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- `uv run --project ../substrate python scripts/gen_kinds.py` then `--check` returns 0.
- `npm run lint` returns 0.
- Plant: add `// eslint-disable-next-line id-length` above a new `const z = 1;` in `web/vm/kinds.ts`; staged; `git commit -m plant` returns non-zero with `eslint-directive-reasons` failing. Change the comment to `// eslint-disable-next-line id-length -- plant`; `uvx pre-commit@4.7.0 run eslint-directive-reasons --files web/vm/kinds.ts` returns 0. Revert both.
- `uvx pre-commit@4.7.0 run --all-files` returns 0.

## observation contract

### Input fixtures

- The four directives at `HEAD`; the plant, created and reverted.

### Expected log substrings

- Plant without reason: `eslint-directive-reasons....Failed`. With reason: `Passed`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

Every ESLint disable comment states its reason, and a new one without a reason is refused at commit.

## notes

- Do not commit (except the planted commit) or push.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the hook, the kernel's model gate, the generator and the three directives.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one hook and four comment lines across four files (one generated); one concept.
