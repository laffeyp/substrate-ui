# Current refactor document set

The complete corrected set is:

1. [Final refactor definition — edition 6](FINAL-2026-12-13-refactor-r6.md): architecture, exact end state, preservation rules, package boundaries and required proofs. Its exact ledgers and dependency contracts are in `final-state-r5/`.
2. [Implementation breakdown — edition 5](BREAKDOWN-2026-12-13-refactor-r5.md): 8 epics and 36 planned sprints plus UI-HIDDEN and AUDIT-FULL, with exact file scope, dependency order, history-aware operations and gates in `implementation-r5/`.

All eleven full-review findings and both assurance gaps are incorporated into this set. Original full-review findings remain incorporated. The execution-edition path/scope/DAG/resource checks pass; targeted harness correctness findings were corrected. Read these complete editions; no separate findings list must be applied.

Implementation and the independent full audit are complete in the refactor-staging pair. The complete current set incorporates the trigger/context grouping correction, provenance/CI/documentation fixes and strict target accounting. [Current audit and acceptance](../../../runs/refactor/definition-r3/FULL-AUDIT/REPORT.md) records exact current commits, source/installed/package proofs and all findings with their corrections. [Sprint status](../../../runs/refactor/definition-r3/EXECUTION-STATE.json) retains partial mounted validation for baseline editor failures and deferred native desktop checks; no fully-green broad suite is claimed. No merge, push, installed-app replacement or interruption of the running dev app occurred.

Earlier definitions, breakdowns and review reports remain unchanged snapshots and evidence. `implementation-r5/CORRECTNESS-COVERAGE.tsv` and `VALIDATION.json` record review incorporation and static validation; they do not add instructions to the current definition. The next substantive revision copies the complete current editions and updates this index.

Joint chronology: paired UI BLACKBOARD.md; Substrate process/BLACKBOARD.md links here. Public library explanation and product-specific documentation retain their separate selected destination homes.

Execution builders receive only the original `sdd-kit-3/AGENTS.md` and their sprint card. Cards contain the exact scope, required transformations, preservation constraints and checks. Scoped source and immediate interfaces are working material, not additional planning reading. The supervisor retains architecture, history, blackboards, working agreements, global ledgers, scheduling and acceptance context. This explicit Architect direction overrides the kit’s broader session-start reading for delegated execution builders. Dispatch uses a fresh context without inherited planning conversation; repository locations and interpreter bindings belong in the card. Missing facts return to the supervisor for a bounded card clarification.

This execution edition incorporates the bounded test collection and hidden-window corrections; prior snapshots remain unchanged. `implementation-r5/HANDOFF-SIZES.tsv` records card sizes. The complete research documents are supervisor inputs, not builder reading assignments.
