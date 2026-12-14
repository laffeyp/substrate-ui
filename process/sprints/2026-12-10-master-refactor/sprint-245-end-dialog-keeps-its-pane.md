---
id: 245
card: window-editor D6
status: pending
phase: 6
pass_kind: functional
---

# Sprint 245 — the end-session dialog keeps its originating pane

## scope

Carry the originating pane through the /exit input action and end-session dialog state.
Confirmation acts on that pane's controller even if focus moved. Update the dialog copy:
an ended session can receive a message that starts its next run. No window-store work.

## prerequisites

Sprint 236 closed. First wave, no dependency on the future window store.

## context_files

Read only kit AGENTS.md, this card, additional instructions and relevant source. User
overrides broader kit startup: no BLACKBOARD, WORKING_AGREEMENT or planning archive.
- web/window/dialog_state.ts, Dialogs.tsx
- web/surface/input/input_draft.ts, slash.ts or actual slash-row owner
- web/controller/index.ts, binding/controller registry and session lifecycle as needed
- Existing web/window and controller specs for store, trace and controller test setup
- web/app/App.tsx's direct setEndSessionOpener(openEndSession) registration (read only)

## signal contract

`DIALOG_CLOSED` carries the confirmation outcome. The originating controller emits
`SESSION_END_REQUESTED` with the session ID and `SESSION_ENDED_LOCAL` with the end
reason. Both carry the originating pane context. Check the controller's session ID at
the local end emission to correlate the two. The existing vocabulary applies.
The newly active pane is untouched. Cancel still closes the dialog without ending work.
An originating pane that no longer exists must not fall back to another active pane.

## artifact contract

Modify web/window/dialog_state.ts, web/window/Dialogs.tsx and
web/surface/input/input_draft.ts. Create web/window/__tests__/end_session_dialog.spec.ts.
This card/report is allowed. No App, controller, gate-index, shared baseline or package
edits unless a concrete need is reported first. Existing spec glob covers window specs.

Spec first, committed red: open from pane 2's /exit action, change the active pane to 1,
confirm the real handler and verify only pane 2 is ended. Pin the pane in dialog state
and action propagation, not merely a helper disconnected from the rendered button.
Drive existing controller/session-ending behavior sufficiently to observe the actual
SESSION_ENDED_LOCAL emitter, alongside DIALOG_CLOSED. Reuse existing test fixtures;
do not write a fake that emits the expected success trace as its only observation.
Also cover cancellation and the missing-origin case without ending another pane.

The dialog's title and pane ID travel together through openEndSession and the registered
input callback. Confirmation uses registry.get(originPane), captures that controller
before any awaited interruption, and closes through existing confirmation behavior.
Preserve current live-turn interruption and user_end reason. Do not call registry-wide
back-compat methods that target whichever pane is active.

Dialog copy uses plain user-facing words: ending stops the current turn, keeps the
record, and sending another message starts a new run. Remove the false claim that the
session cannot be resumed and avoid exposing event-kind implementation names.
No unrelated component cleanup or new state owner. Existing baselined file allowances
cannot grow; new files under 500 lines at 100 columns, full-word new names, headers only.

## observation contract

Before fix, the focused regression must identify the wrong pane ending. After fix,
state, actual handler and emitted controller trace agree on pane 2 despite focus moving.
Show dialog closure and session-ending payload/context. No real store or model call;
deterministic controller clients and existing fixtures only.

## command exit codes

New focused spec nonzero red, 0 green; directly affected input/dialog specs and typecheck
0. Required plan selector:
`PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base 3179f406 --run`
exits 0. Normal hooks 0. No full suite or broad gates. If implementation unexpectedly
touches web/app/controller/transport/reveal, report scope first and also run the required
golden_master --compare. Do not omit selector evidence from the final report.

## done criteria

The original pane is retained from input to confirmation and interrupted/ended correctly;
the active pane is untouched, cancel/missing pane are safe, copy matches resumable runs.

## self-review checklist

- [x] One dialog ownership correction plus the plan's explicit copy correction.
- [x] Spec drives actual action/state/handler and controller signal behavior.
- [x] Existing discovery includes spec; no new configuration.
- [x] Four files are the input, state, component and one regression spec.
- [x] Selector and minimal focused checks required; full verification at stage end.

## where to work

Only paired card/end-session-pane worktrees. Push every commit with normal hooks; no
merge or hook bypass. Report necessary extra files before edits. Commit card/report,
leave pending. One-shot builder reports and stops; supervisor reviews and closes.

