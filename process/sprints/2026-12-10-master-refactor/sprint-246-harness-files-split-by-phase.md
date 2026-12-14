---
id: 246
card: test-harness 2f F17
status: closed
phase: 6
pass_kind: move
---

# Sprint 246 — split oversized harness files by the phases they drive

## scope

Split eight existing harness entry files into coherent rig, scene or assertion modules
beside their current entries. Preserve entry paths, cases, assertions, traces, timing
thresholds, cleanup and outcomes. Every resulting file must be under 500 lines at 100
columns. This is F17's existing first-wave move, not a product rewrite.

## prerequisites

Sprint 236 closed. No other dependency. Do not split file_service_parity.ts; its later
deletion is outside this card.

## context_files

Read only kit AGENTS.md, this card, additional supervisor instructions and source.
User overrides wider kit startup reading; no BLACKBOARD, WORKING_AGREEMENT or archives.
Read these eight files fully before choosing their phase boundaries:
- harness/request_deadlines.ts
- harness/shakeout/editor_inspector.ts
- harness/shakeout/editor_search.ts
- harness/shakeout/fanout_and_polls.ts
- harness/shakeout/four_windows_load.ts
- harness/shakeout/language_load.ts
- harness/shakeout/signin_load.ts
- harness/shakeout/write_rate.ts
Also read harness/gate_index.ts for existing commands and the helpers each entry uses,
scripts/check_file_size.py and scripts/baselines/entries.py for baseline semantics.

## signal contract

Existing gate assertions and trace contracts remain identical. No new tags, thresholds,
normalization, skipped cases or known-failing entries. Each entry still runs through its
existing gate-index command. A failure is investigated as a real observation, not hidden.

## artifact contract

Allowed: the eight source files, new phase modules beside them using clear prefixes
that identify their entry, this card/report, and
scripts/baselines/entries/harness-F17.json. No product or gate-index/package change is
needed merely to move helpers behind existing entry paths. If a shared import contract
or path-bound ESLint suppression must relocate, report the exact narrow change before
editing; allowances may move but never grow. Supervisor owns canonical registry rows.

Capture the original definitions and assertion/case inventory before editing. Move
complete definitions and coherent scene phases, adjusting only imports, exports and
necessary explicit arguments. Avoid rewriting logic, renaming locals throughout the
moved code, scattering tiny wrappers or copying fixtures. Extracted helpers keep their
source-relative paths correct; side effects and app/process cleanup remain at the same
lifecycle point. Do not split a function merely at a line count without a phase boundary.
Do not change behavior to make a measurement pass. Report the phase/file map before edits.

Delete the eight size allowances via the per-card entry and add no replacement allowance.
The current check may pass because its baseline permits these files; record their
pre-split size/allowance evidence honestly rather than claiming an unobserved red exit.
Afterwards the real file-size check exits 0 and holds none of these eight or new modules.
New names use full words; file headers only, no new inline explanation. All files remain
under the weighted 100-column limit; preserved legacy test strings use the existing gate.

## observation contract

Each of the eight existing indexed commands runs after the move. Preserve case totals
and all assertions; report before/after static moved-definition evidence as well as the
actual runtime outcomes. Use existing isolated launch helpers, scratch stores and
deterministic/local scripted drivers only. Never use the installed app or real store.
If an existing gate requires a non-deterministic provider, report that before running it.

## command exit codes

File-size check: 0 after removal of allowances. Required selector:
`PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base c043fec0 --run`
exits 0; it should run the changed entry gates through the index. Record its selection
and do not rerun the same gates separately if this already covered all eight. Build only
as needed to drive those gates. Normal hooks and changed-file checks: 0. No full suite
or all-gates command. Broad verification belongs to stage end.

## done criteria

Same eight entry points, behavior and assertions; coherent phase modules, no file over
500 lines, all eight size allowances removed, selected indexed commands and hooks green.

## self-review checklist

- [x] One existing plan row covering eight oversized entry files; all are move-only.
- [x] Phase boundaries and moved-definition evidence precede runtime grading.
- [x] Gate entry paths and behavior stay stable; no broad configuration rewrite.
- [x] More than two files necessary for the eight listed splits and their destinations.
- [x] Selector and affected indexed gates only; full suite deferred.

## where to work

