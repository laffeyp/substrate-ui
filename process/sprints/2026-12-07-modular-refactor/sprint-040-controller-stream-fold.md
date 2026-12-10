---
id: 40
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 40 — the controller's stream and fold in `web/vm/controller/stream_fold.ts`

## scope

The record stream and its fold leave `web/vm/session_controller.ts` for one class, `StreamFold`, in `web/vm/controller/stream_fold.ts`. The fold covers:
- the stream: attach, close, error and reconnect;
- the envelope queue;
- the per-frame drain;
- the flush that raises the versions;
- the per-frame tags;
- `processEnvelope`, `noteSkipped`, `appendTranscript`, `writeProgress`, `sealProgress` and `trimStreamText`.

This is batch D3 of the breakdown (plan section 3.2, "Behaviour to hold"). Behaviour and cost do not change. The drain writes the snapshot's collections in place, and only outside a drain does it make copies: this is card 723's design, which keeps a frame's cost flat at 193,605 envelopes.

## prerequisites

- 39

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `web/vm/session_controller.ts` (all of it), `web/vm/controller/host.ts`, `web/vm/controller/rows.ts`
- `web/reveal/__tests__/fold_cost_flat.spec.ts`, `batch_fold.spec.ts`, `envelope_append.spec.ts`, and the specs that cast the controller to reach `handleEnvelope`, `patch` or `snap` (`grep -ln "handleEnvelope\|as unknown as" web/reveal/__tests__ web/app/__tests__`)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. Run every command in the foreground.

## what moves

**Into `StreamFold`:**
- the fields `unsubscribeStream`, `reconnectTimer`, `lastSeq`, `seenSeqs`, `rowSeqs`, `envelopeQueue`, `queueHead`, the four dirty flags, `batchRafId`, `draining`, `batchChunks`, the batch counters, and `activityOutstanding`;
- the methods `attachStream`, `handleStreamClose`, `handleStreamError`, `handleEnvelope`, `beginBatch`, `emitBatchSummaries`, `takeEnvelope`, `clearQueue`, `drainBatch`, `flushBatch`, `processEnvelope`, `noteSkipped`, `writeProgress`, `sealProgress`, `appendTranscript`, `cancelPendingBatch`;
- `trimStreamText`, `QUEUE_COMPACT_MIN` and `BATCH_FRAME_BUDGET_MS`.

Each moves unchanged, with its comments, except that `this.<controller member>` becomes `this.host.<member>`.

**Stays in the controller:**
- the snapshot store: `snap`, `patch`, `notifyListeners`, `subscribe`, `onEvent`, `emit`;
- `handleEnvelope` and `drainBatch`, as one-line delegations. Specs reach `handleEnvelope` through a cast, and `drainBatch` is public.

`patch` asks `this.fold.draining` where it reads `this.draining` today. Every other line of the controller that touches a moved field goes through a `StreamFold` method named for what it does: for example `reset()` for the per-record resets in the attach paths, and `disconnect()` for the stream and timer in `disconnect`. `RowHost`'s `appendTranscript`, `progress` and `sealProgress` call the fold's.

**`FoldHost`** joins `host.ts`. It is what the fold may do to the controller:
- `snapshot()`, which returns the live snapshot object the drain writes in place;
- `replaceSnapshot(next)`, which `flushBatch` uses where it assigns `this.snap`;
- `patch`, `emit` and `notifyListeners`;
- `client`, `paneId`, `rowHost` and `rowState`.

The controller builds one, as it builds its `RowHost`.

## the commits

1. `web/vm/controller/stream_fold.ts` and `FoldHost`, the moves above, the controller's delegations. Commit: `web/vm/controller/stream_fold.ts: the record stream and its fold, from the controller`.

If the diff grows past what one commit can be read in, split it at `FoldHost` with the drain still in the controller, as sprint 39's commit 1 did.

## the rules

- Each moved body, its comments and the order of its calls stay as they are. `STREAM_BATCH_FOLDED` still comes before `TRANSCRIPT_ROWS_SKIPPED` in a frame (invariant T4).
- In a drain the collections are written in place and `flushBatch` raises the versions; outside one, a fresh collection is patched. Nothing in this sprint adds a copy.
- Nothing under `web/vm/controller/` imports `session_controller.ts`. Each new file is under 500 lines.
- Write no comments of your own beyond a one-line header and one line on each `FoldHost` member.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new: `STREAM_ATTACHED`, `STREAM_CLOSED`, `STREAM_RECONNECTING`, `STREAM_BATCH_FOLDED`, `TRANSCRIPT_ROWS_SKIPPED`, from the same code.

### Consumes

- none.

### Invariants

- The vocabulary is not modified; T4's order holds.

## artifact contract

### Files created

- `web/vm/controller/stream_fold.ts`

### Files modified

- `web/vm/session_controller.ts`, `web/vm/controller/host.ts`, and `eslint-suppressions.json` if a suppression follows a moved function

### Content assertions

- `grep -cE "private (drainBatch|flushBatch|processEnvelope|takeEnvelope)" web/vm/session_controller.ts` prints 0.

### Command exit codes

Before the commit, report each exit code: `npm run build`, `npm run cycles`, `npm run dup`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py`, `npm run test:unit` (with `fold_cost_flat`, `batch_fold`, `envelope_append`), `npx tsx harness/vm_smoke.ts`; all 0.

## observation contract

The Supervisor runs `gate:drawing-free` after the sprint at `LONG_TURNS` 2500, 15000 and 33700 (37,606, 100,106 and 193,605 envelopes). Each is compared with its run before the sprint (`runs/refactor/D3-stream-fold/before/`): the same bounds, exit 0.

### UI driving steps

- the gate types and scrolls in a long pane while the record opens.

### Expected log substrings

- the gate's pass line at each size.

### Expected runtime signals

- `STREAM_BATCH_FOLDED` before `TRANSCRIPT_ROWS_SKIPPED`; no `INVARIANT_BROKEN` beyond the gate's expected T4 for pane 2.

### Expected screenshot / visual state

- none.

## done criteria

The commit or commits are pushed, the checks above return 0, and no background process is left running.

## notes

- You are the builder. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`. Write no attribution line. Do not run `gate:drawing-free`: the Supervisor does.
- Your final message gives:
  - each commit's hash;
  - each command's exit code;
  - each file's line count;
  - `FoldHost`'s members as written;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope bounded: one class out of the controller.
- [x] The cost rule stated; the drawing gate at three sizes run before and after by the Supervisor.
- [ ] Sprint sweet spot: three files. Logged when the sprint closes.
