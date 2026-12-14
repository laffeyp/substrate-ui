// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { PaneDrawnConnection, Signal } from "../../vocabulary/signals.gen";
import type { RecordEnvelope } from "./record_types";
import type { ConnectionState, ViewStore } from "../pane_view";
import type { SubstrateClient, Unsubscribe } from "../../transport/substrate_client";

export class Follower {
  lastSeq = -1;
  private unsubscribeStream: Unsubscribe | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
    private readonly deliver: (sessionId: string, env: RecordEnvelope) => void,
  ) {}

  empty(): { connection: ConnectionState } {
    return { connection: PaneDrawnConnection.IDLE };
  }

  reset(): void {
    this.lastSeq = -1;
  }

  bind(unsubscribe: Unsubscribe): void {
    this.unsubscribeStream = unsubscribe;
  }

  closeStream(): boolean {
    const had = this.unsubscribeStream != null;
    if (this.unsubscribeStream) {
      this.unsubscribeStream();
      this.unsubscribeStream = null;
    }
    return had;
  }

  cancelReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  disconnect(): void {
    this.cancelReconnect();
    this.closeStream();
  }

  close(): boolean {
    const had = this.closeStream();
    this.cancelReconnect();
    this.markClosed();
    return had;
  }

  markConnecting(): void {
    this.store.patch({ connection: PaneDrawnConnection.CONNECTING });
  }

  markConnected(): void {
    this.store.patch({ connection: PaneDrawnConnection.CONNECTED });
  }

  markClosed(): void {
    this.store.patch({ connection: PaneDrawnConnection.CLOSED });
  }

  markReconnecting(): void {
    this.store.patch({ connection: PaneDrawnConnection.RECONNECTING });
  }

  attach(sessionId: string): void {
    this.closeStream();
    this.markConnecting();
    this.unsubscribeStream = this.client.streamRecord(sessionId, this.lastSeq, {
      onOpen: () => {
        this.markConnected();
        this.store.emit(Signal.STREAM_ATTACHED, { session_id: sessionId });
      },
      onEnvelope: (env) => this.deliver(sessionId, env),
      onClose: () => this.handleClose(sessionId),
      onError: () => this.handleError(sessionId),
    });
  }

  private handleClose(sessionId: string): void {
    if (this.store.snapshot().sessionId !== sessionId) return;
    this.markClosed();
    this.store.emit(Signal.STREAM_CLOSED, { session_id: sessionId });
  }

  private handleError(sessionId: string): void {
    if (this.store.snapshot().sessionId !== sessionId) return;
    this.markReconnecting();
    this.store.emit(Signal.STREAM_RECONNECTING, { session_id: sessionId });
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.store.snapshot().sessionId === sessionId) this.attach(sessionId);
    }, 1000);
  }
}
