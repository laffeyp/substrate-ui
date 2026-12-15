# Completed Substrate / Substrate UI refactor

**COMPLETE AND MERGED — 2026-12-14.** This is the canonical planning folder for the refactor that just finished. No refactor execution remains queued here.

## Final documents used for execution

| Document set | Role | Status |
|---|---|---|
| [Final definition, edition 6](FINAL-2026-12-13-refactor-r6.md) | Complete architecture, preservation decisions and required proofs | Final executed definition |
| [Exact target tree](final-state-r5/TREE.md) and [file ledger](final-state-r5/FILE-STATE.tsv), with the other `final-state-r5/` contracts | Exact intended files, symbol/resource moves and import boundaries | Final executed target |
| [Breakdown, edition 5](BREAKDOWN-2026-12-13-refactor-r5.md) | Eight epics, 36 planned sprints plus UI-HIDDEN and AUDIT-FULL | Complete |
| [Execution cards](implementation-r5/cards/) and the `implementation-r5/` scope/dependency/history/review tables | Concrete operations and required checks | Completed execution edition |
| [Software-shape synthesis](RESEARCH-2026-12-13-software-shape-synthesis-r1.md) | Research input to the final definition | Historical rationale; definition 6 governs conflicts |

## Acceptance and merge

The [full audit](../../validation/2026-12-14-refactor/FULL-AUDIT/REPORT.md) verified the target structure and package boundaries. [Final correctness repairs](../../validation/2026-12-14-refactor/MERGE-FIXES/REPORT.md) subsequently fixed the inherited editor and build-handoff failures; earlier partial acceptance is not the final merge status.

[Substrate PR #1](https://github.com/laffeyp/substrate/pull/1) merged at `d2a8d4ebd8d921e9e31a6317377f759092f52a0f`, followed by [Substrate UI PR #17](https://github.com/laffeyp/substrate-ui/pull/17) at `a2be9cfc41c5bd3139cb898b145ebf6034a29a14`. Current-head PR CI passed before merge, including six library platform/Python combinations, UI Python/web/build checks, secrets/dependency checks and CodeQL. Both local main checkouts were pulled to those merges; subsequent commits record closure.

Final local Python validation: 2,316 passed, 11 skipped, 28 live-model deselections. UI units: 483 passed. Corrected editor gates and signed hidden app/model checks passed. Native desktop-focus checks remain excluded by the user's hidden-testing instruction; no claim is made that those ran. No release/install replacement was performed.

PR #17 alone uses 82% Python coverage at existing whole-percent precision; normal future PRs retain 90% changed-line checks. Existing web floors remain. CodeQL's 52 PR annotations were individually reviewed: 51 false positives and one intentional test fixture, with GitHub dispositions; no scanning rule disabled. See the [committed validation folder](../../validation/2026-12-14-refactor/) and [blackboard](../../../BLACKBOARD.md).

## Superseded material

[Document disposition register](DOCUMENT-STATUS-2026-12-14.md) identifies predecessor folders and earlier editions. **Remaining execution under every superseded refactor plan is WON'T DO.** Preserve snapshots as history; do not reconstruct a new work queue from their stale pending/open text. Unimplemented proposals were not automatically completed or carried forward.

Earlier `FINAL`/`BREAKDOWN` editions, `final-state` through `final-state-r4`, and `implementation-r1` through `implementation-r4` are superseded. Review findings and concept maps are historical inputs, not extra patches to apply to the complete final editions above. The previous folder index is preserved in `superseded/README-before-2026-12-14-close.md`.

## Next, separate work

[Package-boundary research and proposed plan](../2026-12-14-package-boundary/README.md) is a new project. It professionalizes artifact consumption and publishing; it does not reopen this completed refactor.

[Refactor follow-up: session organization and naming](../2026-12-14-refactor-followup/README.md) records post-merge structural corrections in a separate planning folder. Its execution edition 3 is implemented and verified on the follow-up branch; its acceptance document records the result.
