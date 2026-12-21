// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// An answer to one request, as the bytes the gate compares: status, reason phrase, content type,
// cache control, length and body. The daemon's is asked for over HTTP; a routed one is read from
// its result.

import * as http from "node:http";
import type { DaemonRequests } from "../../src/window_host/requests";
import { hash } from "./report";
import { local } from "./test_daemon";

export interface Raw {
  status: number;
  statusText: string;
  type: string;
  cache: string;
  length: string;
  body: Buffer;
}

export const targetOf = (target: string): { path: string; query: string } => {
  const url = new URL(target, "http://daemon.invalid");
  return {
    path: url.pathname + url.search,
    query: url.search.startsWith("?") ? url.search.slice(1) : "",
  };
};

export const daemonGet = (target: string): Promise<Raw> => daemonCall(target);

export function daemonCall(
  target: string,
  method: "GET" | "POST" | "PUT" = "GET",
  body?: string,
): Promise<Raw> {
  const base = new URL(local.baseUrl);
  return new Promise((resolve, reject) => {
    const headers =
      body === undefined
        ? {}
        : { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)) };
    const req = http.request(
      { host: base.hostname, port: base.port, path: targetOf(target).path, method, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            statusText: res.statusMessage ?? "",
            type: String(res.headers["content-type"] ?? ""),
            cache: String(res.headers["cache-control"] ?? ""),
            length: String(res.headers["content-length"] ?? ""),
            body: Buffer.concat(chunks),
          }),
        );
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

export const rawOf = (result: Awaited<ReturnType<DaemonRequests["request"]>>): Raw => {
  if (result.kind !== "response") throw new Error(`the request ended ${result.kind}`);
  const head = (name: string): string => {
    const value = result.headers[name];
    return Array.isArray(value) ? value.join(", ") : (value ?? "");
  };
  return {
    status: result.status,
    statusText: result.statusText,
    type: head("content-type"),
    cache: head("cache-control"),
    length: head("content-length"),
    body: result.body,
  };
};

export const sameAnswer = (a: Raw, b: Raw): boolean =>
  a.status === b.status &&
  a.statusText === b.statusText &&
  a.type === b.type &&
  a.cache === b.cache &&
  a.length === b.length &&
  a.body.equals(b.body);
export const answerHashOf = (a: Raw): string =>
  hash(`${a.status} ${a.statusText} ${a.type} ${a.cache} ${a.length}\n`) + hash(a.body);
