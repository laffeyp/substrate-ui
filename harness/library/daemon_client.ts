// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A gate's own reads and writes of the daemon, from the gate's process (sprint 706).
//
// The app ships a Content-Security-Policy with `connect-src 'none'` (web/reveal.html, sprint 693):
// the page opens no connection, so a gate that called `fetch` or `EventSource` inside
// `win.evaluate` for its own reads would be refused by the policy the app ships (and would fail at
// stage 8, when the page loads from `file://` and a relative URL has no daemon). A gate that needs
// a session made, a manifest read, a file saved by hand or a watch opened for its own purposes
// calls the daemon here, in Node, at the origin of the window it launched. It sends the `Origin`
// header the daemon checks on writes, as `harness/shakeout/lib/window_load.ts` `sessionApi` always
// has (sprint 704); `sessionApi` is this helper under its older name.
//
// What the page does for itself (the app's own requests through the window host) is not touched: a
// gate still drives the window and reads the window. This file is for the requests a gate made
// through the page only because the page was at hand.

import * as http from "node:http";
import type { Page } from "playwright";

export interface DaemonAnswer {
  status: number;
  ok: boolean;
  text: string;
  /** The answer's body as JSON, or null when it is not JSON (a 204, an HTML error page). */
  data: unknown;
}

export interface Daemon {
  origin: string;
  /** One request. Never throws on an HTTP status: the caller reads `status`. `body` is sent as
   *  JSON; none sends none. `timeoutMs` bounds the whole answer (a request the daemon holds rejects
   *  at it instead of waiting for the gate's own bound). */
  call(method: string, path: string, body?: unknown, timeoutMs?: number): Promise<DaemonAnswer>;
  /** POST a JSON body; throws unless the answer is 2xx; the answer's JSON object. */
  post(path: string, body: unknown): Promise<Record<string, unknown>>;
  /** GET; throws unless the answer is 2xx; the answer's JSON object. */
  get(path: string): Promise<Record<string, unknown>>;
  /** GET a JSON array or any JSON value; throws unless the answer is 2xx. */
  json<T>(path: string): Promise<T>;
  /** Open an event stream and resolve once an event named `event` arrives; the stream is then
   * closed. Rejects at `timeoutMs`. */
  waitForEvent(path: string, event: string, timeoutMs?: number): Promise<void>;
}

/** One request over `node:http`, which sets no timeout of its own: a turn on a live model answers
 *  when the turn parks, which can be minutes, and Node's `fetch` gives up on a missing answer
 *  header at 300 s (undici's default `headersTimeout`) where the page's did not. */
function send(
  origin: string,
  method: string,
  path: string,
  headers: Record<string, string>,
  payload: string | undefined,
  signal: AbortSignal | undefined,
): Promise<DaemonAnswer> {
  return new Promise((resolve, reject) => {
    const req = http.request(origin + path, { method, headers, signal }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("error", reject);
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let data: unknown = null;
        try {
          data = JSON.parse(text);
        } catch {
          /* not JSON: `data` stays null */
        }
        const status = res.statusCode ?? 0;
        resolve({ status, ok: status >= 200 && status < 300, text, data });
      });
    });
    req.on("error", reject);
    req.end(payload);
  });
}

