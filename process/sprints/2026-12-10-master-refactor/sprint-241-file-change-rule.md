---
id: 241
card: hosts-workspace H-17
status: closed
phase: 6
pass_kind: functional
---

# Sprint 241 — one file-change rule

## scope

Add changesWorkspaceFile(call, result) to web/workspace/file_changes.ts. True for
FileWritten and the result of a call named by EDIT_TOOLS or harnessFiles, whether
ToolResult or HarnessToolResult. False for read_file, greps and every other call.
Controller card 16 will consume this rule later; do not change the controller here.

## prerequisites

Window-editor M2 and sprint 236 are closed. First wave, no other dependencies.

## context_files

Read only the kit AGENTS.md, this card, supervisor instructions and relevant source.
The user's reading rule overrides the kit's larger startup list.
- web/workspace/file_changes.ts
- web/vocabulary/envelope_kinds.gen.ts
- web/views/follow_view.ts and its spec for current call/result shapes
- web/controller/record_view/record_types.ts (read only; no runtime import)
- harness/shakeout/editor_follow.ts (read only)

## signal contract

Consumes existing FileWritten, ToolCall/ToolResult and HarnessToolCall/HarnessToolResult
envelope kinds. Emits nothing and writes no state. A read never counts as a write.
Reuse existing edit-tool identification; do not create a second tool-name list.

## artifact contract

Create web/workspace/__tests__/file_changes.spec.ts and update web/workspace/file_changes.ts
and this card. The supervisor also authorized registering the spec glob in package.json and
knip.jsonc for the normal hooks. The supervisor owns the registry. The pure rule may import
web/vocabulary only and uses a minimal structural call/result shape.

Write and commit the spec first. Pin a HarnessToolResult for Edit, a ToolResult for
edit_file, a ToolResult for read_file, and a FileWritten: only read_file is false.
Include representative existing edit names, unrelated/non-result events and missing
calls so the rule cannot count arbitrary results. Preserve existing exports and behavior.
Call may be absent for FileWritten. Follow existing call_id/result identity conventions;
state the selected input shape and failed-result handling in the report, grounded in the
plan's rule (it identifies editing calls, not a newly invented success-only policy).
Keep files below 500 lines, 100 columns, full-word names, descriptive header only.
No baseline changes or new dependencies.

## observation contract

The focused spec drives concrete recorded envelope shapes through the pure rule and
shows precisely which are counted. Existing follow Views still use the unchanged
exports. Preserve their focused spec results. The editor_follow gate remains a named
stage-end check; this card introduces an unused rule and does not change visible UI.

## command exit codes

Focused new spec: nonzero before implementation, 0 after. Existing follow_view.spec.ts
and npm run typecheck: 0. Normal required hooks: 0. No full suite, build or broad gates.

## done criteria

The shared predicate satisfies the four required cases and focused negatives; existing
exports retain behavior. Red and green evidence recorded. Controller wiring remains
for its dependent card.

## self-review checklist

- [x] One pure Workspace decision, not controller wiring.
- [x] Spec first with explicit true/false assertions.
- [x] No state or new vocabulary.
- [x] Two source/test files; minimal checks.
- [x] Workspace spec discovery registered with supervisor authorization. The supervisor owns
  the canonical registry.

## where to work

Only the supervisor's paired card/file-change-rule worktrees. Push every commit with
normal hooks, stage explicit files, no merge or hook bypass. Report scope adjustments
before changing additional files. Commit this card and report; leave status pending.

## signal report

Give commits, exact commands/exits, test evidence and chosen structural input shape.
Rubber Duck Pass: missing pairs, ordering, vocabulary, payloads, timing and tone.
One shot: final report then stop; supervisor grades, integrates and closes.

### Commits

- `4610794c` adds the red spec and registers the Workspace spec glob with Knip and both unit-test
  scripts.
- `2e99a807` adds the predicate and switches the spec to a direct named import.

