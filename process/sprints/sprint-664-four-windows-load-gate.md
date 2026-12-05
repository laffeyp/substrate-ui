# Sprint 664 — end-to-end test: four windows, each with several panes and an editor

```yaml
---
id: 664
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (stage 1, added 2026-12-05)
---
```

## scope

Every window shares one network session: `electron/main.ts:727` creates each `BrowserWindow` with no `partition`, so Chromium's six-connections-per-origin limit is one pool for all windows together, not one per window. No gate runs more than one window under load. `harness/shakeout/new_window.ts` and `electron_security.ts` open a second window and do nothing in it. This is the use the Architect runs daily, and the one the stream design was never tested against.

In the Electron shell from source, on the deterministic driver: open four windows. In each, open three session panes attached to sessions whose turns are streaming, as card 657 builds them, and open the editor on a workspace of its own. Then, in every window at once, do what a person does: open a file, scroll a large file, run a search, type and save, let the watch fire. Then send a turn in one pane of the fourth window. Then quit with ⌘Q.

Assert, each with a time bound and the request named on failure: every editor read and search in every window settles within 5 s. Each save lands on disk. Each watch change refreshes its window's tree within 2 s. The new turn's reply streams into its pane. Closing one window releases its streams, measured as the count of open streams before and after. ⌘Q with four windows quits within card 658's baseline. Report the number of open streams per window and in total when each request was sent.

It fails today: twelve streams compete for six connections. Verifiable property: today it fails, naming the pending requests by window and pane. With one window of two panes it passes. It runs as `npm run gate:windows`, outside `gates:electron` until milestone 1. From then on it must pass, and it joins the chain.

The record host (stage 3) must serve all four windows. It has one host process, a port per pane in every window, and ports posted only to windows main created. This gate is the check that the host design holds for more than one window. Stage 3's cards cite it.

## prerequisites

- 657 (reuse its streaming-pane and editor drivers; this card adds windows, not a second driver set).
- 658 (the ⌘Q baseline).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` ("Per-pane record streams", "The preload and main").
- `electron/main.ts` (window creation `:727`, the menu's new-window command, `isExternal`, the quit path); `harness/shakeout/new_window.ts`.
- Card 657's gate and `harness/shakeout/lib/`.

## signal contract

### Emits

None new. Reads the window and stream tags and `APP_QUIT_REQUESTED` from the locked vocabulary.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`.
- Nothing read from or written to `~/.substrate*`.

## artifact contract

### Files created or modified

- `harness/shakeout/four_windows_load.ts` (created).
- `package.json` (modified): `gate:windows`.

### Command exit codes

- `npm run gate:windows` exits 1 today, naming pending requests by window and pane; with `WINDOWS=1 PANES=2` it exits 0.
- `npx eslint harness/shakeout/four_windows_load.ts` and `npx tsc -p harness --noEmit` exit 0.

## observation contract

- The gate's output: streams open per window and in total, each request's queue time, the stream count before and after one window closes, the ⌘Q time.
- One screenshot per window at the moment of the measurement.

## done criteria

The app's daily shape, several windows each with live panes and an editor, has a test that fails for the stated reason today and must pass after milestone 1.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers window creation and the shared session.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
