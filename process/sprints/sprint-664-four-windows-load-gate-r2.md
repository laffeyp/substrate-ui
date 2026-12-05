# Sprint 664 — four windows under load, round 2: a window opens and reloads while the others hold streams

```yaml
---
id: 664
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md (gaps M02, P01, C17; card 665)
round: 2
supersedes: process/sprints/sprint-664-four-windows-load-gate.md (unchanged, pending)
---
```

## scope

Round 1 opens four windows, each with three streaming panes and an editor, drives what a person does in all of them, closes one and quits. Card 665's inventory found three things it does not measure. Add them to the same gate, `npm run gate:windows`.

1. **The window's own load, under the other windows' streams.** Every window shares one network session (`electron/main.ts:727`, no `partition`). A window's page, module script and stylesheet come from the daemon's origin (`main.ts:882` `loadURL`; inventory rows M02, P01) and queue in the pool the earlier windows' streams fill. Today's gates watch `/api/` only, so a page held in the queue is invisible to them. Open the windows one at a time, each after the previous ones hold their streams, and time each from `WINDOW_OPENED` (main's trace) to the window's `WINDOW_BOOTED` and to its four boot loaders settled (`/api/models`, `/api/session`, `/api/workspaces`, `/api/bundles`, `reveal.ts:57-60`). Bound: 5 s each. Fail naming the window and what was still pending.
2. **A reload under load.** Main reloads a window on the crash and the unresponsive-window recoveries (`main.ts:791`, `:826`). With three windows streaming, reload the fourth through the same call and time it to `WINDOW_BOOTED` and its pane's reattach. Bound: 5 s plus the streams' reattach under card 657's attach bound.
3. **The window's own turns.** Start each pane's streaming turn from the window, as card 657 round 2 does (`BUDGET_TURNS=window`), so each running turn's held `POST .../turn` is in the pool beside its stream. This is the use that makes twelve streams plus twelve held requests, not twelve streams alone.

Round 1's steps, bounds and property stay. Verifiable property: today the gate exits 1 naming pending requests by window and pane, and now also the window whose first paint or boot loaders missed 5 s; with `WINDOWS=1 PANES=2` it exits 0. It passes at milestone 1, where no window holds a connection in the renderer.

## prerequisites

- 657 round 2 (the `BUDGET_TURNS=window` driver), 658, 665.
- 664 round 1 built.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md` (whole) and `RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r3.md`.
- `process/sprints/sprint-664-four-windows-load-gate.md`, `process/sprints/sprint-657-connection-budget-gate-r2.md`.
- `harness/shakeout/four_windows_load.ts` (from round 1) and `harness/shakeout/lib/`.
- `electron/main.ts` (`createWindow` `:714-887`, the reload and `loadURL` calls at `:788-791`, `:826`); `web/reveal.ts`.

## signal contract

### Emits

None new. Reads `WINDOW_OPENED`, `WINDOW_BOOTED`, `WINDOW_REOPENED`, the stream tags and `APP_QUIT_REQUESTED`.

### Consumes

- The files named under context_files.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`.
- Nothing read from or written to `~/.substrate*`.
- Round 1's steps and bounds do not change.

## artifact contract

### Files created

- None.

### Files modified

- `harness/shakeout/four_windows_load.ts`: the open, reload and window-turn steps.

### Content assertions

- The gate prints, per window, the time from `WINDOW_OPENED` to `WINDOW_BOOTED` and to its boot loaders settled, and the reload's time.
- `npx eslint harness/shakeout/four_windows_load.ts` and `npx tsc -p harness --noEmit` exit 0.

### Command exit codes

- `npm run gate:windows` exits 1 today, naming pending requests by window and pane; `WINDOWS=1 PANES=2 npm run gate:windows` exits 0.

## observation contract

### UI driving steps

- Round 1's, with the windows opened in sequence through File ▸ New Window, the turns sent from each pane's input bar, and a reload of the fourth window through `webContents.reload()`.

### Expected log substrings

- The gate's own lines: per window, open-to-boot time, loaders settled, reload time, and the streams and held requests open when each was sent.

### Expected runtime signals

- `WINDOW_OPENED`, `WINDOW_BOOTED`, `WINDOW_REOPENED`, per window.

### Expected screenshot / visual state

- One screenshot per window at the moment its boot is measured.

## done criteria

The app's daily shape has a test that includes opening and reloading a window while the others stream, with each window's own turns held in the pool; milestone 1 has the gate that must pass.

## notes

- 664 round 1 stays as written. This round is a new file.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers window creation, reload and the boot loaders.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One file changed; one concept.
