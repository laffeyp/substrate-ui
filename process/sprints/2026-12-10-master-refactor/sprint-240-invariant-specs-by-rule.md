---
id: 240
card: electron-main M19
status: closed
phase: 6
pass_kind: move
---

# Sprint 240 — invariant specs grouped by rule

## scope

Split electron/main/__tests__/invariants.spec.ts by invariant into invariants_*.spec.ts,
each under 500 lines at 100 columns. Preserve all test names, inputs, assertions and
runtime behavior. This is Stage 6 first-wave M19, a move with no product change.

## prerequisites

Sprint 236 closed. No dependency on the other first-wave cards.

## context_files

Read only the kit AGENTS.md, this card, additional supervisor instructions and relevant
source. The user's reading rule overrides the kit's broader startup ritual.
- electron/main/__tests__/invariants.spec.ts
- electron/main/invariants/checker.ts and the checker modules as needed
- package.json (existing test discovery globs; read only)
- scripts/check_file_size.py and scripts/baselines/entries/ examples

## signal contract

No new signals or changed production behavior. The existing normal traces still break
no rule; every existing planted violation still produces its expected rule and context.
Preserve record order, timing controls, expected payloads and negative assertions.

## artifact contract

Allowed files: the original spec, new invariants_*.spec.ts beside it, a focused shared
invariants_support.ts in that same test directory if needed, this card, and
scripts/baselines/entries/electron-main-M19.json. The supervisor authorized one shared
baseline exception for the existing ESLint findings, documented in the builder report.
No product, package.json or checker changes. A support module serves these tests only.

Capture the existing test-name list, assertion counts and passing targeted test output
before editing. Move tests by rule, preserving test names and bodies; shared setup can
move to the support module with imports/exports adjusted. Do not rewrite tests, delete
assertions, rename their local variables or introduce wrappers that obscure discovery.
Keep the original file for a coherent group if useful; deletion of source made redundant
by the move is allowed by the master plan. Do not duplicate fixtures to avoid imports.
All resulting files are under 500 lines at 100 columns. Record removal of the original
size allowance in the per-card entries file using the supported schema. No baseline
grows. Existing test globs must discover all new specs without package changes.

## observation contract

Compare the actual test-name list and results before and after the split, including
parameterized planted cases. Report counts and any import/export-only differences.
The same normal and planted signal traces are the runtime observation for this move.

## command exit codes

Run only the original spec before, then the resulting invariant specs after, with
npx tsx --test and explicit paths/globs. Both exit 0 with identical test names/counts.
Run scripts/check_file_size.py and required normal hooks/changed-file checks, exit 0.
No full unit suite, Python suite, build or stage-wide verification.

## done criteria

Same test names and assertions passing, all resulting files within size/width bounds,
original size allowance removed by the per-card entry, no production changes.

## self-review checklist

- [x] One move: split specs by invariant.
- [x] Existing observation and assertion set preserved, with before/after evidence.
- [x] Existing glob includes new specs; no shared configuration edits.
- [x] Several destination files are necessary for the one move; the supervisor records it.
- [x] Minimal checks; full verification belongs at stage end.

## where to work

Only the supervisor's paired card/invariant-specs worktrees. Commit explicit files and
push every commit. Never merge, bypass hooks, reset or stash shared work. Report necessary
scope changes before editing. Commit this card with the builder report; leave pending.

## signal report

Report commits, paths, exact commands/exits and before/after test evidence. Include the
Rubber Duck Pass for missing pairs, order, vocabulary, payload, timing and tone. One-shot
builder: report then stop; the supervisor grades, integrates and closes.

### Builder report

| Command | Exit | Result |
| --- | ---: | --- |
| `npx tsx --test electron/main/__tests__/invariants.spec.ts` | 0 | Before, 19 passed and 0 failed. |
| `npx tsx --test electron/main/__tests__/invariants*.spec.ts` | 0 | After, the same 19 test names passed and 0 failed. |
| `uv run --project ../substrate python scripts/check_file_size.py` | 0 | 19 files over 500 held in the baseline. |
| `git diff --cached --check` | 0 | No whitespace errors. |
| `git commit -m "Split invariant specs by rule (sprint 240)"` (first attempt) | 1 | ESLint suppression paths still pointed at the original file. |

