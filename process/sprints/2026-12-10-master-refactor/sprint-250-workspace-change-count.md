---
id: 250
card: controller 16
status: pending
phase: 6
pass_kind: functional
---

# Sprint 250 — count recorded workspace changes

## scope

The controller currently counts all ToolResult events as writes, including reads and
commands, but never counts HarnessToolResult. Rename writeCount to
workspaceChangeCount throughout the current snapshot and its readers. RecordView owns
the pairing state and change-count decision; use the H-17 changesWorkspaceFile rule.
The editor's reread subscription consumes this count, so a recorded CLI edit rereads
the file, while read_file and grep do not trigger an unnecessary reread.

## prerequisites

Controller 4 and window-editor M6 are closed. H-17 is merged as c7323761; its CI must
be green before implementation. Supervisor supplies that result when dispatching.
Base for this work is c7323761, paired substrate 1479ab11. No other branch merging.

## context_files

Read only sdd-kit-3/AGENTS.md, this card, supervisor instructions and relevant source.
The user's reading rule overrides broader kit startup requirements.
- web/workspace/file_changes.ts and its focused spec
- web/controller/record_view/record_view.ts and record_types.ts
- web/controller/stream_fold.ts, run_controller.ts and record_view/frame_batch.ts
- web/controller/pane_view.ts, web/surface/use_pane_view.ts
- web/controller/__tests__/batch_fold.spec.ts and reset_run.spec.ts
- web/views/follow_view.ts and its spec (call identity and reused IDs)
- web/editor/EditorCentre.tsx and centre/use_shown_file.ts
- web/surface/appearance/look.ts and web/editor/codemirror/code_look.ts (existing visual
  contract; only the editor subscription field changes, no layout or copy redesign)
- web/app/__tests__/app_inputs.spec.ts and all actual writeCount callers found by rg
- harness/shakeout/editor_follow.ts, editor_follow_per_pane.ts and write_rate.ts
- harness/gate_index.ts and scripts/smallest_test_set.ts (read only)

## signal contract

### Emits

No new tags. Preserve STREAM_BATCH_FOLDED and existing transcript/editor signals.

### Consumes

Consume existing ToolCall/ToolResult, HarnessToolCall/HarnessToolResult and FileWritten
with the H-17 semantics.

### Invariants

No new tags or tool-name list. Only FileWritten and matching
known editing results move the count, including failed editing attempts as H-17
specifies. Missing or mismatched calls and reading/grep results do not. Existing
stream batch, transcript, editor-read and follow signals retain their payloads.

## artifact contract

### Files created

web/controller/__tests__/workspace_change_count.spec.ts and this sprint card.

### Files modified

Modify
web/controller/stream_fold.ts, record_view/record_view.ts, record_view/record_types.ts,
web/surface/use_pane_view.ts and web/editor/EditorCentre.tsx. Rename the old field in
web/controller/__tests__/reset_run.spec.ts and web/app/__tests__/app_inputs.spec.ts.
Update pane_view.ts only if it declares this field itself. The one write_rate.ts
header reference may follow the rename, with no gate behavior change. Append report
to this card. Supervisor owns registry, shared baselines and blackboard. Report any
additional necessary scope before edits.

### Content assertions

