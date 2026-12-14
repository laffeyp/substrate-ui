---
id: 252
card: window-editor D8 regression phase
status: pending
phase: 6
pass_kind: functional
---

# Sprint 252 — reproduce losing unsaved edits on leaving a window

## scope

Write the red-first source Electron gate for D8. Type a real editor buffer, then try
quit, closing its window and reload. A native prompt must offer Save, Discard and
Cancel before losing dirty text. This assignment authors the regression gate only;
it does not implement the guard or close D8. A fresh builder will implement after
supervisor review. Keep it a focused deterministic gate with real UI and file writes.

## prerequisites

Read-only D8 preflight (sprint 251) completed. No product changes are prerequisite
for the intentional red regression. Paired base is UI c7323761 / substrate 1479ab11.

## context_files

Read only sdd-kit-3/AGENTS.md, this card, supervisor instructions and relevant source.
User overrides the broader kit startup list. Do not read other cards or plans.
- harness/library/{launch,scratch_repository,binding,window_reading,main_process_driving,trace_reading}.ts
- harness/shakeout/lifecycle_gates.ts and renderer_crash_recovery.ts (actual paths via rg)
- nearest editor-save gate and harness/gate_index.ts
- electron/main/quit.ts, dialogs.ts, menu.ts, windows/create_window.ts
- web/app/editor/buffers.ts, centre/use_save.ts, web/editor/EditorCentre.tsx
- web/vocabulary/signals/versions/current.json and generated Signal enums
Read complete relevant helper/owner modules before authoring; resolve actual paths.

## signal contract

### Emits

Gate emits no new product signals. Observe existing FILE_WRITTEN, WINDOW_CLOSED,
WINDOW_BOOTED, APP_QUIT_REQUESTED, SERVER_EXITED, APP_QUIT_COMPLETED as applicable.

### Consumes

Existing source-app UI, scratch disk bytes, native dialog invocation and source trace.

### Invariants

No fake saves, injected buffer state, replacement quit/guard implementation, paid/live
provider, user workspace or real user's app. The only native boundary instrumentation
may record showMessageBox arguments and answer the actual prompt. Never fake a prompt
when product code does not call it. No new vocabulary values or assertions pretending
current NATIVE_DIALOG_CLOSED enums already cover Save/Discard.

## artifact contract

### Files created

harness/shakeout/unsaved_on_quit.ts. If needed for the 500-line limit, one focused
harness/shakeout/unsaved_on_quit_support.ts for launch/driving helpers, not generic
infrastructure. This sprint card.

### Files modified

harness/gate_index.ts: register unsaved_on_quit using existing conventions only; do
not run it as part of an existing green set until implementation is green. If indexing
requires a red-gate status unsupported by current index, leave it standalone, report
that fact and request the narrow Knip entry instead of inventing status or exemptions.
Append report to this card. No product code, other cards, registry, blackboard, baseline
or vocabulary edits. Report any extra scope needed before editing.

### Content assertions

Use deterministic sessions and independent scratch app/store/profile for each action
when necessary. Open a scratch file with the real editor and type through Playwright.
Exercise quit through app.quit(), close through BrowserWindow.close() or the existing
Close Window menu, and reload through the actual View Reload menu entry. For each:
Cancel preserves exact editor text, dirty marker, original disk bytes and document
identity. Save writes exact edited bytes before the action completes. Discard leaves
original disk bytes and allows the action. Include a CRLF save fixture. Prompt must
name the dirty file and offer all three choices, parented to the affected window.
Avoid pinning incidental prose; report exact observed arguments for later review.

Red evidence must show absent guard/lost text on current source for at least quit,
close and reload, not a driver timeout or missing fixture. Design per-scenario
selection so each red case can run independently without nine repeated broad runs.
On green the full nine-case matrix must run unchanged. Bound every wait and clean up
only owned child processes/scratch stores in finally. Do not let app exit race the
assertion into a generic closed-page error: record whether the intended prompt was
called, whether disk changed, and whether the requested action already completed.

More complex multi-window races, held saves, unavailable renderers and backend-death
coverage belong to the implementation phase. Do not weaken these later obligations;
this regression card is deliberately bounded to the core nine-case contract.

### Command exit codes

Build source app using normal command: 0. Run selected Cancel scenarios separately
for quit, close and reload: expected nonzero with behavioral evidence. Run selector
inventory against c7323761; do not run broad Electron sets or live models. Normal
static hooks and git diff --check must exit 0 even though gate runtime is intentionally
red. Commit and push explicit paths with normal hooks; no --no-verify or baseline growth.

## observation contract

Report the actual native dialog calls (including none), the edited file before/after,
window/document survival, and trace sequence for each selected red case. Exact bytes
are the persistence assertion; existing emitted trace supplies lifecycle evidence.
Native-dialog interception alone is not evidence of a visible native dialog; label it
as invocation-level instrumentation. The implementation phase will satisfy visual
observation. Real app drives the actual quit, close and reload paths.

