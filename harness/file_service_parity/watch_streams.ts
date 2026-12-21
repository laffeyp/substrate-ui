// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A watch of a workspace read from each answerer: the daemon over HTTP, the service host over a
// port, and the page's `EventSource` through the window host's routing. The ready frame is compared
// whole. Each change frame must equal its own JSON written again, sorted by path. The daemon polls
// every 0.5 s and the service host reads after an event, so the events one burst is split into
// differ with timing; the sorted union of the changes is what is compared.

import { renameSync, unlinkSync, writeFileSync } from "node:fs";
import * as http from "node:http";
import { join } from "node:path";
import type { MessagePort as NodePort } from "node:worker_threads";
import type { DaemonRequests, StreamEnd } from "../../src/window_host/requests";
import { routedDaemon } from "../../src/window_host/routed_daemon";
import type { ServiceLink } from "../../src/window_host/service_link";
import type { SseEvent } from "../../src/window_host/sse_parser";
import { hash, checks } from "./report";
import { local } from "./test_daemon";
import { CHANGED_FILE, type Fixture } from "./workspaces";

const BOUND = 20_000;
export interface Answer {
  status: number;
  headers: Record<string, string>;
  raw: string;
}

export async function daemonWatch(
  session: string,
  act: () => Promise<void> | void,
  stop: (raw: string) => boolean,
  bound = BOUND,
): Promise<Answer> {
  return new Promise<Answer>((resolve, reject) => {
    const req = http.get(`${local.baseUrl}/api/session/${session}/files/watch`, (res) => {
      let raw = "";
      let acted = false;
      const headers: Record<string, string> = {};
      for (const key of ["content-type", "cache-control", "x-accel-buffering"])
        headers[key] = String(res.headers[key] ?? "");
      const done = (): void => {
        clearTimeout(timer);
        resolve({ status: res.statusCode ?? 0, headers, raw });
        res.destroy();
        req.destroy();
      };
      const timer = setTimeout(() => {
        reject(
          new Error(
            `the daemon's watch: nothing to stop on in ${bound} ms; read ${JSON.stringify(raw.slice(0, 300))}`,
          ),
        );
        res.destroy();
        req.destroy();
      }, bound);
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        raw += chunk;
        if (!acted && raw.includes("\n\n")) {
          acted = true;
          void Promise.resolve(act()).catch(reject);
        }
        if (stop(raw)) done();
      });
      res.on("error", () => undefined);
    });
    req.on("error", (err) => {
      if (!(err as NodeJS.ErrnoException).code?.startsWith("ECONNRESET")) reject(err);
    });
  });
}

export async function serviceWatch(
  link: { port: NodePort },
  session: string,
  root: string,
  act: () => Promise<void> | void,
  stop: (raw: string) => boolean,
  bound = BOUND,
): Promise<Answer & { refused: boolean }> {
  return new Promise((resolve, reject) => {
    const id = `t${Math.random().toString(16).slice(2)}`;
    let raw = "";
    let acted = false;
    let headers: Record<string, string> = {};
    let status = 0;
    const timer = setTimeout(() => {
      link.port.off("message", onMessage);
      reject(
        new Error(
          `the service host's watch: nothing to stop on in ${bound} ms; read ${JSON.stringify(raw.slice(0, 300))}`,
        ),
      );
    }, bound);
    const onMessage = (m: {
      id?: string;
      ev?: string;
      bytes?: ArrayBuffer;
      head?: { status: number; headers: Array<[string, string]> };
    }): void => {
      if (m.id !== id) return;
      if (m.ev === "refused") {
        clearTimeout(timer);
        link.port.off("message", onMessage);
        resolve({ status: 0, headers, raw, refused: true });
        return;
      }
      if (m.ev === "open" && m.head) {
        status = m.head.status;
        headers = Object.fromEntries(m.head.headers);
        return;
      }
      if (m.ev !== "bytes" || !m.bytes) return;
      raw += Buffer.from(m.bytes).toString("utf8");
      if (!acted && raw.includes("\n\n")) {
        acted = true;
        void Promise.resolve(act()).catch(reject);
      }
      if (stop(raw)) {
        clearTimeout(timer);
        link.port.off("message", onMessage);
        link.port.postMessage({ op: "cancel", id });
        resolve({ status, headers, raw, refused: false });
      }
    };
    link.port.on("message", onMessage);
    link.port.postMessage({ op: "watch", id, session, root });
  });
}

const frames = (raw: string): string[] =>
  raw
    .split("\n\n")
    .filter((frame) => frame !== "")
    .map((frame) => `${frame}\n\n`);
interface Change {
  path: string;
  change: string;
}
export const readyOf = (raw: string): string => frames(raw)[0] ?? "";
export const dataFrames = (raw: string): string[] =>
  frames(raw).filter((frame) => frame.startsWith("data: "));
