---
id: 244
card: window-editor D3a
status: pending
phase: 6
pass_kind: functional
---

# Sprint 244 — Open Record binds the originating focused pane

## scope

App.openKey currently snapshots state then always attaches the picked record through
vmOf().get(1). Use the focused pane in that captured state instead. A native File >
Open Record command from focused pane 2 must bind pane 2, preserving pane 1. Only this
half of D3 is in scope; deep-link routing and future bindPane ownership remain for W5.

## prerequisites

Sprint 236 closed. First wave, no window-store dependency.

## context_files

Only kit AGENTS.md, this card, additional supervisor instructions and relevant source.
User overrides wider kit startup reading.
- web/app/App.tsx, openKey method and two-pane focus controls
- harness/shakeout/record_open_signals.ts
- harness/library/launch.ts, binding.ts, window_reading.ts, trace_reading.ts
- harness/gate_index.ts and run_gates.ts
- Existing two-pane gate helpers as needed

## signal contract

Existing RECORD_OPENED has how=open_record and outcome=attached for pane 2, with pane
context and payload agreeing. Verify actual pane binding/record root; a trace alone is
insufficient. Pane 1 retains its prior session/record. No new vocabulary.

## artifact contract

Add harness/shakeout/open_record_focused_pane.ts, register it in harness/gate_index.ts
as an electron gate, and change only the target pane in App.openKey. This card/report
is allowed. No shared baselines, other App refactors, dialog behavior or deep links.
Keep the existing openKey state capture, so the dialog belongs to the pane that opened
it even if focus changes while the native dialog answers.

Write and commit the real gate before the fix. Start an isolated Electron app with
launchArgs, deterministic scratch sessions and two panes. Focus pane 2 and use the real
menu-open-record action with main's native dialog stub returning a real scratch record
root. Assert pane 2 is bound and pane 1 unchanged; assert the trace context/payload.
The gate must exit nonzero on the current get(1) implementation for the pane assertion,
not fail because setup cannot open a record. After the one-line fix it exits 0.
Do not substitute direct controller attach for driving File > Open Record.
Keep all existing assertions in record_open_signals.ts and run it unchanged.
New gate under 500 lines/100 columns, full-word names, descriptive file header only.
App's existing size allowance cannot grow. No baseline or dependency increase.

## observation contract

Record both pane IDs and their before/after session or record identities, the picked
root, exit codes and RECORD_OPENED trace evidence. Scratch HOME/store/trace/user-data
only through existing launch helpers. Never touch installed app or real store. Stop
only processes this gate started and clean up its scratch resources.

## command exit codes

Build as needed to execute actual Electron behavior. New gate: nonzero red, 0 green.
Existing record_open_signals gate: 0 green. Required normal hooks and changed-file
checks: 0. Run the changed-file test selector from `a95be77a` and the Golden Master
comparison for the renderer change. No full unit/Python suite, all-gates run or
whole-stage verification.

## done criteria

Real menu/dialog reproduction proves pane 2 binds while pane 1 stays unchanged, existing
record-open trace gate remains green, and the product change is restricted to pane choice.

## self-review checklist

- [x] One pane-choice correction, separate from deep-link and window-store changes.
- [x] Real failing gate first; actual binding and signal context verified.
- [x] No vocabulary growth or shared baseline edit.
- [x] Gate/index/product are the three files needed for this behavior proof.
- [x] Minimal targeted gates; build only to run them.

## where to work

Only paired card/open-record-pane worktrees. Push every commit, normal hooks; no merge
or bypass. Commit card/report leave pending. Report extra-file needs before edits.

## signal report

The Electron gate ran the File > Open Record menu action with pane 2 focused. The
main-process dialog stub returned a real deterministic record after focus had moved
to pane 1. Each pane started on a distinct deterministic session in the scratch
store. Each run used a scratch HOME, store, traces and Electron profile.