/** The daemon at `origin` (`http://127.0.0.1:<port>`, the origin a window's `win.url()` names). */
export function daemonAt(origin: string): Daemon {
  const call = async (
    method: string,
    path: string,
    body?: unknown,
    timeoutMs?: number,
  ): Promise<DaemonAnswer> => {
    const headers: Record<string, string> = { Origin: origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const signal = timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs);
    try {
      return await send(
        origin,
        method,
        path,
        headers,
        body === undefined ? undefined : JSON.stringify(body),
        signal,
      );
    } catch (err) {
      if (signal?.aborted) throw new Error(`${method} ${path}: no answer in ${timeoutMs} ms`);
      throw err;
    }
  };
  const need = async (method: string, path: string, body?: unknown): Promise<DaemonAnswer> => {
    const got = await call(method, path, body);
    if (!got.ok) throw new Error(`${method} ${path}: HTTP ${got.status} ${got.text}`);
    return got;
  };
  return {
    origin,
    call,
    async post(path, body) {
      return (await need("POST", path, body)).data as Record<string, unknown>;
    },
    async get(path) {
      return (await need("GET", path)).data as Record<string, unknown>;
    },
    async json<T>(path: string) {
      return (await need("GET", path)).data as T;
    },
    waitForEvent(path, event, timeoutMs = 10_000) {
      return new Promise<void>((resolve, reject) => {
        const stop = new AbortController();
        const done = (err?: Error) => {
          clearTimeout(timer);
          stop.abort();
          if (err) reject(err);
          else resolve();
        };
        const timer = setTimeout(
          () => done(new Error(`no "${event}" event from ${path} in ${timeoutMs} ms`)),
          timeoutMs,
        );
        const req = http.get(
          origin + path,
          { headers: { Origin: origin, Accept: "text/event-stream" }, signal: stop.signal },
          (res) => {
            if (res.statusCode !== 200) {
              done(new Error(`GET ${path}: HTTP ${String(res.statusCode)}`));
              return;
            }
            let seen = "";
            res.setEncoding("utf8");
            res.on("error", (err) => {
              if (!stop.signal.aborted) done(err);
            });
            res.on("data", (chunk: string) => {
              seen += chunk;
              if (seen.split("\n").some((line) => line === `event: ${event}`)) done();
            });
            res.on("end", () => done(new Error(`${path} ended before a "${event}" event`)));
          },
        );
        req.on("error", (err) => {
          if (!stop.signal.aborted) done(err);
        });
      });
    },
  };
}

/** The daemon the window `win` was loaded from. */
export function daemonOf(win: Page): Daemon {
  return daemonAt(new URL(win.url()).origin);
}

/** Read up to `maxFrames` SSE frames from `url`, parsing each frame's `id:` and `data:` seq. */
export async function readSse(
  url: string,
  headers: Record<string, string>,
  maxFrames: number,
  timeoutMs: number,
): Promise<{ id: number | null; seq: number }[]> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const frames: { id: number | null; seq: number }[] = [];
  try {
    const resp = await fetch(url, { headers, signal: ac.signal });
    if (!resp.ok || !resp.body) throw new Error(`SSE ${url}: HTTP ${resp.status}`);
    const reader = resp.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    while (frames.length < maxFrames) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf("\n\n")) >= 0 && frames.length < maxFrames) {
        const rawFrame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        let id: string | null = null;
        let data: string | null = null;
        for (const line of rawFrame.split("\n")) {
          if (line.startsWith("id:")) id = line.slice(3).trim();
          else if (line.startsWith("data:")) data = line.slice(5).trim();
        }
        if (data && data !== "end") {
          const env = JSON.parse(data) as { seq?: number };
          frames.push({
            id: id != null && id !== "" ? Number(id) : null,
            seq: typeof env.seq === "number" ? env.seq : -1,
          });
        }
      }
    }
    await reader.cancel().catch(() => undefined);
  } catch (e) {
    if ((e as Error).name !== "AbortError") throw e;
  } finally {
    clearTimeout(timer);
  }
  return frames;
}

/** Reads `read` every 50 ms until `ok` holds; throws at `timeoutMs` naming what was last read (the
 *  gate's poll of the daemon, where the page's `waitForFunction` used to poll with its own
 *  `fetch`). */
export async function pollUntil<T>(
  what: string,
  timeoutMs: number,
  read: () => Promise<T>,
  ok: (value: T) => boolean,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (Date.now() >= deadline)
      throw new Error(`${what}; last read ${JSON.stringify(value)?.slice(0, 160)}`);
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
  }
}
