# Ended-save correction report

Result: passed. No commits or merges. Scoped source changes are in refactor-staging/substrate-ui.

## Changes

- `topologies/session/inputs/append.py`: removed the premature ended-record refusal. Library `append_at_rest` owns validation and linked continuation creation. After a successful append, persist PARKED while holding the existing per-session turn lock. Torn-record exception translation, live injection cancellation, deadlines and lock release remain intact.
- `tests/orchestration/registry/test_append_event.py`: removed only the ended-save strict xfail and strengthened its assertions for exact linkage, exactly one edit, byte-prefix preservation, pause decision, manifest/record status, boot scanning, and subsequent turn behavior. Fresh-record refusal also asserts the manifest stays unchanged.

Status correction is in the existing scoped appender owner: catalog boot scanning preserves an ENDED manifest, so the appender must persist PARKED after success. The supervisor approved this correction. Grounding: library external_event.py creates the paused continuation; catalog.update is the existing persisted status interface; the card requires truthful status and valid next-turn behavior. No new vocabulary or metadata changes.

## Validation

Working directory: `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/refactor-staging/substrate-ui`.

1. `SUBSTRATE_TEST_SHOW_WINDOWS=0 SUBSTRATE_TEST_DESKTOP=0 SUBSTRATE_UI_DEBUG=0 uv run --project . python -m pytest tests/orchestration/registry/test_append_event.py -q` — exit 0; 5 passed in 4.22s.
2. Same command after adding the fresh-manifest assertion and formatting — exit 0; 5 passed.
3. `git diff --check -- topologies/session/inputs/append.py tests/orchestration/registry/test_append_event.py` — exit 0; no output.

## Signal trace and observation

Actual focused-test record: `substrate.RunFinalised` -> `substrate.RunStarted(previous_run_id = immediately preceding RunStarted.run_id)` -> `FileWritten` -> `substrate.TerminationMatched(decision = PAUSE_AWAIT_INPUT)`. The new run id differs from the preceding id. The append returns the FileWritten sequence. The original envelopes and original physical segment-byte prefixes remain unchanged. Catalog and record both report PARKED, including after boot_scan. A subsequent normal turn preserves that prefix, writes no second FileWritten or extra RunStarted, and yields user turn indexes [0, 1]. Existing live injection, busy-loop exactly-once, canceled callback, and fresh-record refusal tests pass.

## Rubber Duck Pass

- Order/payload anomaly, resolved-here: UI rejected the library-supported continuation before RunStarted could be written. Exact continuation order/link and the one-event constraint now pass.
- Status anomaly, resolved-here: retaining ENDED after a successful continuation would contradict its paused tail. Catalog status is updated only after append succeeds; fresh refusal leaves the manifest unchanged.
- No missing pair, vocabulary gap, timing surprise, or tone change observed in the scoped tests. Torn-record error handling remains unchanged; no dedicated new torn-record test was added.

Mounted editor_save sixth-save acceptance and global route/gate updates remain supervisor-owned, as assigned by the card.
