# Merge-blocking corrections — current acceptance
Status: CLOSED — identified failures corrected, final validation passed. No merge or push. No merge or push.

The prior baseline-failure allowance is superseded by the Architect's instruction to fix existing failures before merge. Original refactor/audit receipts remain historical evidence, not current acceptance for these bugs.

## Corrections
- Initial editor reads wait for the watch-ready handshake. Later changes/reconnections still refresh; errors release the initial read; stale tabs and dirty buffers remain protected.
- Saves after an ended session use the public runtime's linked continuation, persist PARKED status, preserve existing record bytes and allow the next turn. Fresh sessions still save off-record.
- Build reports verify readable Git state, the expected branch and clean handoff. Dirty or wrong-branch builds report failed with diagnostics; partial work remains. Clean no-ops, reviews and cancellation retain their contracts. Task-specific quality remains caller acceptance; no provider success guarantee is claimed.
- Six multiline harness subprocess calls now use the UI's own installed-library environment.
- The new test uses an unabbreviated local context name. The library's TYPE_CHECKING Ctx import drops a redundant alias; explicit __all__ retains the public export. No naming allowance increased.

## Final verification
- Unchanged editor_centre: exactly four FILE_READs for four opens.
- Unchanged editor_save: six FileWritten records including after session end; all disk results match, conflicts preserved.
- Ten selected mounted editor/harness gates: 10 passed, 0 failed, 0 known failing.
- Full fresh offline Python suite: **2,316 passed, 11 skipped, 28 live-model tests deselected; zero failures and zero expected failures** (487.69 seconds). Skips remain opt-in live-driver/performance checks; live Codex and packaged qwen checks passed separately.
- UI unit suite: 483 passed. HTTP save tests: 4 passed. Event appender: 5 passed. Build/report/review/caller focused suite: 42 passed, final build suite: 9 passed.
- Live Codex review/build gate: real commit d59e39e; both card commands pass; report/caller outcomes agree. Deterministic fixtures independently prove noncompliant builders fail truthfully.
- Both repository commit hooks pass without bypass. Trigger/public API tests: 17 passed.
- Hidden renderer screenshot conflict.png inspected: conflict notice, reload/overwrite actions, unsaved marker and diff gutter are rendered. No desktop interaction required.

## Evidence and correction history
Cards, builder reports, raw command receipts and correction-files.json are in this directory. An early mounted run against stale generated renderer output was interrupted and is not acceptance. Initial build failed on test-only DOMWindow typing; corrected before mounted acceptance. Initial hooks identified naming failures; corrected without exemptions. A runtime stamp rejected stale installed-library bytes after the final type-only library commit; dependent packaging was cancelled and must be refreshed/rebuilt before acceptance. These failures are retained rather than relabeled.

## Rubber Duck
FILE_READ counts now match opens; ready on a reconnect still leads to refresh. Ended save sequence is RunFinalised, linked RunStarted, FileWritten, TerminationMatched(pause); exactly one edit and original record prefix are asserted. Build ReportWritten and caller TopologyRunEnded outcomes agree, including failed dirty handoffs, and end notification drains once. No new vocabulary is introduced. Original cloud failure is not erased by another provider passing.

## Packaging and integration
Final installed library, 178-file Python typecheck, signed signature/provenance/runtime closure, both packaged editor gates and real qwen7B smoke pass. Packaged APP_QUIT_COMPLETED reports server exit 0, 75 signals written, zero lost; no invariant/rejection/loss incident in captured trace. Native desktop-only checks stay unrun by the Architect's explicit hidden-testing instruction. Planning-only main merge conflicts and uncommitted planning documentation are a separate subsequent integration task; no claim that merging has happened.

## Committed corrections

- Substrate: `d79d0e6547e5518310fac5ff39c17d71b837089e`
- Substrate UI: `63601e162aa97d1648f58b4e2b35e38c9dd70e2d`

Both source worktrees are clean. The exact 17-file post-refactor correction set is in correction-files.json; hashes match committed files. Earlier structural audit and preservation receipts remain intact. These later behavior changes were explicitly authorized by the Architect and are not silently described as byte-preserving relocation.