- `6941186f` committed and pushed the gate and its index entry before the fix.
- `d8700cea` changed `App.openKey` to read `s.focused` from the captured state.
- `App.tsx` measured 2,311 lines at 100 columns on both revisions. The gate is 132
  lines and fits within 100 columns.

### Red and green evidence

**Red, exit 1.** Pane 1 began on session `s_58092b6ffcc248f2b3456fc9`. Pane 2 began
on session `s_904f75192b03479591585776`. The picked root was
`/var/folders/zy/6l9pgpls6fz1wmkf6m_5ct8m0000gn/T/electron-shakeout-state-HBE4NK/sessions/s_904f75192b03479591585776/record`.
Pane 1 ended with that root as its name and a null session ID. Pane 2 retained its
session and its null name. The gate failed on “pane 2 should bind the picked record
root” after the stream opened. `window-1.jsonl` recorded `RECORD_OPENED` at
`proc_seq=90` and `ts=918.7` with context and payload `pane_id=1`,
`how=open_record`, and `outcome=attached`.

**Green, exit 0.** Pane 1 retained session `s_a603c4e3f6d84e75b4d4e9c5` and its null
name. Pane 2 moved from session `s_8dc232d494ea48238f386874` to a null session ID.
Its name became the picked root,
`/var/folders/zy/6l9pgpls6fz1wmkf6m_5ct8m0000gn/T/electron-shakeout-state-Fle7O1/sessions/s_8dc232d494ea48238f386874/record`.
`window-1.jsonl` recorded `RECORD_OPENED` at `proc_seq=92` and `ts=908.2` with
context and payload `pane_id=2`, `how=open_record`, and `outcome=attached`.
The red and green stores, and the existing gate's store, were absent after teardown.

### Command exits

| Command | Exit | Result |
| --- | ---: | --- |
| `npx tsc -p electron && npx vite build` | 0 | Built Electron main and the baseline renderer |
| `npx tsx harness/run_gates.ts --names open_record_focused_pane` (red) | 1 | Picked record attached to pane 1, then pane 2's binding assertion failed |
| `npx vite build --logLevel warn` | 0 | Rebuilt the renderer with the fix |
| `npx tsc -p harness` | 0 | Harness typecheck passed |
| `npx tsx harness/run_gates.ts --names open_record_focused_pane,record_open_signals` | 0 | Two gates passed |
| `npx tsx scripts/smallest_test_set.ts --base a95be77a --run` | 0 | Selected the new Electron gate and passed it |
| `npx tsx harness/golden_master.ts --compare` | 0 | Both streams for each of the three records matched their captures |
| `git diff --check a95be77a` and changed-file Prettier, ESLint and size checks | 0 | Passed |
| Normal commit hooks and pushes | 0 | Passed for the gate and fix |

The first draft of the gate failed during setup because tsx injected a helper into a
serialized callback. The inline read removed that dependency. The first commit
attempt caught an enum/string comparison, which the gate now converts explicitly.
The qualifying red run used the committed gate code and failed at the binding check.

### Rubber Duck Pass

- Red `RECORD_OPENED` — pane 1 attached a record read-only through File > Open Record
  when its stream opened.
- Green `RECORD_OPENED` — pane 2 attached a record read-only through File > Open Record
  when its stream opened.
- Existing gate, first `RECORD_OPENED` — pane 1 attached a record read-only through
  File > Open Record when its stream opened.
- Existing gate, second `RECORD_OPENED` — pane 1 attached a record read-only through
  a deep link when its stream opened.
- Existing gate, third `RECORD_OPENED` — pane 1's deep-link request to attach a record
  read-only was refused when the record stream failed.

The red trace and pane state agreed on the misrouting. The fix resolved that pane
selection, and the green trace and pane binding agreed on pane 2. The focus switch
occurred between dialog request and response in both trials. The new gate's open
outcomes paired with the observed bindings, the existing trace retained its expected
order, and no vocabulary, payload shape, timing or tone anomalies remained.