## signal report

Commits, exact commands/exits including selector, red/green pane and trace evidence.
Rubber Duck Pass: missing pairs, order, vocabulary, payload, timing and tone.

### Builder report

`ef6601b6` adds the red regression. `6206ea71` passes it with the originating pane
retained by the existing dialog store. The /exit slash-row action sends the title and
pane ID through the same registration used by App. The rendered confirmation resolves
that pane's controller once and uses it for interruption and ending. The copy explains
that ending stops the current turn, keeps the record and allows a new run through
another message.

The green commit removes one stale `@typescript-eslint/no-unsafe-enum-comparison`
suppression for `Dialogs.tsx` from `eslint-suppressions.json`. The typed controller
snapshot made the old allowance unnecessary and the normal hook flagged it. This scope
extension was reported before the edit. The shared baseline shrank by one allowance.

### Command evidence

- `npx tsx --test web/window/__tests__/end_session_dialog.spec.ts` exited 1 on red
  with one pass and two failures. The real controller emitted `SESSION_ENDED_LOCAL`
  for pane 1 when pane 2 was expected. Dropping pane 2 also issued the interruption and
  end request for pane 1 and `s_1`. Cancellation passed.
- The same focused command exited 0 on green with three passes. Confirmation, cancellation
  and missing-origin behavior all passed.
- `npx tsx --test web/surface/input/__tests__/input_chips.spec.ts web/surface/input/__tests__/input_draft.spec.ts web/surface/input/__tests__/slash.spec.ts`
  exited 0 with eight passes.
- `npm run typecheck` exited 0.
- `PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base 3179f406 --run`
  exited 0 with seven passes. It selected `web/surface/input/__tests__/input_chips.spec.ts`,
  `web/surface/input/__tests__/input_draft.spec.ts` and
  `web/window/__tests__/end_session_dialog.spec.ts`. The gate selection was empty.
- Normal commit hooks exited 0 for both pushed code commits. The first red attempt
  exited 1 when importing transport types through the controller barrel made two
  dead-code entries stale. The spec now imports those types from their owner.
  The first green attempt exited 1 on the unused ESLint suppression described above.
- `git push -u origin card/end-session-pane` and `git push` exited 0 for the red and
  green commits, respectively.

### Signal trace and Rubber Duck Pass

The spec mounts the real dialog, drives the slash-row action and clicks the rendered
confirmation. Its deterministic transport clients supply the HTTP responses and stream
envelope. The real pane controllers project the envelope and emit the recorded signals.

| Order | Signal | Pane | Observed data |
| --- | --- | --- | --- |
| 1 | `DIALOG_OPENED` | Window | End-session dialog opened with the pane 2 title and ID in state. |
| 2 | `DIALOG_CLOSED` | Window | End-session dialog closed with outcome `confirmed`. |
| 3 | `TURN_INTERRUPTED` | 2 | Pane 2's hard interruption completed. |
| 4 | `SESSION_END_REQUESTED` | 2 | End requested for `session_id: s_2` with reason `user_end`. |
| 5 | `SESSION_ENDED_LOCAL` | 2 | End projected with reason `user_end` while the controller held `s_2`. |

Pane 1 stayed active throughout confirmation and its snapshot was unchanged. Cancel
emitted only the dialog close with outcome `cancelled` after opening. For a missing
origin the confirm emitted only the dialog close with outcome `confirmed` after opening.

- **Missing pair** Each open had its expected close. The live confirmation paired the
  end request with the local end projection on the same pane.
- **Order** The dialog closed before interruption and the interruption completed before
  the end request.
- **Vocabulary** The session ID is in the end request payload. The local end trace uses
  the pane context and the controller snapshot at emission to establish the same ID.
- **Payload** The red pane mismatch is resolved. The end reason stayed `user_end`.
- **Timing** Cancel and missing origin completed at dialog closure. Neither triggered
  an interruption or end request.
- **Tone** The copy describes the current turn, preserved record and next run in the
  same terms the user sees.

### Supervisor correction report

Added the missing descriptive module header to
`web/window/__tests__/end_session_dialog.spec.ts`. Executable contents are unchanged.
No tests were rerun for this comment-only correction. `git diff --check` passed; normal
commit hooks passed. The correction was committed and pushed to
`origin/card/end-session-pane`.