Spec first, commit the intended red cases, then implementation. Use current node:test
and tsx conventions (the old plan's vitest wording predates the current test runner).
Drive the actual controller fold, not just the pure predicate: a harness Edit result
increments once; a native read_file result does not; known native edit and standalone
FileWritten increment; missing, earlier and wrong-family pairs do not. Verify both
immediate and animation-frame batching paths, reset/rebind and reused call IDs. Ensure
new pairing state cannot carry a stale call across a record reset or later reuse.
Keep existing duplicate suppression behavior; flag a preexisting batch duplicate
issue rather than silently broadening this defect fix.

Keep the count and pairing state in the per-record owner. Do not scan the whole record
for every result; follow its existing incremental ownership pattern. No duplicated
edit-name lists or new dependencies. Existing reset semantics and batching costs must
remain intact. One descriptive module header on new files, full-word new identifiers,
under 500 lines at 100 columns; no baseline growth or fresh blanket suppressions.

## observation contract

Focused runtime controller specs demonstrate exact count transitions for both envelope
families and negative read cases. Source Electron gates editor_follow_per_pane,
write_rate and write_rate_window exercise the existing editor file-reread and isolation
assertions. Record actual emitted trace evidence and disk/editor assertions from these
gates, using isolated scratch stores/profiles and deterministic sessions.
The live-roster editor_follow gate remains explicitly pending at stage end under the
existing minimal-stage-check decision; do not claim it passed or substitute a mock
provider for its live scenario. Golden master compare must remain unchanged.

### Command exit codes

- New focused spec: nonzero before implementation, 0 afterwards.
- Focused reset and batch specs: 0.
- npx tsx scripts/smallest_test_set.ts --base c7323761 --run: 0. If its inventory
  unexpectedly includes a live gate, report and use only the authorized deterministic
  subset, marking full --run pending rather than calling it a pass.
- npx tsx harness/golden_master.ts --compare: 0, no golden baseline regeneration.
- Build the source app needed by the gates; then npx tsx harness/run_gates.ts --names
  editor_follow_per_pane,write_rate,write_rate_window: 0.
- Normal commit hooks, diff check and push: 0. No broad local suite or packaging.

## done criteria

The actual controller counts known editing results from both families and standalone
FileWritten, excludes read results, resets cleanly, and the renamed editor reader
passes deterministic observation and golden comparison. Live editor_follow remains
explicitly pending at stage end.

## notes

The atomic field rename crosses its type, owner and readers as one concept. This
necessary file-count exception is reviewed by the supervisor; no broad redesign.

## self-review checklist

- [x] One defect and atomic field rename through all readers.
- [x] Actual controller failing regression first; both fold paths.
- [x] Existing Workspace decision and per-record ownership retained.
- [x] UI observation and visual context included; no layout changes required.
- [x] Minimal deterministic checks; live obligation explicitly retained.

## where to work

Only the paired card/workspace-change-count worktrees. Push commits with normal hooks,
stage explicit paths, no merging or no-verify. Leave card pending. One shot: report
red/green commits, commands/exits, observed sequences, six-category Rubber Duck Pass,
remaining stage-end obligations, then stop. Supervisor reviews, integrates and closes.

## Supervisor scope amendment — 2026-12-13

The real write_rate and write_rate_window gates both fail only the final open-file
assertion after H-17 classification: disk holds step100, tree/search update within
300ms, but no active-file or per-file diff reads occur during100 bash writes. The
existing FileTree/Search watch subscriptions do not invalidate the shown file and
are absent when the side column is folded. This is a demonstrated scope gap.

Preserve the bash fixture and all existing gate assertions. Keep workspaceChangeCount
strictly about H-17's recorded events; do not count arbitrary bash results as edits.
Add active-file filesystem invalidation as the second input to the shown-file effect.
Additional authorized writes: web/editor/centre/use_shown_file.ts; a focused new
web/editor/centre/use_file_changes.ts if a separate hook is needed; and a focused
web/editor/__tests__/file_changes.spec.ts only if needed for selective subscription
behavior not covered by the existing runtime gates. Report a different needed path
before editing. Read daemon_requests.ts and the service-host ready/changes event
shape before authoring (no changes to those owners).

Use the existing daemonEvents transport and its shared service-host fs.watch. Filter
for the active file's path, coalesce changes, clean up subscriptions and pending
notifications on session/path change or unmount, and keep state local to the owning
editor. Preserve dirty-buffer and in-flight-write protections in useShownFile; a
watch may refresh facts/diff but cannot overwrite unsaved typed text. Do not broaden
into a new global watcher framework or change tree/search ownership. Retain existing
transport reconnection behavior; consider missed changes on reconnection explicitly.

The existing failed gates are the red observation for this addition. Re-run the two
unchanged write-rate modes after it, plus a focused existing dirty-buffer preservation
observation or spec selected from actual coverage. Refresh selector inventory because
the write set changed; run selected deterministic tests and golden compare as before.
Record watch/counter distinction and actual failure/green evidence. No weakening
assertions, fixture rewrite, baseline growth, vocabulary change or new polling loop.

## Builder signal report

The paired bases were `c7323761` (UI) and `1479ab11` (substrate). Supervisor supplied
green H-17 CI run `49204659333` before dispatch. The substrate worktree stayed clean.

- `e4f72a1d` introduced the controller regression through record-path attachment and
  actual immediate and animation-frame folding. The old count failed 8 of 10 cases.
- `3224a575` moved the decision into `RecordView`, reused H-17 classification, and
  renamed the field through the snapshot and editor subscription.
- `1d1a1e28` scoped pending calls by native or harness family plus ID, including an
  interleaved same-ID regression. Both modes failed that new case before the correction.
  It also added active-path watch invalidation to the shown-file read. Normal frames
  match only the active path. `ready` covers the initial and reconnect snapshot gaps.
  Notifications coalesce over 100 ms, and changing tab or session closes the old
  subscription and clears its timer. The existing read effect still protects unsaved
  buffers and checks its write generation before applying responses.

### Command results

| Check | Exit | Evidence |
| --- | --- | --- |
| New controller spec before implementation | 1 | 8 expected failures, 2 positives |
| Same-ID two-family regression before correction | 1 | 2 expected failures, 10 positives |
| New count, reset, batch and H-17 focused specs | 0 | 24 passed, including all 12 count cases |
| `npx tsx scripts/smallest_test_set.ts --base c7323761 --run` | 0 | 67 tests across 8 specs, no gates selected |
| `npm run build` | 0 | Source app built, mypy passed 166 source files |
| `npx tsx harness/run_gates.ts --names editor_follow_per_pane,write_rate,write_rate_window` before watch fix | 1 | Both write-rate modes missed the final open-file assertion |
| Same three source gates after watch fix | 0 | 3 passed, zero unexpected invariants |
| `npx tsx harness/run_gates.ts --names editor_changes_unsaved` | 0 | 1 passed, dirty and saved hunks agreed with status sums |
| Isolated Electron filesystem and dirty-buffer observation | 0 | Unrelated path 0 extra active reads, clean buffer refreshed, dirty text and dot survived |
| `npx tsx harness/golden_master.ts --compare` | 0 | 3 records, all 6 streams identical to their captures |
| `git diff c7323761 --check`, normal commit hooks and pushes | 0 | Explicit paths staged, branch pushed |

### Observation and trace sequence

In each controller mode, a harness `Edit` call left the count at 0 and its result
moved it to 1. The already-folded duplicate sequence and a second result for the
consumed call left it at 1. Native `read_file`, `grep` and `bash` kept the count at
0 in their scenario. A failed native editing result and standalone `FileWritten`
moved it from 0 to 1 to 2. Unmatched, earlier and wrong-family results left the count
at 0 until the matching result arrived. Interleaved equal IDs in the two families
counted once per edit. Rebinding reset the count and prevented an outstanding call
from matching a result in the next record.

In `editor_follow_per_pane`, session A wrote to disk while pane 2's buffer held its
text. The capture contains 10 `STREAM_BATCH_FOLDED` signals. Pane 2's batch covering
sequences 47–74 folded 28 envelopes. `EDITOR_FOLLOW_MARKED` marked call 52 in pane
2. `EDITOR_FOLLOW_CONFIRMED` confirmed call 52 at result 56 with `conflict: false`.
The editor displayed session B's second edit. The trace held one mark and one
confirmation, both in pane 2.

The unchanged bash gates first proved the missing refresh. Both reached disk
`step 100` and updated tree and search within 300 ms, with zero active-file or
per-file diff requests during the writes. In the node-driven run both existing
`FILES_WATCH_CLOSED` signals reported 100 changes. After the fix, both isolated
scratch files and editor buffers held `step 100`. Timing from the final disk write
was 132/196/357 ms for tree/file/search from the node and 65/170/65 ms from the
window. The second pane's reply and file read passed in both runs. The gate trace
showed `STREAM_ATTACHED` ×4 and `FILES_WATCH_CLOSED` ×3 per run, each of the three
watch subscriptions reporting 100 change events. Total traced `FILE_READ` counts
were 80 and 83. The gate tracker now reports seven logical streams, one added by
the shown-file subscription using the existing shared filesystem observer.

The deterministic dirty-buffer gate showed an `EDITOR_HUNK_DRAWN` with author
`hand` twice. A separate source Electron observation changed an unrelated file
and saw the tree update with zero active-file reads. An active-file disk write
then refreshed the clean editor. With unsaved text in the active buffer, another
disk write triggered a read and preserved the displayed text and its unsaved
dot. The recorded count stayed at 0 for these external writes.

### Rubber Duck Pass

| Category | Observation and disposition |
| --- | --- |
| Missing pair | The single pane-2 mark had its recorded confirmation. |
| Order violation | The folded edit batch preceded the mark and the confirmation followed the mark. |
| Vocabulary gap | Existing fold, follow, read and watch signals covered the observation. |
| Payload anomaly | No unexpected payloads in the checked fold, follow and watch sequence. |
| Timing surprise | The first bash runs missed the editor refresh window. The active-path watch resolved it in both modes. |
| Tone trace | The changed path emitted existing technical payloads and introduced no user-facing text. |

One existing batch edge case remains. Two identical sequence numbers queued before
the first drain can both reach the fold, because the enqueue guard only knows
already-folded sequences. The card deliberately kept that stream behavior.
Live-roster `editor_follow` is pending at stage end. The sprint card remains pending
for supervisor review and integration.

## Supervisor integration review

Reviewed final198773c5 and independently passed the12 controller regression cases.
Native and harness maps are independent, a matching result consumes once, and reset
clears both. The shown-file watch uses exact active paths, a100ms coalescer and a
read on every ready frame, with cleanup and existing dirty/write guards preserved.
Builder passed24 focused tests,67 selected tests, build, four deterministic gates
and golden comparison (three records/six streams identical). Its real Electron
probe observed no active-file read for an unrelated path, clean refresh after an
active write and preserved dirty text after an external write.

Integrated after F17 per the recorded dependency. write_rate header now omits its
obsolete no-coalescing claim; gate assertions and fixtures are unchanged. Canonical
owners updated after archiving the agreement. CI pending. Existing queued-duplicate
StreamFold edge is explicitly deferred, not a passed regression; live editor_follow
remains a stage-end obligation.