const changesOf = (frame: string): Change[] =>
  (JSON.parse(frame.slice("data: ".length)) as { changes: Change[] }).changes;
export const flat = (raw: string): Change[] => dataFrames(raw).flatMap(changesOf);
export const sorted = (changes: Change[]): Change[] =>
  [...changes].sort(
    (a, b) =>
      Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)) ||
      Buffer.compare(Buffer.from(a.change), Buffer.from(b.change)),
  );
export const seen =
  (path: string) =>
  (raw: string): boolean =>
    flat(raw).some((c) => c.path === path);

export function writeScript({ ws, outside }: Fixture): void {
  writeFileSync(join(ws, ".git", "note"), "git's own\n");
  writeFileSync(join(ws, ".substrate-write-x"), "the server's own temporary file\n");
  for (const [name, text, target] of [
    ["log", "an ignored file is watched\n", "debug.log"],
    ["new", "new\n", "new.md"],
    ["app", "def main():\n    return 22222\n", CHANGED_FILE],
  ] as const) {
    writeFileSync(join(outside, name), text);
    renameSync(join(outside, name), join(ws, target));
  }
  unlinkSync(join(ws, "README.md"));
  writeFileSync(join(outside, "last"), "last\n");
  renameSync(join(outside, "last"), join(ws, "zz_last.txt"));
}

export const EXPECTED_CHANGES: Change[] = [
  { path: "README.md", change: "deleted" },
  { path: "debug.log", change: "modified" },
  { path: "new.md", change: "created" },
  { path: CHANGED_FILE, change: "modified" },
  { path: "zz_last.txt", change: "created" },
];
export const READY_12 = `event: ready\ndata: ${JSON.stringify({ files: 12, truncated: false })}\n\n`;

export function checkAnswer(label: string, answer: Answer, ready: string): void {
  checks.check(
    `${label}: status 200, text/event-stream, no-cache, no buffering`,
    answer.status === 200 &&
      answer.headers["content-type"] === "text/event-stream" &&
      answer.headers["cache-control"] === "no-cache" &&
      answer.headers["x-accel-buffering"] === "no",
    JSON.stringify(answer.headers),
  );
  checks.check(
    `${label}: the ready frame is ${JSON.stringify(ready)}, byte for byte`,
    readyOf(answer.raw) === ready,
    JSON.stringify(readyOf(answer.raw)),
  );
  const data = dataFrames(answer.raw);
  checks.check(
    `${label}: each change frame equals its own JSON re-encoded without spaces`,
    data.length > 0 &&
      data.every(
        (frame) =>
          frame === `data: ${JSON.stringify(JSON.parse(frame.slice(6)))}\n\n` &&
          frame.startsWith('data: {"changes":[{"path":'),
      ),
    `${data.length} frame(s)`,
  );
  checks.check(
    `${label}: each event is sorted by path`,
    data.every(
      (frame) => JSON.stringify(changesOf(frame)) === JSON.stringify(sorted(changesOf(frame))),
    ),
  );
}

export const answerHash = (answer: Answer): string =>
  hash(
    JSON.stringify([answer.status, answer.headers, readyOf(answer.raw), sorted(flat(answer.raw))]),
  );

export interface Observed {
  opened: boolean;
  events: SseEvent[];
  end: StreamEnd | null;
}
export function routedWatch(
  daemon: DaemonRequests,
  link: ServiceLink,
  session: string,
  act: () => Promise<void> | void,
  stop: (events: SseEvent[]) => boolean,
): Promise<Observed> {
  return new Promise((resolve, reject) => {
    const seenEvents: Observed = { opened: false, events: [], end: null };
    let acted = false;
    const router = routedDaemon(daemon, link);
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            `the routed watch: nothing to stop on in ${BOUND} ms; read ${JSON.stringify(
              seenEvents.events
                .map((e) => e.data)
                .join("|")
                .slice(0, 300),
            )}`,
          ),
        ),
      BOUND,
    );
    const handle = router.openStream({
      path: `/api/session/${session}/files/watch`,
      openDeadlineMs: 30_000,
      events: { lastEventId: "" },
      handlers: {
        onOpen: () => {
          seenEvents.opened = true;
        },
        onEnvelope: () => undefined,
        onEvent: (event) => {
          seenEvents.events.push(event);
          if (!acted) {
            acted = true;
            void Promise.resolve(act()).catch(reject);
          }
          if (stop(seenEvents.events)) {
            clearTimeout(timer);
            handle.cancel("the test has what it needs");
            resolve(seenEvents);
          }
        },
        onEnd: (end) => {
          seenEvents.end = end;
          if (end.kind !== "cancelled") {
            clearTimeout(timer);
            resolve(seenEvents);
          }
        },
      },
    });
  });
}

export const eventChanges = (events: SseEvent[]): Change[] =>
  events
    .filter((e) => e.type === "message")
    .flatMap((e) => (JSON.parse(e.data) as { changes: Change[] }).changes);