Only paired card/harness-phase-splits worktrees. Give proposed phase map before edits.
Commit reviewable move groups with normal hooks and push each commit; no merge, bypass,
shared reset or stash. Commit report/card pending. Extra scope requires supervisor notice.
One-shot builder: finish report then stop.

## signal report

Commits, exact commands/exits, phase/file map, moved-code/assertion evidence, gate results,
baseline changes. Rubber Duck Pass for missing pairs, order, vocabulary, payload, timing
and tone. Supervisor independently reviews, integrates and closes.

### Worker Signal Report

Source commit `a610a30a`.

Card-level verification used the paired worktree’s source build, scratch stores, the deterministic
driver and the sign-in gate’s scripted CLI stand-in. The supervisor retained
`editor_inspector` for stage-end verification because its indexed command launches the live
roster and waits for a model to edit the scratch repository. The exact selector with `--run`
would execute that entry, even with the Python marker set. The card stays pending.

#### Phase map and static evidence

Weighted lines use the repository’s 100-column accounting. Each pre-split size matched its
existing allowance. The per-card overlay drops all eight size allowances and adds none.

| Entry | New sibling module and phase | Before | Entry / module | Preserved assertion sites |
| --- | --- | ---: | ---: | --- |
| `request_deadlines.ts` | `request_deadlines_port_scenes.ts` holds the socket and port rig, pane deadlines and closes, and the window-link scene. | 648 | 253 / 419 | 32 `check` calls, 3 `windowTagCheck` calls, 1 throw |
| `editor_inspector.ts` | `editor_inspector_caret_scene.ts` performs the hand saves and checks the editor caret and file outline. | 522 | 419 / 111 | 24 throws |
| `editor_search.ts` | `editor_search_query_scene.ts` covers name and content queries, search options, navigation and the search anchor. | 686 | 448 / 252 | 35 `untilSettled` calls, 23 throws |
| `fanout_and_polls.ts` | `fanout_and_polls_scene.ts` sets up streaming panes and drives fan-out, both stops and editor reads. | 680 | 356 / 345 | 4 step calls, 6 verdict pushes, 5 `verdictOf` calls, 2 throws |
| `four_windows_load.ts` | `four_windows_load_boot.ts` discovers and measures new windows and provisions their sessions. | 531 | 357 / 199 | 4 step calls, 7 throws |
| `language_load.ts` | `language_load_switch_checks.ts` checks both daemon route states and the in-window lens switch. | 590 | 402 / 211 | 16 step calls, 10 throws |
| `signin_load.ts` | `signin_load_scene.ts` sets up streaming panes and drives the scripted CLI card through pick, input, exit and cancellation. | 603 | 292 / 337 | 1 step call, 4 verdict pushes, 6 `verdictOf`, 5 `missedStep`, 3 `check` calls, 2 throws |
| `write_rate.ts` | `write_rate_setup.ts` provisions the writer and streaming panes and prepares the editor before the writes. | 539 | 397 / 157 | 5 step calls, 1 verdict push, 5 `miss` calls, 4 throws |

An AST comparison against `c043fec0` matched the assertion statements and expressions before
and after each split. It matched 137 complete moved definitions and 85 contiguous statements
inside the two extracted editor scenes. Four language checks take explicit references to the
existing step recorder or tracker. The comparison normalized that argument threading.
The route tables retain 40 classification inputs and 13 close-survival inputs.
The inspector’s live launch, request, trace read and final cleanup remain in its entry.
The two editor entries call the extracted scenes where their statements originally ran.

The reported ESLint suppressions followed the existing code. Counts per rule match the base.
The deadline module takes 5 `id-length` findings. The inspector module takes 2
`id-length`, 2 `no-unsafe-assignment` and 5 `no-unsafe-member-access` findings.
The search module takes 27 `id-length` and 5 `no-unnecessary-type-assertion` findings.
The sign-in module takes 2 `id-length` findings. The inspector’s inline `no-explicit-any`
directive moved verbatim with the endpoint helper. The first commit attempt reached the names
hook and found the existing `ctx` declaration in the fan-out scene after the file was staged.
The overlay moves one of the two established name allowances to the scene, preserving the total.

#### Command results

