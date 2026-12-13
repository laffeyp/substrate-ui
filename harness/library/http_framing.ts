// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { STATUS_CODES } from "node:http";
import * as net from "node:net";

/** A request as a stub reads it: the head and the whole body, collected at the daemon's socket. */
export interface RelayCall {
  method: string;
  /** The request target as the host sent it: the path and its query. */
  target: string;
  /** The path, with no query. */
  path: string;
  query: URLSearchParams;
  /** Header names in lower case. */
  headers: Record<string, string>;
  body: Buffer;
  json<T = unknown>(): T;
}

/** What the daemon answered a request a stub asked it to forward. */
export interface DaemonAnswer {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

/** What a stub answers with. `json` or `body` is the body; the relay writes the framing (a
 *  Content-Length, or `Connection: close` for a stream), so the daemon's own `content-length`,
 *  `transfer-encoding` and `connection` headers in a forwarded answer are dropped. A `DaemonAnswer`
 *  is a `StubReply`: returning it unchanged passes the daemon's answer on, `{ ...answer, json }`
 *  rewrites its body. */
export interface StubReply {
  status?: number;
  headers?: Record<string, string>;
  json?: unknown;
  body?: string | Buffer;
  /** An event stream: no Content-Length, `Connection: close`, and the connection ends after the
   * body, as a stream the daemon closed. */
  stream?: boolean;
  /** Runs once the reply's bytes are written to the host. */
  afterSent?: () => void;
}

export const REQUEST_HEAD = /^(GET|POST|PUT|PATCH|DELETE) (\S+) HTTP\/1\.[01]\r\n/;
/** A request head with no end this far in is not one the relay frames; the connection's bytes pass
 * through. */
export const MAX_HEAD_BYTES = 1 << 20;

/** The header lines of a request or answer head (everything after its first line), names in lower
 * case. */
export function parseHeaders(head: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of head.split("\r\n").slice(1)) {
    const colon = line.indexOf(":");
    if (colon > 0) out[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
  }
  return out;
}

export const isChunked = (headers: Record<string, string>): boolean =>
  /chunked/i.test(headers["transfer-encoding"] ?? "");
export const contentLength = (headers: Record<string, string>): number =>
  Number(headers["content-length"] ?? 0) || 0;

/** What a stub's answer is written as: the head and body bytes, and whether the connection ends
 * after them. */
export function encodeReply(reply: StubReply): { bytes: Buffer; stream: boolean } {
  const status = reply.status ?? 200;
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(reply.headers ?? {}))
    headers[name.toLowerCase()] = value;
  let body: Buffer;
  if (reply.json !== undefined) {
    body = Buffer.from(JSON.stringify(reply.json), "utf8");
    headers["content-type"] ??= "application/json";
  } else {
    body =
      reply.body === undefined
        ? Buffer.alloc(0)
        : Buffer.isBuffer(reply.body)
          ? reply.body
          : Buffer.from(reply.body, "utf8");
  }
  delete headers["content-length"];
  delete headers["transfer-encoding"];
  delete headers.connection;
  const stream = reply.stream === true;
  if (stream) headers.connection = "close";
  else headers["content-length"] = String(body.length);
  const lines = [
    `HTTP/1.1 ${status} ${STATUS_CODES[status] ?? ""}`,
    ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
    "",
    "",
  ];
  return { bytes: Buffer.concat([Buffer.from(lines.join("\r\n"), "latin1"), body]), stream };
}

/** One request to the daemon on a connection of its own (`Connection: close`), read to the end:
 * what `daemon()` gives a stub. */
export function askDaemon(real: string, call: RelayCall, bound = 60_000): Promise<DaemonAnswer> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(real);
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`the daemon did not answer ${call.method} ${call.target} in ${bound} ms`));
    }, bound);
    socket.on("connect", () => {
      const head = [
        `${call.method} ${call.target} HTTP/1.1`,
        ...Object.entries({ ...call.headers, connection: "close" }).map(
          ([name, value]) => `${name}: ${value}`,
        ),
        "",
        "",
      ].join("\r\n");
      socket.write(Buffer.concat([Buffer.from(head, "latin1"), call.body]));
    });
    socket.on("data", (chunk) => {
      chunks.push(chunk);
    });
    socket.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.on("close", () => {
      clearTimeout(timer);
      try {
        const all = Buffer.concat(chunks);
        const end = all.indexOf("\r\n\r\n");
        if (end < 0)
          throw new Error(`the daemon's answer to ${call.method} ${call.target} had no head`);
        const text = all.toString("latin1", 0, end + 4);
        const headers = parseHeaders(text);
        if (isChunked(headers))
          throw new Error(
            `the daemon answered ${call.method} ${call.target} chunked, which a stub does not read`,
          );
        const length =
          headers["content-length"] === undefined ? null : Number(headers["content-length"]);
        const rest = all.subarray(end + 4);
        resolve({
          status: Number(/^HTTP\/1\.[01] (\d+)/.exec(text)?.[1] ?? 0),
          headers,
          body: length === null ? rest : rest.subarray(0, length),
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}
