// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The service host's file service in this process, spoken to over a port as the window host speaks
// to it. It counts every `fs.watch` it opens and closes, and keeps every tag it reports.

import * as fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { MessageChannel, type MessagePort as NodePort } from "node:worker_threads";
import { FileService, type TraceReport } from "../../src/service_host/files";
import type { WatchFn } from "../../src/service_host/watch";
import type { HostPort } from "../../src/window_host/host_port";
import type { Raw } from "./answers";

export function hostEnd(port: NodePort): HostPort {
  const end: HostPort = {
    on(event: "message" | "close", listener: ((ev: { data: unknown }) => void) & (() => void)) {
      if (event === "message") port.on("message", (data: unknown) => listener({ data }));
      else port.on("close", () => listener());
      return end;
    },
    postMessage: (message: unknown) => port.postMessage(message),
    start: () => port.start(),
    close: () => port.close(),
  };
  return end;
}

function countingWatch(): { watch: WatchFn; opened: () => number; closed: () => number } {
  let opened = 0;
  let closed = 0;
  const watch: WatchFn = (root, options, listener) => {
    const watcher = fs.watch(root, options, listener);
    opened += 1;
    const close = watcher.close.bind(watcher);
    watcher.close = () => {
      closed += 1;
      close();
    };
    return watcher;
  };
  return { watch, opened: () => opened, closed: () => closed };
}

export interface Harness {
  service: FileService;
  reports: TraceReport[];
  counter: ReturnType<typeof countingWatch>;
}
export function newService(): Harness {
  const reports: TraceReport[] = [];
  const counter = countingWatch();
  return {
    service: new FileService({ watch: counter.watch, report: (r) => reports.push(r) }),
    reports,
    counter,
  };
}

export function rawLink(service: FileService, window: number): { port: NodePort; close(): void } {
  const channel = new MessageChannel();
  service.attachHostLink(window, hostEnd(channel.port2));
  channel.port1.start();
  return { port: channel.port1, close: () => channel.port1.close() };
}

export async function until(read: () => boolean, what: string, bound = 10_000): Promise<void> {
  const end = Date.now() + bound;
  while (!read()) {
    if (Date.now() > end) throw new Error(`never happened: ${what}`);
    await sleep(20);
  }
}

export async function rawRead(
  link: { port: NodePort },
  route: string,
  session: string,
  root: string,
  query: string,
  body?: string,
): Promise<Raw | null> {
  return new Promise((resolve, reject) => {
    const id = `r${Math.random().toString(16).slice(2)}`;
    const timer = setTimeout(() => {
      link.port.off("message", onMessage);
      reject(new Error(`the read of ${route} never answered`));
    }, 30_000);
    const onMessage = (m: {
      id?: string;
      ev?: string;
      status?: number;
      statusText?: string;
      headers?: Array<[string, string]>;
      bytes?: ArrayBuffer;
    }): void => {
      if (m.id !== id) return;
      clearTimeout(timer);
      link.port.off("message", onMessage);
      if (m.ev === "refused") {
        resolve(null);
        return;
      }
      const head = (name: string): string =>
        (m.headers ?? []).find(([key]) => key === name)?.[1] ?? "";
      resolve({
        status: m.status ?? 0,
        statusText: m.statusText ?? "",
        type: head("content-type"),
        cache: head("cache-control"),
        length: head("content-length"),
        body: Buffer.from(m.bytes ?? new ArrayBuffer(0)),
      });
    };
    link.port.on("message", onMessage);
    link.port.postMessage({
      op: "read",
      id,
      route,
      session,
      root,
      query,
      ...(body === undefined ? {} : { body }),
    });
  });
}