| Command | Exit | Output or result |
| --- | ---: | --- |
| `npx tsc -p harness` | 0 | Harness compilation |
| `npx tsc -p electron` | 0 | Source Electron build |
| `npx vite build` | 0 | 344 modules transformed. Vite printed its config-loader and chunk-size warnings |
| `python3 scripts/check_file_size.py` | 0 | 12 unrelated oversized files held. The 16 F17 paths are below the limit |
| `python3 scripts/check_names.py` | 0 | 2800 existing findings held in 736 files |
| `PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base c043fec0` | 0 | 0 specs and 14 gates listed below |
| Selector with `--run` | Deferred | Runs the existing live `editor_inspector` entry |
| Targeted indexed runner below | 0 | 13 ok, 0 failed, 0 known failing |
| `git diff --cached --check` | 0 | No output |
| Normal hook on source commit | 0 | All applicable hooks passed after relocating the existing names allowance |

The 13 deterministic names ran once through the indexed runner.

```sh
env -u SHAKEOUT_APP PYTEST_ADDOPTS='-m "not realmodel"' npx tsx harness/run_gates.ts --names editor_search,four_windows_load,four_windows_load_window,write_rate,write_rate_window,fanout_and_polls,fanout_and_polls_window,signin_load,signin_load_window,language_load_off,language_load_on,language_load,request_deadlines
```

| Indexed names selected | Exit | Runtime evidence |
| --- | ---: | --- |
| `editor_inspector` | Deferred | Live roster. Static preservation verified |
| `editor_search` | 0 | 7 folded rows in 5 files, 4 ordered writes, 18 query traces and 19 file-service search traces. Anchor row 3 named `EDITOR_DRAWN` at seq 64 |
| `four_windows_load`, `four_windows_load_window` | 0 each | 4 windows and 3 streaming panes per window. Both peaked at 20 streams. Boot, reload, editor and close checks passed. Quit took 1158 and 1178 ms |
| `write_rate`, `write_rate_window` | 0 each | 100 writes in each mode. Tree, file and search settled within 2000 ms and the other pane replied and read |
| `fanout_and_polls`, `fanout_and_polls_window` | 0 each | 3 child and 2 run panes attached in both modes. Both stops and the editor settled within their original bounds |
| `signin_load`, `signin_load_window` | 0 each | Two scripted cards and 20 echoed keystrokes per run. Both status and outcome traces matched |
| `language_load_off`, `language_load_on`, `language_load` | 0 each | Off requests held at most 1 ms. Both on runs shared concurrent work and drew the off state after the lens toggle |
| `request_deadlines` | 0 | 34 passes across 18 route families, 40 classifications and the pane, window and daemon scenarios |

#### Rubber Duck Pass

The runtime assertions read `EDITOR_DRAWN` for the tabs drawn, the search query and file-service
records for the queries answered, and `FileWritten` for the four writes in order. The fan-out
trace recorded three `DELEGATE_CHILD_STARTED` and two `RUN_STARTED` signals, with the child and
run pane opens and the run record attachments matching those counts. The sign-in checks read
the auth status, prompt and completion for each pane. The deadline gate recorded pane timeout and cancellation, a queued pane timeout, then the window’s queued timeout, host timeout and caller abort.

The deterministic run showed no missing pairs, order violations, vocabulary or payload anomalies, unexpected timings or tone changes in the checked traces. The inspector’s runtime pairings, ordering, vocabulary,
payload, timing and tone remain pending stage-end observation. The static comparison covered the
unchanged assertions and strings.

## Supervisor integration review

Reviewed all eight extracted owners and their entry residuals. The moved definitions
and assertion inventories are preserved; fresh independent review reconstructed
the inspector/search statement sequences and checked sign-in/language argument
threading. Supervisor independently passed request_deadlines and editor_search.
Builder passed all13 deterministic selected gates. Existing live editor_inspector
and therefore the full selector remain explicit stage-end obligations, not passes.
Canonical ownership added for all eight modules after archiving the agreement.
No size allowance remains for them, and suppression totals did not grow. Merge CI
is required before closure or the dependent controller16 integration.

## Supervisor close

Merge7862e7a3 passed CI49208953151: all four jobs green. Static/move and
deterministic observation contracts pass. Existing live inspector/full-selector
obligations remain explicitly scheduled at stage end. No new Rubber Duck anomaly.
