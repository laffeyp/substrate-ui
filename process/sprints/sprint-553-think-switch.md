# Sprint 553 — the thinking switch

```yaml
---
id: 553
status: closed
status_note: 2026-11-30. /think on|off|auto over driver_params.think; Snapshot.think read at attach and open; the bar line's tail gains `think`; setThink merges over a fresh GET of the whole driver_params dict. Graded: npm run build 0; test:unit 274 pass; test:py 445 passed / 5 skipped; vm_smoke 12 steps; npm run gates:electron 0 against the 13:26 bundle (all gates, incl. editor_find_and_close). Beyond the card: six anchored bar-line assertions in controls_mid_session and language_bar_line updated for the trailing `think`; three harness/script .py files whose `substrate_boundary` import ran without the repo root on sys.path fixed (lib/prompt_after_change.py, fixtures/write_session_shapes.py, scripts/read_trace.py); tool_output_text's stale 8,000-byte-cap assertion corrected for kernel cbf54b3e's 48,000-byte cap; Search.tsx swallows a search response that lands after the editor view unmounts (S11).
phase: thinking-output
pass_kind: functional
depends_on: []
plan: process/planning/2026-11-29-thinking-output/RESEARCH-2026-11-29-thinking-output-r2.md
---
```

## scope

A user-facing switch for the model's thinking: `/think on|off|auto`, the current value drawn on the bar line's settings tail, and the snapshot field both read from. The parameter already exists end to end (`driver_params["think"]`, honored at `server.py:395`, PATCHable through `set_driver_params`); nothing in the UI exposes it. This sprint is substrate-ui only. The one trap is that `PATCH /api/session/<id>` replaces the whole `driver_params` dict, so the command reads the session's current params and merges `think` over them rather than sending the one key alone.

## prerequisites

- none (substrate-ui only; the parameter and the PATCH seam already exist)

## context_files

- `process/planning/2026-11-29-thinking-output/RESEARCH-2026-11-29-thinking-output-r2.md` (round 2 §2.3, §4, §5)
- `web/vm/types.ts` (the `Snapshot` interface)
- `web/vm/session_controller.ts` (`EMPTY_SNAPSHOT`, `openSession`, `attachRecordRoot`, `attachExisting`, `setControl`, `slashCommands`)
- `web/reveal/transcript/useController.ts` (the second `EMPTY_SNAPSHOT`)
- `web/reveal/settings_tail.ts` and `web/reveal/__tests__/settings_tail.spec.ts`
- `web/app/ActivityLine.tsx` (the `settingsTail({...})` call site)
- `web/app/derive/control_notes.ts` (`CHOICE_NOTES`)
- `web/app/derive/slash.ts` (choices render only when `CHOICE_NOTES` has them; read, do not change)
- `server.py` (`_session_get`, `_session_patch`) and `../substrate/src/substrate/topologies/session_registry.py` (`set_driver_params`)
- `BLACKBOARD.md` (the 2026-11-29 `user` entries: persist-all; normal-sized sprints)

## signal contract

### Emits

No new tag. `/think` rides the existing `SLASH_ROUTED` (`cmd: "think"`) that `submitLine` already fires for every slash command. The window vocabulary (`web/vm/signals/versions/current.json`, v0.76) is not touched, so `npm run signals` stays green. The fold toggle tag the presentation will need is sprint 555's.

### Consumes

- the manifest's `driver_params` (`GET /api/session/<id>`)
- `PATCH /api/session/<id>` with `driver_params`

### Invariants

- The PATCH merges: the session's current `driver_params` is read first, `think` is set or deleted on a copy, and the whole dict is written back. A plain `{think}` PATCH that clobbered a picked `driver_version` is the failure this forbids.
- `auto` deletes the key (the manifest's spelling of "let the probe decide"); `{}` after the delete is sent as `null`, which the server also reads as clear.
- The switch writes no session-record field: `SessionChanged.field` covers `driver`, `bundle`, `per_turn`, `date`, not `driver_params`. The record's evidence of a turn's thinking is sprint 554's `ModelThinking` frames (a turn with thinking off carries none). Recorded as `deferred` with that revisit condition.
- The window vocabulary and the kernel vocabulary are untouched.

## artifact contract

### Files created

- none

### Files modified

- `web/vm/types.ts`
- `web/vm/session_controller.ts`
- `web/reveal/transcript/useController.ts`
- `web/reveal/settings_tail.ts`
- `web/reveal/__tests__/settings_tail.spec.ts`
- `web/app/ActivityLine.tsx`
- `web/app/derive/control_notes.ts`
- `web/app/__tests__/app_inputs.spec.ts`

### Content assertions

- `Snapshot` carries `think: boolean | null`.
- `session_controller.ts` carries `async setThink(value: "on" | "off" | "auto")` and a `/think` entry in `slashCommands()` whose `choices` are `["on","off","auto"]`.
- `settings_tail.ts`'s `settingsTail` options carry `think: string` and the tail appends a `think` entry after `handoff`.
- `settings_tail.spec.ts`'s assertions end `· think auto`.

### Command exit codes

- `npm run build` returns 0 (tsc, harness tsc, electron tsc, mypy, eslint, vite).
- `npm run test:unit` returns 0 (vocabulary parity + the client specs).

## observation contract

- `/think` with no argument prints the current value (`auto` before any pick, because the manifest has no `think` key).
- `/think off` mid-session PATCHes `{driver_params: {...current, think: false}}`; a second `GET` shows `think: false` in `driver_params`. A pre-existing `driver_version` in the same dict survives the PATCH.
- `/think auto` mid-session deletes `think` from the dict; another key in the dict survives.
- The bar line's tail reads `think auto` / `think on` / `think off`, after `handoff`.
- The slash menu lists `/think` with its three choices and their notes; the current choice is marked.

## done criteria

`/think on|off|auto` works mid-session and pre-session, merges without clobbering sibling `driver_params`, and its state shows on the bar line; `npm run build` and `npm run test:unit` are clean.

## notes

- The merge reads fresh from `GET` inside `setThink` rather than trusting a snapshot copy of the whole dict: the snapshot carries only the tri-state `think` for display, and a fresh read cannot go stale.
- Pre-session, `setThink` patches `snap.think` and `openSession` folds it into `params.think` (an explicit `request.driverParams.think` wins). This mirrors `pickControls` for length/tone.
- `think` for a CLI driver (claude/codex/cursor-agent) is accepted and ignored by the resolver; the command does not gate on driver.

## self-review checklist

- [x] Scope is concrete and bounded (one paragraph; one verifiable property: the switch works and merges).
- [x] `context_files` covers everything needed; no design canon exists for the bar line beyond `settings_tail.ts`, which is included.
- [x] Signal contract references only existing tags; no vocabulary change.
- [x] Artifact contract is gradable: content assertions are greppable, command exit codes are runnable.
- [x] Observation contract present (`pass_kind: functional`).
- [x] Sprint size: eight files, one concept (the switch). Hard rule 6 bypass logged in `WORKING_AGREEMENT.md`'s hand-author log per the 2026-11-29 cadence ruling.
