# Sprint 670 — end-to-end test: a turn's fan-out and the window's polls, under streams

```yaml
---
id: 670
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md (gap: C11, C12, C13, C14, C16, S01, S02; card 665)
---
```

## scope

A turn can start work the window then watches by polling and by opening panes:

- **Background tasks.** `refreshTasks` (`session_controller.ts:699-712`) runs on each `bash*` `ToolResult` (`:2040`) and each `BackgroundTaskEnded` (`:2113`), with no in-flight guard, and re-arms every 3 s while a task runs.
- **Runs.** `refreshRuns` (`:717-730`) runs at attach, on `TopologyRunStarted` and `TopologyRunEnded`, and re-arms every 2 s while a run runs.
- **Delegate children.** `refreshChildren` (`:735-752`) runs when a `delegate` call is made within 60 s (`:1951`) and when it returns, and re-arms every 500 ms while a call is open: two requests a second for each pane with an open delegate call.
- **The panes those open.** Each child opens a pane that attaches by session (`attachExisting`, `App.tsx:629`: a stream, a manifest, a runs read, a graph read, a language read) and each run opens a pane that attaches by path (`attachRun`, `App.tsx:612`, `streamRecordByPath`, row S01). Each is one more stream in the pool.

Card 657 loads none of these: its one `bash` returns at the turn's end, and its sessions call no `delegate` or `build`. Card 651 captures the by-path stream on an idle app.

In the Electron shell from source, on the deterministic driver: one window; `PANES` (default 4) panes hold streaming turns as card 657 builds them. In a further pane a session's script is `delegate` with three children (`[["delegate", [{"task": "..."}, ...]]]`, as `harness/shakeout/delegate_pane.ts` and `tool_delegate_many.ts` drive it), then `build` twice (as `run_panes.ts`), then a `bash` in the kernel's background form (the form that writes `BackgroundTaskEnded`; read the kernel's `bash` tool for the argument that selects it) that runs for 30 s. Record, with each request named: the polls' rate by route (`/children`, `/runs`, `/tasks`); how many panes the fan-out opened and when each child's and run's stream attached; whether each new pane's attach and boot loaders settled within 10 s; whether the editor's reads in another pane settled within 5 s; the pool's occupancy (streams plus held requests) at each step. Then stop a run and a task from the window (`/run stop`, the activity line's stop) and time both.

Assert: every child and run pane attaches within 10 s of its start; the stop requests settle within 5 s; no editor read waits over 5 s. Report the poll rates as the baseline. Verifiable property: the gate prints the poll rate per route, the number of panes opened by the fan-out and each one's attach time, and the pool's occupancy at each step; it exits 1 naming pending requests when a bound is missed. If it passes today, it says so and gives the `PANES` count at which it first fails.

It runs as `npm run gate:fanout`, outside `gates:electron` until milestone 1, where it must pass. At stage 7 the polls become folds in the window host and the rates fall to zero requests; the gate then asserts no `/tasks`, `/runs` or `/children` request leaves the window.

## prerequisites

- 657, 665.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md` (whole) and `SEQUENCE-2026-12-05-connection-architecture-refactor-r7.md` (stage 7).
- `web/vm/session_controller.ts` (`:699-770`, `:1947-1955`, `:2018-2065`, `:2111-2146`); `web/app/App.tsx` (the delegate and run pane wiring, `:600-632`); `web/app/ActivityLine.tsx`.
- `harness/shakeout/delegate_pane.ts`, `run_panes.ts`, `tool_delegate_many.ts`, `connection_budget.ts`, `harness/shakeout/lib/`.
- The kernel's `bash` tool and `delegate` tool arguments.

## signal contract

### Emits

None new. Reads `DELEGATE_CHILD_STARTED`, `RUN_STARTED`, `PANE_OPENED`, `RECORD_OPENED`, `STREAM_ATTACHED`.

### Consumes

- The files named under context_files.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; no status compared to a string literal.
- Nothing read from or written to `~/.substrate*`.

## artifact contract

### Files created

- `harness/shakeout/fanout_and_polls.ts`.

### Files modified

- `package.json`: `gate:fanout`.

### Content assertions

- The gate prints the poll rate per route and each fan-out pane's attach time.
- `npx eslint harness/shakeout/fanout_and_polls.ts` and `npx tsc -p harness --noEmit` exit 0.

### Command exit codes

- `npm run gate:fanout` runs to a verdict: exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending.

## observation contract

### UI driving steps

- Bind pane 1 to the fan-out session and send its message from the input bar; wait for the child and run panes; type `/run stop` and click a task's stop; in another pane open the editor and a file.

### Expected log substrings

- The gate's own lines: poll rates, attach times, pool occupancy per step.

### Expected runtime signals

- `DELEGATE_CHILD_STARTED`, `RUN_STARTED`, `PANE_OPENED` (delegate and run), `RECORD_OPENED` run `attached`, `STREAM_ATTACHED` per new pane.

### Expected screenshot / visual state

- One screenshot of the window with every child and run pane open.

## done criteria

The polls and the panes a turn's fan-out opens are loaded in the running app with the pool partly full, and stage 7 has a gate that shows the polls gone.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the polls, the pane wiring and the drivers.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
