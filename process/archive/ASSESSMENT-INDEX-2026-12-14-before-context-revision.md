# Current refactor document set

The complete corrected set is:

1. [Final refactor definition — edition 3](FINAL-2026-12-13-refactor-r3.md): architecture, exact end state, preservation rules, package boundaries and required proofs. Its exact ledgers and dependency contracts are in `final-state-r3/`.
2. [Implementation breakdown — edition 2](BREAKDOWN-2026-12-13-refactor-r2.md): 8 epics and 36 specified sprints, with exact file scope, dependency order, history-aware operations and gates in `implementation-r2/`.

All eleven full-review findings and both assurance gaps are incorporated into this set. Final path/scope/DAG/resource checks and targeted reviewer rechecks pass. Read these complete editions; no separate findings list must be applied.

Implementation has not begun. Actual transformed imports, installed packages, record compatibility, signing and mounted application behavior remain explicit execution gates, not results claimed by document validation.

Earlier definitions, breakdowns and review reports remain unchanged snapshots and evidence. `implementation-r2/CORRECTNESS-COVERAGE.tsv` and `VALIDATION.json` record review incorporation and static validation; they do not add instructions to the current definition. The next substantive revision copies the complete current editions and updates this index.

Joint chronology: paired UI BLACKBOARD.md; Substrate process/BLACKBOARD.md links here. Public library explanation and product-specific documentation retain their separate selected destination homes.
