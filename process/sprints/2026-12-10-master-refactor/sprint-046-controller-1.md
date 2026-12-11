---
id: 46
card: controller 1
status: closed
pass_kind: functional
---

# Sprint 46 — Move the support modules below the controller

## scope

The controller (`web/vm/`) holds modules that sit below it: the transport, the instrumentation, the vocabulary and the display settings. They move out to their own folders, so the layer rule of master plan section 7 (window, editor, views, surface, controller, then transport, vocabulary, instrumentation, display settings) can be checked. This card only moves code; nothing changes behaviour.

Do exactly what card 1 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-controller.md` says (line 248 on), reading that plan's section 2 for how `kinds.ts` splits and section 3 for checks 2 and 11. In short:

- `client.ts`, `electron_client.ts`, `window_link.ts`, `daemon.ts`, `route_family.ts` to `web/transport/`.
- `instrumentation/sdd.ts` and `instrumentation/vocabulary.ts` to `web/instrumentation/`.
- The four `.gen.ts` files, `signals.gen.ts` and the vocabulary folder `signals/` to `web/vocabulary/`, with every path that names them: `vocabulary_loader.ts`'s import, the project `CLAUDE.md`, `scripts/gen_signals.py`, `scripts/gen_kinds.py`, `scripts/read_trace.py` (`VOCAB`), and the generators' output paths.
- `tool_output_mode.ts` and `tool_view.ts` to `web/display_settings/`.
- `tools/check-vocabulary-parity.ts` to the test harness, as `tools/check_vocabulary_parity.ts` or where the plan's row puts it.
- `kinds.ts` split as section 2 says.
- ESLint's `no-restricted-globals` and `no-restricted-syntax` file lists, `harness/library/product_imports.json`, `harness/gate_index.ts`, `knip.jsonc`, `eslint-suppressions.json`, `scripts/baselines/*.json` and `scripts/dead_code_baseline.json` follow every moved path in the same commit.

Use `git mv`, so every move shows as a rename. Every importer of a moved file follows in the same commit.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-controller-1 -b card/controller-1 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-controller-1`. Run `npm ci` there once. Its Python runs through the sibling `../substrate`. Commit on `card/controller-1` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

`npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists the test files the change picks; run them with `--run`. Add `uv run --project ../substrate pytest tests/test_signals_generated.py -q` and the three gates the plan names: `npm run gate:daemon-fetch`, `npm run gate:daemon-events`, `npm run gate:close-cancel` (run `npm run build` first). Nothing else. If the picker lists more than 30 test files or any gate beyond those three, stop and report the list instead of running it.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`npm run build`, `npm run lint`, `npm run cycles`, `npx tsc --noEmit -p .`, `python3 scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py` exit 0; `python3 scripts/gen_signals.py` and `gen_kinds.py` regenerate with no diff; the tests above pass; `git diff -M --stat modular-refactor` shows each moved file as a rename.

## signal report

In your final message: each commit's hash, each command's exit code and count, and the picker's list.

## close

Closed 2026-12-11, merged as `25bdec9e`. Commit `68924e08`: 190 renames, 207 importers, `kinds.ts` split and deleted; build, lint, cycles, typecheck and the four checks pass; generators regenerate with no diff; the three named gates pass. The builder used the plan's section 2 names (`substrate_client.ts`, `pane_port_client.ts`, `daemon_requests.ts`, `signal_emitter.ts`, `vocabulary_loader.ts`, `bufferedSignals()`), which govern over the card's shorthand. The picker chose 50 test files and 57 gates, over the card's limit, so the builder stopped. The supervisor ran the 47 specs (257 passed in 3s) and 3 pytest files (13 passed, 5 skipped), and taught the picker to skip a gate whose only change is imports or comments (57 to 8 gates); the 8 pass. Follow-ups in `923e1324`: the parity check moved to `scripts/` so lint covers it (its 22 old long lines suppressed), and the events-parity gate carries its `--experimental-eventsource` flag in the index. Accepted: `App.tsx` +2 and `signin_load.ts` +1 lines at 100 columns, from longer import paths; both files are split by later cards.
