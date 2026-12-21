// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window host's end of its link to the service host: one port, the listener of each id on it,
// and those who wait for the port to come.
//
// Main posts the port, and posts another when the service host is replaced. When a port closes,
// every listener is told `link_closed` and forgotten.

import type { HostPort } from "./host_port";

export interface ServiceMessage {
  id?: unknown;
  ev?: unknown;
  bytes?: unknown;
  reason?: unknown;
  status?: unknown;
  statusText?: unknown;
  headers?: unknown;
}

export class ServiceLink {
  private port: HostPort | null = null;
  private readonly listeners = new Map<string, (message: ServiceMessage) => void>();
  private readonly linkedWaiters = new Set<() => void>();
  private next = 0;

  get linked(): boolean {
    return this.port !== null;
  }

  attach(port: HostPort): void {
    const old = this.port;
    this.port = port;
    if (old && old !== port) {
      try {
        old.close();
      } catch {}
      this.endAll();
    }
    port.on("message", (ev) => {
      const m = ev.data as ServiceMessage | null;
      if (m && typeof m.id === "string") this.listeners.get(m.id)?.(m);
    });
    port.on("close", () => {
      if (this.port === port) {
        this.port = null;
        this.endAll();
      }
    });
    port.start();
    for (const waiter of [...this.linkedWaiters]) waiter();
  }

  newId(): string {
    this.next += 1;
    return `m${this.next}`;
  }

  listen(id: string, listener: (message: ServiceMessage) => void): void {
    this.listeners.set(id, listener);
  }
  forget(id: string): void {
    this.listeners.delete(id);
  }

  post(message: unknown): void {
    try {
      this.port?.postMessage(message);
    } catch {}
  }

  whenLinked(then: () => void): () => void {
    if (this.port) {
      then();
      return () => undefined;
    }
    const waiter = (): void => {
      this.linkedWaiters.delete(waiter);
      then();
    };
    this.linkedWaiters.add(waiter);
    return () => {
      this.linkedWaiters.delete(waiter);
    };
  }

  private endAll(): void {
    for (const [id, listener] of [...this.listeners]) {
      this.listeners.delete(id);
      listener({ id, ev: "link_closed" });
    }
  }
}
