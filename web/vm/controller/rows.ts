// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The state the row folds keep between envelopes, one set per controller.

export class RowState {
  /** callId → callKey of the ToolCall currently open under that id. */
  openCallKey = new Map<string, string>();
  /** A harness call's tool name by call id, for its result row. */
  harnessToolNames = new Map<string, string>();
  /** A thinking step's transcript row seq, keyed `turn:step`, so its chunks fold
   *  into one dimmed row (the kernel emits one frame under 64 KiB, several above it). */
  thinkingRowSeq = new Map<string, number>();
  replyRowSeq = new Map<string, number>();
  // The open delegate calls with their record time (a child created at or after an open call's time is that call's).
  delegateCalls = new Map<string, number>();
  // The last compaction cut shown, so a repeated cut adds no row (session vocabulary § S.4).
  lastCompactionCut: string | null = null;

  /** Forget the open calls (a session or record attach starts over). */
  clearCalls(): void {
    this.openCallKey.clear();
    this.harnessToolNames.clear();
  }
}