The test runner output matched by test name and pass status. The supervisor independently
confirmed by AST comparison that all 19 test declarations were byte-identical, and confirmed 19
passes using selector base `d3752688`. The supervisor first selected `--base modular-refactor`,
which pointed at the advanced branch; that overbroad run was interrupted with exit 130 and is not
a pass. The rerun against the actual merge base `d3752688` passed. The local TypeScript syntax-tree
comparison against the original source also verified that all 19 test declarations were byte-identical and that
all 45 assertion sites were retained, including three in the shared startup fixture. The existing
table-driven bodies still execute nine cross-rule plants, ten timing expiry paths (five rules each
by tick and record), four server pairing plants, and three plants each for S10 and S11.

| File in `electron/main/__tests__/` | Tests | Lines at 100 columns | Floating promises | Short identifiers |
| --- | ---: | ---: | ---: | ---: |
| `invariants.spec.ts` | 5 | 249 | 5 | 8 |
| `invariants_s1.spec.ts` | 1 | 20 | 1 | 3 |
| `invariants_s10.spec.ts` | 2 | 59 | 2 | 2 |
| `invariants_s11.spec.ts` | 2 | 68 | 2 | 2 |
| `invariants_server_pairing.spec.ts` | 2 | 147 | 2 | 9 |
| `invariants_t3.spec.ts` | 1 | 36 | 1 | 3 |
| `invariants_t4.spec.ts` | 3 | 108 | 3 | 11 |
| `invariants_timing.spec.ts` | 3 | 127 | 3 | 4 |
| `invariants_support.ts` | 0 | 87 | 0 | 6 |
| **Total ESLint findings** | | | **19** | **48** |

The dedicated rule tests moved intact. Tests spanning several rules stayed together in the
checker-wide, server-pairing, and timing specs. Shared fixtures moved intact into
`invariants_support.ts` with the necessary imports and exports. The original file retains
checker-wide coverage and has an updated header comment. Existing unit and coverage globs discover
all eight specs. `scripts/baselines/entries/electron-main-M19.json` removes the original 850-line
allowance. The card remains pending for supervisor grading and integration.

The supervisor authorized rekeying the original entry in `eslint-suppressions.json` after
the first commit attempt exposed the path-bound suppressions. The table shows the complete
redistribution from the original path. Totals remain 19 `@typescript-eslint/no-floating-promises`
findings and 48 `id-length` findings. All unrelated entries are unchanged.

### Rubber Duck Pass

- **Missing pairs.** Normal pairings still pass. Planted missing or reused records still produce
  their expected pairing violations.
- **Order.** Trace sequences and negative assertions are preserved. Tests still check the expected
  rule and the last offending record where those assertions existed.
- **Vocabulary.** All existing record tags and expected rule identifiers are preserved.
- **Payload.** Input payloads, expected state, and recent-record comparisons are preserved.
- **Timing.** The simulated timestamps and both expiry paths are preserved. The existing quit and
  transcript progress assertions pass.
- **Tone.** No product strings changed.

The pass found no unexpected differences in these traces. The report's commands cover only the
targeted invariant tests and required checks.

## Supervisor integration review

Reviewed all resulting specs/support, the suppression redistribution and the size
allowance removal. Independently compared all 19 test declarations byte-for-byte
and passed the 19 focused specs and actual-base selector. Fresh Luna correction
cbaa650d adds descriptive headers only to the seven new specs and shared support.
No executable differences were introduced by that correction. Canonical ownership
now lists the rule groups and shared fixture owner, with the previous agreement
archived. The 19 floating-promise and 48 short-name findings were redistributed,
not increased. The prior signal/Rubber Duck evidence remains intact. CI pending.

## Supervisor closure

Merged and pushed as3427f1b9. CI49205687932 passed all four jobs. Signal and
artifact contracts pass; the preserved normal/planted traces satisfy observation
for this move. No unresolved Rubber Duck anomaly. Full stage checks remain at stageend.
