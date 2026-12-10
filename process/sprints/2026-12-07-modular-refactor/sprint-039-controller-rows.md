---
id: 39
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 39 — the controller's row folds in `web/vm/controller/`

## scope

`envelopeToRows` (`web/vm/session_controller.ts` lines 1670–2122), one `switch` over 23 envelope kinds, becomes a table from kind to row function, in four modules, each row function working through a host interface:
- `rows.ts`, the table;
- `rows_turn.ts`;
- `rows_tool.ts`;
- `rows_notice.ts`.

The interface lives in `host.ts`. This is batch D2 of the breakdown, following plan section 3.2. Behaviour does not change: the same rows, patches, tags and refreshes, in the same order.

## prerequisites

- 38

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `web/vm/session_controller.ts` (all of it), `web/vm/controller/*.ts`, `web/reveal/__tests__/batch_fold.spec.ts`, `envelope_append.spec.ts`, `fold_cost_flat.spec.ts`

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. Run every command in the foreground.

## what the row functions use from the controller today

Read from `envelopeToRows`:
- **The snapshot.** `this.snap` is read, `this.patch(...)` and `this.appendTranscript(...)` write to it, and `this.emit(...)` writes tags.
- **The refreshes.** `refreshChildren(since?)`, `refreshTasks()`, `refreshRuns()`, `refreshLanguage()` and `loadTopologyGraph(sessionId)`.
- **The row state**, one set per controller: `openCallKey`, `harnessToolNames`, `thinkingRowSeq`, `replyRowSeq`, `delegateCalls`, `lastCompactionCut`. `delegateCalls` is also read by `refreshChildren` (lines 519 and 526). `openCallKey` and `harnessToolNames` are also cleared at lines 425 and 690.
- **The turn's echo state.** `UserMessage` uses `waitingEchoes`, `saveWarnings` and `rowSeqs`.
- **`endedEmittedFor`**, which `SessionEnded` sets.
- **The drain.** `ToolProgress` (lines 1868–1891) and `ToolResult`'s eof seal (lines 1923–1938) write `progressByCallId` in place while `this.draining`, through `batchChunks` and `dirtyProgress`, and patch a fresh map otherwise. This is the card 723 design that keeps a frame's cost flat.

## the commits, in this order

1. **`web/vm/controller/host.ts` and the row state, with `envelopeToRows` still in the controller.**
   - `host.ts` exports `RowHost`, with these members:
     - `snapshot(): Snapshot`, `patch(...)`, `emit(...)`, `appendTranscript(...)`;
     - `progress(key, chunk, eof)`: `ToolProgress`'s write, both branches, unchanged;
     - `sealProgress(key)`: `ToolResult`'s eof seal, both branches;
     - the five refreshes;
     - `ended(sessionId)`, which sets `endedEmittedFor`;
     - `waitingEchoes`, `saveWarnings`, `rowSeqs`, as the controller's own collections.
   - `rows.ts` exports `RowState`, a class holding the six row-state fields, with a `clearCalls()` for lines 425 and 690.
   - The controller makes `private rowState = new RowState()` and `private rowHost: RowHost`, an object of arrow functions over its own members, made in the constructor. The `progress` and `sealProgress` bodies stay in the controller, where `draining`, `batchChunks` and `dirtyProgress` live.
   - `envelopeToRows` then reads and writes only through `this.rowHost` and `this.rowState`: each `this.x` in it becomes `this.rowHost.x` or `this.rowState.x`, and nothing else changes.

   Commit: `web/vm/controller/host.ts: what a row fold may do to the controller`.
2. **The folds out.**
   - `rows_turn.ts` takes `SessionStarted`, `UserMessage`, `ModelReply`, `ModelThinking`, `ModelReplyFragment`, `FinalAnswer`, `Park` and `Returned`, and `SessionEnded`.
   - `rows_tool.ts` takes `ToolCall`, `HarnessToolCall`, `HarnessToolResult`, `ToolProgress`, `ToolResult`.
   - `rows_notice.ts` takes `BackgroundTaskEnded`, `TopologyRunStarted`, `TopologyRunEnded`, `ReportWritten`, `SessionChanged`, `SessionWarning`, `TranscriptCompacted`, `InputBuildFailed`, `RunFinalised`, `PredicateQuarantined`, `ProducerEmittedInvalidEvent`.

   Each case becomes a function `(host: RowHost, state: RowState, sessionId: string, env: RecordEnvelope) => void`. Its body is the case's, with `this.rowHost` read as `host`, `this.rowState` as `state`, and `return;` kept. `rows.ts` holds the table from kind to function, and `rowsFor(host, state, sessionId, env)`, which calls the kind's function or, for an unknown kind, the `default` branch's warning. The controller's `envelopeToRows` call becomes `rowsFor(this.rowHost, this.rowState, sessionId, env)`, and the method is gone. Commit: `web/vm/controller/rows*.ts: each envelope kind's row, from the controller`.

## the rules

- Every case body, its comments and its order of calls move unchanged. A fold never writes a snapshot collection in place: only `progress` and `sealProgress`, in the controller, do.
- Nothing under `web/vm/controller/` imports `session_controller.ts`; the rule from sprint 38 checks it.
- Each new file is under 500 lines.
- Write no comments of your own beyond a one-line header for each new module and one line on each `RowHost` member.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new. `TURN_PARKED`, `SESSION_ENDED_LOCAL` and `RUN_STARTED` fire from the same folds with the same payloads.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `STREAM_BATCH_FOLDED` still precedes `TRANSCRIPT_ROWS_SKIPPED` in each frame (invariant T4).

## artifact contract

### Files created

- `web/vm/controller/host.ts`, `rows.ts`, `rows_turn.ts`, `rows_tool.ts`, `rows_notice.ts`

### Files modified

- `web/vm/session_controller.ts`, and `eslint-suppressions.json` if a suppression follows a moved function

### Content assertions

- `grep -c "private envelopeToRows" web/vm/session_controller.ts` prints 0 after commit 2.
- `grep -n "progressByCallId\[" web/vm/controller/*.ts` prints nothing.

### Command exit codes

Before each commit, report each exit code: `npm run build`, `npm run cycles`, `npm run dup`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py`, `npm run test:unit`, `npx tsx harness/vm_smoke.ts`; all 0.

## observation contract

### UI driving steps

- none beyond the specs and `vm_smoke`. `batch_fold`, `envelope_append`, `fold_cost_flat`, `harness_tool_rows` and `echo_identity` drive the folds; `vm_smoke` drives them against a real daemon.

### Expected log substrings

- `test:unit` with no failing spec; `vm_smoke`'s pass line.

### Expected runtime signals

- the tags above, as the specs read them.

### Expected screenshot / visual state

- none.

## done criteria

The two commits are pushed, the checks above return 0, and no background process is left running.

## notes

- You are the builder. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`. Write no attribution line.
- Your final message gives:
  - each commit's hash;
  - each command's exit code;
  - each file's line count;
  - the `RowHost` members as written;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope bounded: one function into four modules and an interface.
- [x] The drain's in-place writes kept in the controller, both branches.
- [ ] Sprint sweet spot: six files. Logged when the sprint closes.
