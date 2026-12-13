// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { PaneDrawnConnection } from "../../vocabulary/signals.gen";
import type { Unsubscribe } from "../../transport/substrate_client";

/** The connection lifecycle the transcript reflects. */
export type ConnectionState = PaneDrawnConnection;

export class Follower {
  unsubscribeStream: Unsubscribe | null = null;
  lastSeq = -1;
  reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  empty(): { connection: ConnectionState } {
    return { connection: PaneDrawnConnection.IDLE };
  }

  reset(): void {
    this.lastSeq = -1;
  }
}
