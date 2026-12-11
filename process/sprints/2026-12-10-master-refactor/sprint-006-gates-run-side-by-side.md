---
id: 6
card: test harness 1 T23
status: closed
pass_kind: tooling
---

# Sprint 6 — gates that can run side by side

## scope

Two runs of the gates on one machine, in two worktrees, must share nothing: no port, no folder. Each Electron launch already gets its own `--user-data-dir` (which keys the single-instance lock) and its own `SUBSTRATE_HOME` (`harness/shakeout/lib/electron.ts:35-50`). Two things remain:

1. **The gate server's port.** `harness/shakeout/lib/server.ts` picks a free port in Node (`freePort`, line 26) and then passes it to `server.py` (`"--port", String(PORT)`, lines 88 and 91). Between the pick and the bind, another run can take the port. `server.py` already binds `--port 0` and prints the bound port as `substrate-ui port=<n>` (`server.py:166-171`), and Electron main reads it that way. The gate server does the same: `--port 0`, and the port read from that line.
2. **The trace folder.** Electron main passes `SUBSTRATE_TRACE_DIR` to the daemon from its own trace folder (`electron/main.ts:618`). Find where main puts that folder when the launch sets nothing. If it is under the launch's `SUBSTRATE_HOME` or `--user-data-dir`, each launch already has its own, and this part needs no change: say so in the report, with the line. If it is anywhere shared, `launchArgs` sets `SUBSTRATE_TRACE_DIR` to a folder under the launch's own scratch state, and every reader of that trace in `lib/electron.ts` reads it there.

This is card T23 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `harness/shakeout/lib/server.ts` and `harness/shakeout/lib/electron.ts`, all of each
- `server.py` lines 50-180; `electron/main.ts`: the function that opens the trace folder (search `trace.dir` and `SUBSTRATE_TRACE_DIR`)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push after each commit.

## the commits

1. **`harness/shakeout/lib/server.ts`:** start `server.py` with `--port 0`; read the port from the first stdout line matching `^substrate-ui port=(\d+)$`, set `PORT` and `BASE_URL` from it, and keep it across restarts as today (a restart passes that same port). `SHAKEOUT_PORT`, when set, still pins the port. `freePort` goes if nothing else calls it. Commit: `harness/shakeout/lib/server.ts: the gate server binds port 0 and reads the port back`.
2. **Only if the trace folder is shared:** `harness/shakeout/lib/electron.ts` as in scope item 2. Commit: `harness/shakeout/lib/electron.ts: each launch traces into its own folder`.

## the rules

- Write no comments of your own. Keep the comments the files hold, except a comment the change makes false, which you correct to state what the code now does.
- No other source file changes. Lines under 100 columns in lines you write.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new. The gates' tags are unchanged.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Command exit codes

Run from `substrate-ui/`.

| Command | Exit | Output |
|---|---|---|
| `grep -n '"--port", String(PORT)' harness/shakeout/lib/server.ts` | 1 | nothing |
| `npm run lint`, `npm run build`, `npm run cycles` | 0 | |
| `npx tsx harness/shakeout/run.ts` (the flows, which start the gate server) | 0 | its pass lines, as before |
| `npx tsx harness/shakeout/transcript_follow.ts` and `npx tsx harness/shakeout/editor_undo.ts` (two Electron gates), each alone | 0 | their pass lines |
| The same two gates started at once in two terminals of this worktree (two background shells started in one command, then waited on) | 0 and 0 | both pass |

The full `npm run gates:electron` in two worktrees at once is the stage's end check, not this sprint's.

## signal report

In your final message: each commit's hash; where main puts the trace folder by default, with the line; each command's exit code and the tail of its output.

## close

Closed 2026-12-10 by the supervisor. Commit `cd4159ae`. Re-run by the supervisor: the old port call is gone and lint passes. The trace folder needed no change: main puts it under the launch's own `SUBSTRATE_HOME` (`electron/main.ts:243`, the logs path, set under `SUBSTRATE_HOME` at `:398`). The two Electron gates pass alone and at once. `npx tsx harness/shakeout/run.ts` exits 1 with 9 bugs reported by its flows, 4 in `slash_router` and 5 in `cli_discovery`; the builder ran the same command on the code before this sprint and got the same 9, and neither flow touches the gate server's port. That failure is a defect already present, for its own card, not this sprint's. Departure accepted: `eslint-suppressions.json` lost two stale counts for `server.ts`, so lint could pass. Builder: Sonnet, medium effort. Compared with sprint 5 (Opus 5.5, low effort): neither made an error; this card alone needed judgement, and the builder settled it from the code. Sonnet at medium effort builds the sprints from here.