## done criteria

The core nine-case regression gate exists, the three representative Cancel paths fail
for the intended missing-guard behavior, static checks pass, and evidence is recorded.
Leave status pending; passing implementation and integration are not this assignment.

## notes

Preflight: before-quit currently notes/stops the daemon immediately; close converges on
win.close(); View Reload is a native role. Dirty buffers can be mounted or parked,
and existing focused save helpers do not cover every window. The regression begins
with one visible dirty buffer so it reproduces the known defect without expanding
into implementation. Every new module has one descriptive header and full-word names.

## self-review checklist

- [x] One regression gate with a bounded nine-case matrix.
- [x] Real source UI, deterministic session, exact disk assertions.
- [x] Existing vocabulary only; no mocked success path.
- [x] Intentional red evidence precedes any product fix.
- [x] Cleanup and per-scenario execution explicitly required.

## where to work

Only the assigned card/unsaved-lifecycle paired worktree. One shot: report commit,
commands/exits, reproducible red evidence and Rubber Duck observations, then stop.

## Signal Report

The source-app gate opens `lifecycle.txt` in a real deterministic session and types
through Playwright. Each case gets its own Git repository, Electron profile and
app store. The three Save cases use CRLF fixtures and check bytes both at the
first destructive boundary (window closure or navigation start) and after the
action. Each Cancel case checks the renderer's document lifetime, session, active
file, dirty marker and exact text. The named index entry has empty set membership
while the gate is red.

### Commands and exits

- `npm run build` exited 0. Mypy checked 166 source files and Vite built the bundle.
- `npx tsx harness/shakeout/unsaved_on_quit.ts --list` exited 0 and listed the nine
  action and choice combinations. Run the same command without a selector to
  execute the full matrix after implementation.
- `npx tsx harness/run_gates.ts --names unsaved_on_quit --list` exited 0 and listed
  the new gate alone. The ordered `--set <set> --list` outputs for all 24 existing
  sets matched the `c7323761` index, including all 173 entries in `electron`.
- `npx tsx harness/shakeout/unsaved_on_quit.ts quit:cancel`,
  `npx tsx harness/shakeout/unsaved_on_quit.ts close:cancel` and
  `npx tsx harness/shakeout/unsaved_on_quit.ts reload:cancel` each exited 1.
  Each activated the corresponding app path and reported that it completed
  without a prompt, destroying or replacing the dirty document.
- `git diff --check` exited 0. The commit ran the normal static hooks.

### Runtime observation on UI c7323761 and substrate 1479ab11

All three fixtures started with exact UTF-8 bytes
`"original first line\noriginal second line\n"`. The active editor showed
`"edited first line\noriginal second line\n"` and its visible dirty marker before
the action. After each action, the exact disk bytes still matched the original.
The native `showMessageBox` invocation list was empty in all three cases, so
there were no arguments to record and no dialog response was sent. The gate
instruments native invocations. Visual observation belongs to implementation.

| Selector | Window and document after the request | Trace in order |
| --- | --- | --- |
| `quit:cancel` | The Electron process exited and the edited window and document were gone. | `WINDOW_BOOTED` → `APP_QUIT_REQUESTED` (`app`) → `SERVER_EXITED` (code 0, expected) → `WINDOW_CLOSED` → `APP_QUIT_COMPLETED` (zero lost signals) |
| `close:cancel` | The edited window closed on macOS. Its document was gone. | `WINDOW_BOOTED` → `WINDOW_CLOSED` |
| `reload:cancel` | View Reload kept the same BrowserWindow and session, but started a new document lifetime with no active file, dirty marker or editor text. | `WINDOW_BOOTED` → `WINDOW_BOOTED` for the same window |

### Rubber Duck Pass

- Quit began (`app`). The server ended with its expected exit and code 0.
  The edited window closed. The launch ended with zero lost signals.
- Close followed the existing window boot with the edited window's close.
- Reload booted a second page in the same window. No `FILE_WRITTEN` appeared
  in any of the three traces.
- Missing prompt and document survival are the intended red observations.
  The existing native dialog signal describes file pickers. The gate records
  message-box calls directly and emits no new product signals. The guard,
  the complete green matrix and visual observation remain for implementation.

## Supervisor review

Read the complete474-line gate and verified that only the native dialog boundary is
instrumented, with actual app/close/reload actions, real editor typing and exact disk
checks. Selector inventory against c7323761 exited0: zero specs and this one named
gate. The intentional red gate belongs to no existing set; full green matrix remains
required before enrollment. Independently ran reload:cancel (exit1), confirming a new
document lifetime in the same window/session, no native prompt invocation, original
disk bytes intact and dirty text gone. Exact output: /tmp/sprint252-supervisor-reload.log.
This is a behavioral failure, not a driver timeout. No production code changed.
