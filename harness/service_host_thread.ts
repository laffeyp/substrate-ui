// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import {
  MessageChannel,
  Worker,
  isMainThread,
  parentPort,
  workerData,
  type MessagePort,
} from "node:worker_threads";
import { FileService } from "../electron/service_host/files";
import {
  runSearchJob,
  searchWorkers,
  type SearchWorkerStats,
} from "../electron/service_host/search";
import type { HostPort } from "../electron/window_host/main";

// ── the service host, a thread of this script
// ─────────────────────────────────────────────────────

interface HostData {
  mode: "worker" | "loop";
  links: MessagePort[];
  control: MessagePort;
}

/** A Node `MessagePort` as the structural port the host code uses. */
export function hostEnd(port: MessagePort): HostPort {
  const end: HostPort = {
    on(event: "message" | "close", listener: ((ev: { data: unknown }) => void) & (() => void)) {
      if (event === "message")
        port.on("message", (data: unknown) => {
          listener({ data });
        });
      else
        port.on("close", () => {
          listener();
        });
      return end;
    },
    postMessage: (message: unknown) => {
      port.postMessage(message);
    },
    start: () => {
      port.start();
    },
    close: () => {
      port.close();
    },
  };
  return end;
}

/** The host thread: a `FileService` with a link for each window, and a control port that answers
 * the pool's stats. */
function host(): void {
  const data = workerData as HostData;
  const service = new FileService({
    ...(data.mode === "loop" ? { searchRunner: runSearchJob } : {}),
  });
  data.links.forEach((port, index) => {
    service.attachHostLink(index + 1, hostEnd(port));
  });
  data.control.on("message", (message: { op?: string }) => {
    if (message.op === "stats")
      data.control.postMessage({ op: "stats", stats: searchWorkers.stats() });
  });
  data.control.postMessage({ op: "ready" });
}

export interface ServiceMessage {
  id?: string;
  ev?: string;
  status?: number;
  bytes?: ArrayBuffer;
  [key: string]: unknown;
}

/** One window's end of its link to the host thread. */
export class WindowLink {
  private next = 0;
  private readonly heard: ServiceMessage[] = [];
  private readonly waiters = new Set<(message: ServiceMessage) => void>();

  constructor(readonly port: MessagePort) {
    port.on("message", (message: ServiceMessage) => {
      this.heard.push(message);
      for (const waiter of [...this.waiters]) waiter(message);
    });
    port.start();
  }

  newId(): string {
    this.next += 1;
    return `w${this.next}`;
  }

  /** Every message heard for `id` so far. */
  messagesFor(id: string): ServiceMessage[] {
    return this.heard.filter((message) => message.id === id);
  }

  /** Waits for a message of `id` that `done` accepts; null after `boundMs`. */
  waitFor(
    id: string,
    done: (message: ServiceMessage) => boolean,
    boundMs: number,
  ): Promise<ServiceMessage | null> {
    return new Promise((resolve) => {
      const found = this.heard.find((message) => message.id === id && done(message));
      if (found !== undefined) {
        resolve(found);
        return;
      }
      const timer = setTimeout(() => {
        this.waiters.delete(waiter);
        resolve(null);
      }, boundMs);
      const waiter = (message: ServiceMessage): void => {
        if (message.id !== id || !done(message)) return;
        clearTimeout(timer);
        this.waiters.delete(waiter);
        resolve(message);
      };
      this.waiters.add(waiter);
    });
  }

  /** A read posted as the window host posts it; how long the answer took, and what it was (null
   * when none came in `boundMs`). */
  async read(
    route: string,
    root: string,
    query: string,
    body: string | undefined,
    boundMs: number,
  ): Promise<{ ms: number; status: number; text: string; id: string } | null> {
    const id = this.newId();
    const began = performance.now();
    this.port.postMessage({
      op: "read",
      id,
      route,
      session: "s_stall",
      root,
      query,
      ...(body === undefined ? {} : { body }),
    });
    const answer = await this.waitFor(
      id,
      (message) => message.ev === "answer" || message.ev === "refused",
      boundMs,
    );
    if (answer === null) return null;
    const ms = performance.now() - began;
    return {
      ms,
      id,
      status: answer.ev === "answer" ? (answer.status ?? 0) : 0,
      text: answer.bytes === undefined ? "" : Buffer.from(answer.bytes).toString("utf8"),
    };
  }

  /** Starts a read and returns its id without waiting. */
  start(route: string, root: string, query: string, body?: string): string {
    const id = this.newId();
    this.port.postMessage({
      op: "read",
      id,
      route,
      session: "s_stall",
      root,
      query,
      ...(body === undefined ? {} : { body }),
    });
    return id;
  }

  cancel(id: string): void {
    this.port.postMessage({ op: "cancel", id });
  }
}

export interface Host {
  worker: Worker;
  windows: [WindowLink, WindowLink];
  routedPort: MessagePort;
  control: MessagePort;
  stats(): Promise<SearchWorkerStats | null>;
  stop(): Promise<void>;
}

/** Starts a host thread with two window links and a third (`routedPort`, the window host's own end
 * for case C). */
export async function startHost(planted: boolean): Promise<Host> {
  const [one, two, three, control] = [
    new MessageChannel(),
    new MessageChannel(),
    new MessageChannel(),
    new MessageChannel(),
  ];
  const data: HostData = {
    mode: planted ? "loop" : "worker",
    links: [one.port2, two.port2, three.port2],
    control: control.port2,
  };
  const worker = new Worker(__filename, {
    workerData: data,
    transferList: [one.port2, two.port2, three.port2, control.port2],
  });
  const failed = new Promise<never>((_resolve, reject) => {
    worker.once("error", reject);
  });
  control.port1.start();
  await Promise.race([
    new Promise<void>((resolve) => {
      control.port1.once("message", () => {
        resolve();
      });
    }),
    failed,
  ]);
  const stats = (): Promise<SearchWorkerStats | null> =>
    new Promise((resolve) => {
      const timer = setTimeout(() => {
        control.port1.off("message", onStats);
        resolve(null);
      }, 1000);
      const onStats = (message: { op?: string; stats?: SearchWorkerStats }): void => {
        if (message.op !== "stats") return;
        clearTimeout(timer);
        control.port1.off("message", onStats);
        resolve(message.stats ?? null);
      };
      control.port1.on("message", onStats);
      control.port1.postMessage({ op: "stats" });
    });
  const stop = async (): Promise<void> => {
    await worker.terminate();
  };
  return {
    worker,
    windows: [new WindowLink(one.port1), new WindowLink(two.port1)],
    routedPort: three.port1,
    control: control.port1,
    stats,
    stop,
  };
}

if (!isMainThread && parentPort !== null) host();

export const NO_MATCH =
  '{"names":[],"files":[],"lines":0,"matches":0,"truncated":false,"buffers":0,"unreadable":0}';
