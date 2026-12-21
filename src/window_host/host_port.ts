// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The end of a message channel as a host uses it: Electron's `MessagePortMain` has this shape, and
// so does a `MessageChannel` end behind a small adapter.

export interface HostPort {
  on(event: "message", listener: (ev: { data: unknown }) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  postMessage(message: unknown): void;
  start(): void;
  close(): void;
}
