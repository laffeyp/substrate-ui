// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One request's deadline and cancel: an abort signal, and the typed end it gives.
//
// A deadline is an `AbortController` aborted from a timer, because Node's `timeout` option only
// adds an event and aborts nothing. A deadline and a cancel are told apart by `error.cause`, which
// Node sets to the abort's reason.

export class DeadlineExceeded extends Error {
  constructor(readonly deadlineMs: number) {
    super(`deadline of ${deadlineMs} ms exceeded`);
    this.name = "DeadlineExceeded";
  }
}

export class Cancelled extends Error {
  constructor(readonly why: string) {
    super(`cancelled: ${why}`);
    this.name = "Cancelled";
  }
}

export type Ended =
  | { kind: "timeout"; deadlineMs: number }
  | { kind: "cancelled"; why: string }
  | { kind: "failed"; code: string; message: string };

const reasonText = (reason: unknown): string =>
  typeof reason === "string" ? reason : reason instanceof Error ? reason.message : "cancelled";

export class Operation {
  readonly ac = new AbortController();
  retries = 0;
  private timer: NodeJS.Timeout | null;
  private unlink: () => void = () => undefined;

  constructor(deadlineMs: number, caller?: AbortSignal) {
    this.timer = setTimeout(() => this.ac.abort(new DeadlineExceeded(deadlineMs)), deadlineMs);
    if (caller) {
      const onAbort = (): void => this.ac.abort(new Cancelled(reasonText(caller.reason)));
      if (caller.aborted) onAbort();
      else {
        caller.addEventListener("abort", onAbort, { once: true });
        this.unlink = () => caller.removeEventListener("abort", onAbort);
      }
    }
  }

  get signal(): AbortSignal {
    return this.ac.signal;
  }

  onAbort(then: () => void): void {
    if (this.signal.aborted) then();
    else this.signal.addEventListener("abort", then, { once: true });
  }

  clearDeadline(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  release(): void {
    this.clearDeadline();
    this.unlink();
  }

  typed(err: Error & { code?: string }): Ended {
    const own: unknown = err.cause;
    const cause =
      own instanceof DeadlineExceeded || own instanceof Cancelled
        ? own
        : this.signal.aborted
          ? (this.signal.reason as unknown)
          : undefined;
    if (cause instanceof DeadlineExceeded) return { kind: "timeout", deadlineMs: cause.deadlineMs };
    if (cause instanceof Cancelled) return { kind: "cancelled", why: cause.why };
    return { kind: "failed", code: err.code ?? err.name, message: err.message };
  }
}
