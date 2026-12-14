// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { STATUS_CODES } from "node:http";
import * as net from "node:net";

export interface RelayCall {
  method: string;
  target: string;
  path: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: Buffer;
  json<T = unknown>(): T;
}

export interface DaemonAnswer {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

export interface StubReply {
  status?: number;
  headers?: Record<string, string>;
  json?: unknown;
  body?: string | Buffer;
  stream?: boolean;
  afterSent?: () => void;
}

export const REQUEST_HEAD = /^(GET|POST|PUT|PATCH|DELETE) (\S+) HTTP\/1\.[01]\r\n/;
export const MAX_HEAD_BYTES = 1 << 20;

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
