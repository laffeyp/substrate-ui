---
id: 251
card: window-editor D8
status: pending
phase: 6
pass_kind: functional
---

# Sprint 251 — ask about unsaved edits before leaving a window

## scope

D8 requires Save, Discard and Cancel before quit, window close and reload lose editor
buffers. Main asks each affected window before noting quit or stopping the daemon.
No unsaved files proceeds immediately. Save failure keeps the window open and reports
why. An unresponsive window has a bounded read, then Main asks rather than holding quit
forever. Backend death names unsaved files before its existing relaunch/quit dialog
and destruction. Preserve independent windows, groups, and offscreen kept buffers.

## prerequisites

None for this read-only preflight; implementation starts after its exact contracts
are authored and queued shared-file integrations are accounted for.

## current assignment: read-only implementation preflight

A fresh Sol builder reads source and reports the smallest coherent implementation
scope and observation approach. Do not implement, edit this card, run gates, commit or
push. The supervisor will amend the exact writes and signal/observation contracts
before a fresh implementation builder starts. This preflight does not close D8.

## context_files

Read only sdd-kit-3/AGENTS.md, this card, supervisor instructions and relevant source.
The user's reading rule overrides the larger kit startup list.
- electron/main/quit.ts and dialogs.ts
- electron/main/application.ts and the actual window creation, close, reload and menu owners
- electron/preload.ts and its bridge declarations/IPC registration owners
- web/app/editor/buffers.ts and centre/use_save.ts
- web/editor/editor_groups.ts, editor_pane_state.ts, centre/use_shown_file.ts
- the renderer boot and existing bridge listeners
- web/vocabulary/signals/versions/current.json and relevant generated enum definitions
- harness/library launch, window-driving and native dialog-driving helpers
- the nearest existing editor-save and window-close gates/specs
Read touched owners in full; follow actual callers rather than guessing from old paths.

## signal contract

### Emits

No new signals during preflight. Identify existing lifecycle, save, refusal and native
dialog signals sufficient for exact assertions. If existing enums cannot describe the
new observation, name the precise vocabulary amendment for supervisor resolution.
Do not invent tags or payload enum values inline.

### Consumes

Existing source and signal definitions listed in context_files.

### Invariants

No source, state, event vocabulary or runtime behavior changes during preflight.

## artifact contract

### Files created

None by this builder; supervisor supplied this card.

### Files modified

None during preflight.

### Content assertions

Preflight output is a concise report with exact source paths, existing ownership and
smallest proposed writes, event/IPC path, bounded timeout and failed-save behavior,
and reproducible gates. Explain handling of more than one pane/group/window, parked
buffers, edits arriving during an asynchronous prompt/save, cancel/repeated close,
reload entrypoints, and backend death. Name conflicts with queued work without
reading other cards. No product or test files change in this assignment.

The eventual behavior card needs a red-first harness/shakeout/unsaved_on_quit.ts:
type unsaved text, then quit, close and reload, each with Cancel (text stays), Save
(disk bytes match) and Discard. Exercise save failure, no-buffer fast path and bounded
unresponsive-window prompt. Existing unrelated startup and lifecycle ordering stays.
Runtime instruments may answer the real native dialog, but cannot replace the guard,
buffer enumeration, persistence or quit logic under test. Capture actual trace order.

### Command exit codes

Read-only source searches return their normal results; no build or runtime checks
are required or represented as passed by this preflight.

## observation contract

The preflight identifies concrete source-app driving steps and signals for each
scenario, including a scratch store/profile and native-dialog observation. No live
provider or user workspace is needed. Do not claim runtime reproduction from reading.

## done criteria

The supervisor can review the proposed write set and ownership flow and assign a
bounded red-first implementation without guessing about saved/unsaved buffer state.
Report unresolved source contradictions with exact paths. One shot, report then stop.

## notes

The final D8 implementation is not yet assigned. The preflight must expose gaps in
the old three-file scope before authoring rather than stretch that scope silently.

## self-review checklist

- [x] Read-only scope and exact report criteria.
- [x] Relevant current source and vocabulary required.
- [x] No new signals, artifacts or runtime claims.
- [x] Eventual observation and state-loss risks stated explicitly.

## Preflight report — 2026-12-13

Fresh Sol reader completed the source-only preflight; no files changed and no runtime
gates ran. Main currently notes quit/stops the daemon before any buffer guard.
BrowserWindow.close is the common close entrypoint; native View Reload and live
unresponsive recovery use raw reload. did-start-navigation is too late to veto.

Dirty authority is every MOUNTED handle plus parked BUFFERS, compared with DISK by
session/path; the focused editor store and activeBuffer are insufficient. Equal
dirty copies can coalesce, divergent copies must remain visible with a refusal.
Existing writeBuffer changes text before write and returns status only; useSave
requires the shown view; saveForSend is session-specific with send-specific signals.
An extracted persistence primitive must preserve SHA, encoding, line endings,
refusal details and current caller semantics. EditorCentre's useRef handle initially
captures sessionId: verify rebind and park old state correctly before relying on it.

Proposed owners: Main windows/unsaved_lifecycle.ts for deadlines, request identity,
window/document validation, close/reload and quit approval state; renderer window
lifecycle handler for dirty enumeration, real save and final verify/seal. Candidate
existing writes: quit.ts, dialogs.ts, windows/create_window.ts, menu.ts,
windows/renderer_recovery.ts, channels/native_channels.ts, preload.ts,
web/window/boot.ts, buffers.ts, centre/use_save.ts, save_for_send.ts, EditorCentre.tsx
and centre/centre_extensions.ts. Exact new modules and bridge contract still need
supervisor ratification before implementation. Do not silently extend the old
three-file plan scope.

Main reads windows in parallel with a named finite deadline (proposed 1000ms), prompts
serially, treats timeout as unknown, and offers explicit Discard/Cancel for unavailable
renderers. A late Cancel invalidates earlier Discard approvals without deleting any
text. Recheck versions after dialogs/saves; preserve newer or failed text. Seal all
approved windows immediately before noting quit, releasing on abort. Coalesce repeated
requests and invalidate normal guard when backend death takes over. Bind every reply
to senderWindow, request and document; retire requests on navigation/close. Approved
Discard of an unresponsive window must not then wait forever in win.close.

Backend death reads available names over renderer IPC after unexpected SERVER_EXITED,
then uses existing Relaunch/Quit flow with that detail. Existing native dialog enum
only supports folder/record picking, so trace-level decision assertions require a
typed vocabulary amendment before emits. Candidate dialogs unsaved_quit, unsaved_close,
unsaved_reload, unsaved_save_failed, backend_stopped; candidate outcomes save, discard,
acknowledged, relaunch, quit plus existing cancelled. No amendment has yet been made.

Observation matrix: core nine quit/close/reload x Cancel/Save/Discard in sprint252
(red gate only, fresh Sol). Later implementation adds multiple windows/groups and
parked buffers; late edits, repeated close, conflicting disk save and CRLF; timed-out
scratch renderer (owned PID suspend/resume in finally); unexpected backend death.
Real save latch must intercept daemon POST file/written append, not the file-host PUT.
A service-host 409 may carry no API_REFUSED, so assert bytes and refusal directly.
Native dialog instrumentation records invocation/answers, not visual proof. Do not
assert strict cross-channel trace ordering without observing it. Full D8 remains open.
