# Merge correction integration
Status: active.
## Scope
Sequential bounded cards: (1) tests/test_workspace_write_387.py updates ended-session HTTP expectations to linked continuation while retaining never-started off-record semantics. (2) harness/gate_index.ts removes O-18 known-failure only after unchanged editor_save passes. (3) integrated build, hidden affected gates and full offline Python/UI tests, report and blackboard. No changes to production gate assertions. Source read: daemon/workspace/routes_write.py, existing test, append_at_rest, original kit.
## Signal contract
Actual FILE_WRITTEN at_rest with record seq after ended save; fresh off_record retains null seq. FILE_READ count matches opens. Record continuation RunStarted -> FileWritten -> TerminationMatched; linked prior RunFinalised. Preserve vocabulary.
## Artifact contract
HTTP route tests pass, original editor_save and editor_centre pass, knownFailing empty after verified repair. Existing audit commit evidence preserved; this user-authorized behavior correction is a separate scope from byte-preserving refactor.
## Observation contract
Hidden renderer only. Run unchanged editor_save/editor_centre and adjacent watch/edit/save gates; preserve raw failure logs. Inspect runtime counts, record events, files, screenshot where gate provides. No current user app restart, no merge/push.