The supervisor authorized the test-discovery changes after the first normal commit attempt reported
the new spec as unused. The attempt also flagged the spec's method assertion and floating test
promises. The revised red commit uses a function type and explicitly discards the test promises.

### Verification

| Command | Exit | Evidence |
| --- | ---: | --- |
| `npx tsx --test web/workspace/__tests__/file_changes.spec.ts` before implementation | 1 | 0 passed, 5 failed with `TypeError: changesWorkspaceFile is not a function`. The typed namespace assertion let the new spec typecheck before the export existed. |
| `npx tsx --test web/workspace/__tests__/file_changes.spec.ts` after implementation | 0 | 5 passed, 0 failed. |
| `npx tsx --test web/views/__tests__/follow_view.spec.ts` | 0 | 5 passed, including result pairing when call IDs repeat. |
| `npm run typecheck` | 0 | `tsc --noEmit` completed without diagnostics. |
| `git commit -m 'test(workspace): specify file-change classification'` | 1, then 0 | Initial ESLint and Knip findings resolved. All applicable normal hooks passed on retry. |
| `git push -u origin card/file-change-rule` | 0 | Created the remote tracking branch at `4610794c`. |
| `git commit -m 'feat(workspace): classify recorded file changes'` | 0 | All applicable normal hooks passed. |
| `git push` | 0 | Advanced the remote branch to `2e99a807`. |

### Input and observed behavior

Both parameters accept record envelopes through a local structural shape with numeric `seq`, string
`kind`, and a `payload` record whose values are `unknown`. The call parameter also accepts `null`
and `undefined`. `FileWritten` returns true without a call. A tool result must follow the supplied
call in sequence, share its nonempty string `payload.call_id`, and belong to the same envelope family.
This follows the pairing in `follow_view.ts` and the string IDs in the native and harness tool events.

The call's name determines whether a paired result counts. Native calls use `EDIT_TOOLS` and harness
calls use `harnessFiles` with empty arguments to classify the name. A failed editing attempt counts
because the card classifies editing calls from their results. The predicate reads neither `ok` nor any
file path. It emits no signals and writes no state.

The spec observes true for a harness `Edit` result, a native `edit_file` result, and a standalone
`FileWritten`. It observes false for `read_file`, `grep`, and `ToolProgress`. The failed
`write_file`, `MultiEdit`, prefixed MCP edit, and `file_change` results count. The focused
follow-view spec verifies the existing path and result behavior. The live `editor_follow` gate
remains a stage-end check.

### Rubber Duck Pass

- Missing pairs. Results whose call is missing, whose ID differs or is absent, or whose call falls
  into the other family return false. `FileWritten` is standalone.
- Ordering. A result earlier than a same-ID call returns false.
- Vocabulary. All fixture kinds come from `EnvelopeKind`. The predicate consumes existing envelopes
  and emits nothing.
- Payloads. The call supplies its edit tool name and both envelopes supply their ID. An `ok: false`
  result for a recognized edit counts under the card's rule.
- Timing. Pairing uses recorded sequence numbers. There is no timer or asynchronous work.
- Tone. The predicate has no user-facing strings.

## Supervisor review — 2026-12-13

Read the complete predicate, focused spec and test-discovery changes. Independently
ran `npx tsx --test web/workspace/__tests__/file_changes.spec.ts
web/views/__tests__/follow_view.spec.ts`: exit 0, ten passed. The selector run
against the card's actual base also passed those ten specs. The predicate preserves
existing edit-name owners, rejects mismatched identity, family and sequence, and
counts failed edit results as required by the card. Canonical ownership is recorded
in WORKING_AGREEMENT.md with its prior version archived. No new signal, mutable
state or unresolved Rubber Duck anomaly. Integration CI is pending; controller
card 16 remains the next consumer.

## Supervisor closure

Merged as c7323761, pushed, CI 49204659333 passed all four jobs. Dual and
observation contracts pass with the focused and selector evidence above. No new
state, vocabulary or unresolved Rubber Duck finding. Controller16 dispatch is now
unblocked; its sprint250 builder receives only kit AGENTS, card and focused context.
