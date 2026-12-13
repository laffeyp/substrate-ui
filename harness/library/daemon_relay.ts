// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// How a gate stubs or waits for a request (sprint 704). Playwright's `win.route`, `waitForRequest`
// and `page.on("request")` act on the page's network, which has carried none of the window's
// requests since cards 681 to 691: a route never fires and a wait never resolves. The daemon relay
// (`watchDaemon`, sprint 697) sits where the requests now run, in front of the daemon's socket, so
// a gate does there what it did on the page: `stub` answers a method and path with a given status
// and body, rewrites the daemon's answer, holds it, or passes the request on; `waitFor` resolves
// when a matching request has been sent or answered. `GATE_PLANT_NO_STUB=<gate>` removes a gate's
// stubs and waits, to show the gate fails on the step they serve.

import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import * as net from "node:net";
import { join } from "node:path";
import { POOL_STATS_DIR_ENV } from "../../electron/window_host/requests";
import type { DaemonWatch, RelayRequest, RequestMatch, StubSpec } from "./daemon_relay_contract";
import {
  askDaemon,
  contentLength,
  encodeReply,
  isChunked,
  MAX_HEAD_BYTES,
  parseHeaders,
  REQUEST_HEAD,
  type RelayCall,
  type StubReply,
} from "./http_framing";
import type { Launch } from "./launch";

/** The planted removal of a gate's stubs and waits: `GATE_PLANT_NO_STUB=<gate>` makes that gate's
 *  relay install no stub and report no request to a wait, so the gate must fail on the step the
 *  stub or wait serves (sprint 704: each of the five gates is run once with it). */
export const PLANT_NO_STUB_ENV = "GATE_PLANT_NO_STUB";

/** What is read so far of one answer: its head (until the blank line) and the body bytes still to
 * come, null when the head names no length. */
interface AnswerState {
  head: string;
  bodyLeft: number | null;
  headDone: boolean;
}

/** Folds one chunk of the daemon's answer into `request`: when the first byte came, the status, and
 * whether the body is whole. */
function readAnswer(request: RelayRequest, state: AnswerState, chunk: Buffer): void {
  request.answeredAt ??= Date.now();
  let body = chunk;
  if (!state.headDone) {
    state.head += chunk.toString("latin1");
    const end = state.head.indexOf("\r\n\r\n");
    if (end < 0) return;
    request.status = Number(/^HTTP\/1\.[01] (\d+)/.exec(state.head)?.[1] ?? 0) || null;
    const length = /content-length: *(\d+)/i.exec(state.head.slice(0, end));
    state.bodyLeft = length ? Number(length[1]) : null;
    state.headDone = true;
    body = Buffer.from(state.head.slice(end + 4), "latin1");
  }
  if (state.bodyLeft === null) return;
  state.bodyLeft -= body.length;
  if (state.bodyLeft <= 0) request.complete = true;
}

const pathMatches = (pattern: string | RegExp, path: string): boolean =>
  typeof pattern === "string" ? path === pattern : pattern.test(path);
const noQuery = (target: string): string => target.split("?")[0];
const describeMatch = (match: RequestMatch): string =>
  `${match.method ?? "ANY"} ${String(match.path)}`;

/** A request being collected for a stub: the head's bytes and text, and the body as it arrives. */
interface Collected {
  request: RelayRequest;
  stub: Stub;
  head: Buffer;
  text: string;
  headers: Record<string, string>;
  body: Buffer[];
}
interface Stub {
  spec: StubSpec;
  hits: number;
}
interface Waiter {
  match: RequestMatch;
  phase: "sent" | "answered";
  since: number;
  count: number;
  timer: ReturnType<typeof setTimeout>;
  done(found: RelayRequest[]): void;
}

/** The relay. `gate` names the gate that holds it, which `GATE_PLANT_NO_STUB` (the planted removal
 * of its stubs and waits) is read against. */
export function watchDaemon(launch: Launch, gate?: string): DaemonWatch {
  const spec = process.env.LOAD_PLANT_HANG;
  const holdRoute = spec ? (spec === "1" ? "GET /api/session" : spec) : null;
  const planted = gate !== undefined && process.env[PLANT_NO_STUB_ENV] === gate;
  const sock = join(launch.state, "daemon.sock");
  const real = `${sock}.real`;
  const requests: RelayRequest[] = [];
  const sockets = new Set<net.Socket>();
  const stubs: Stub[] = [];
  const stubErrors: string[] = [];
  const waiters: Waiter[] = [];
  let relay: net.Server | null = null;
  let failed = "";
  let connections = 0;
  let connectionsOpen = 0;
  let peakConnections = 0;
  let requestsOpen = 0;
  let peakRequests = 0;
  const live = new WeakSet<RelayRequest>();
  const began = (request: RelayRequest) => {
    live.add(request);
    requestsOpen++;
    peakRequests = Math.max(peakRequests, requestsOpen);
  };
  const ended = (request: RelayRequest | undefined) => {
    if (request && live.delete(request)) requestsOpen--;
  };

  const matching = (
    match: RequestMatch,
    phase: "sent" | "answered",
    since: number,
  ): RelayRequest[] =>
    planted
      ? []
      : requests.filter(
          (request) =>
            request.seenAt >= since &&
            (match.method === undefined || request.method === match.method) &&
            pathMatches(match.path, noQuery(request.path)) &&
            (phase === "sent" || request.answeredAt !== null),
        );
  const notify = () => {
    for (const waiter of [...waiters]) {
      const found = matching(waiter.match, waiter.phase, waiter.since);
      if (found.length >= waiter.count) waiter.done(found);
    }
  };

  const serve = (client: net.Socket) => {
    const number = ++connections;
    connectionsOpen++;
    peakConnections = Math.max(peakConnections, connectionsOpen);
    const up = net.connect(real);
    sockets.add(client);
    sockets.add(up);
    let counted = true;
    const mine: RelayRequest[] = [];
    let reading: AnswerState | null = null;
    let holding = false;
    const current = () => mine[mine.length - 1];
    const toDaemon = (bytes: Buffer) => {
      if (!holding && bytes.length > 0) up.write(bytes);
    };

    // How the host's bytes are cut into requests: a head (to the blank line), then Content-Length
    // body bytes (the host never chunks a request body: requests.ts sets Content-Length). A request
    // no stub matches is forwarded as it arrives; one a stub matches is collected whole, and the
    // stub decides. A head the relay cannot frame (an unknown method, a chunked body) sends the
    // rest of the connection through unframed, as the relay did before sprint 704.
    let framing: "head" | "body" | "raw" = "head";
    let headBuf: Buffer = Buffer.alloc(0);
    let bodyLeft = 0;
    let collecting: Collected | null = null;
    let busy = false;
    const inbox: Buffer[] = [];

    const deliver = (held: Collected, reply: StubReply) => {
      const { bytes, stream } = encodeReply(reply);
      const request = held.request;
      request.stubbed = true;
      request.answeredAt = Date.now();
      request.status = reply.status ?? 200;
      request.complete = true;
      ended(request);
      held.stub.hits++;
      reading = null;
      notify();
      if (client.destroyed) {
        reply.afterSent?.();
        return;
      }
      client.write(bytes, () => {
        reply.afterSent?.();
        if (stream) client.end();
      });
    };

    const passOn = (held: Collected) => {
      toDaemon(held.head);
      for (const part of held.body) toDaemon(part);
    };

    const settle = () => {
      const held = collecting as Collected;
      collecting = null;
      busy = true;
      void (async () => {
        const target = REQUEST_HEAD.exec(held.text)?.[2] ?? "/";
        const url = new URL(target, "http://relay");
        const body = Buffer.concat(held.body);
        const call: RelayCall = {
          method: held.request.method,
          target,
          path: url.pathname,
          query: url.searchParams,
          headers: held.headers,
          body,
          json: <T>() => JSON.parse(body.toString("utf8")) as T,
        };
        let reply: StubReply | undefined;
        try {
          reply = await held.stub.spec.answer(call, () => askDaemon(real, call));
        } catch (err) {
          const why = `a stub failed on ${call.method} ${call.target}: ${(err as Error).message}`;
          stubErrors.push(why);
          reply = { status: 502, json: { error: why } };
        }
        if (reply === undefined) passOn(held);
        else deliver(held, reply);
        busy = false;
        while (inbox.length > 0 && !busy) feed(inbox.shift() as Buffer);
      })();
    };

    const startRequest = (line: RegExpExecArray): RelayRequest => {
      const request: RelayRequest = {
        connection: number,
        method: line[1],
        path: line[2],
        seenAt: Date.now(),
        answeredAt: null,
        status: null,
        complete: false,
        cutAt: null,
        held: false,
        stubbed: false,
      };
      mine.push(request);
      requests.push(request);
      began(request);
      reading = { head: "", bodyLeft: null, headDone: false };
      if (
        holdRoute !== null &&
        `${line[1]} ${noQuery(line[2])} HTTP/1.` === `${holdRoute} HTTP/1.`
      ) {
        request.held = true;
        holding = true;
      }
      notify();
      return request;
    };

    const stubFor = (method: string, target: string): Stub | undefined =>
      holding
        ? undefined
        : stubs.find(
            (candidate) =>
              (candidate.spec.method === undefined || candidate.spec.method === method) &&
              pathMatches(candidate.spec.path, noQuery(target)),
          );

    const begin = (head: Buffer) => {
      const text = head.toString("latin1");
      const line = REQUEST_HEAD.exec(text);
      if (!line) {
        framing = "raw";
        toDaemon(head);
        return;
      }
      const request = startRequest(line);
      const headers = parseHeaders(text);
      if (isChunked(headers)) {
        framing = "raw";
        toDaemon(head);
        return;
      }
      bodyLeft = contentLength(headers);
      const stub = stubFor(line[1], line[2]);
      if (stub) collecting = { request, stub, head, text, headers, body: [] };
      else toDaemon(head);
      if (bodyLeft > 0) framing = "body";
      else if (collecting) settle();
    };

    /** Reads a head off the front of the bytes held and `rest`; returns what follows it, or null
     * when the head is not whole yet. */
    const takeHead = (rest: Buffer): Buffer | null => {
      headBuf = headBuf.length > 0 ? Buffer.concat([headBuf, rest]) : rest;
      const end = headBuf.indexOf("\r\n\r\n");
      if (end < 0) {
        if (headBuf.length > MAX_HEAD_BYTES) {
          framing = "raw";
          toDaemon(headBuf);
          headBuf = Buffer.alloc(0);
        }
        return null;
      }
      const head = headBuf.subarray(0, end + 4);
      const after = headBuf.subarray(end + 4);
      headBuf = Buffer.alloc(0);
      begin(head);
      return after;
    };

    /** Takes the body bytes of the request being read off the front of `rest`; returns what follows
     * them. */
    const takeBody = (rest: Buffer): Buffer => {
      const take = rest.subarray(0, bodyLeft);
      bodyLeft -= take.length;
      if (collecting) collecting.body.push(take);
      else toDaemon(take);
      if (bodyLeft === 0) {
        framing = "head";
        if (collecting) settle();
      }
      return rest.subarray(take.length);
    };

    function feed(chunk: Buffer): void {
      let rest: Buffer | null = chunk;
      while (rest !== null && rest.length > 0) {
        if (busy) {
          inbox.unshift(rest);
          return;
        }
        if (framing === "raw") {
          toDaemon(rest);
          return;
        }
        rest = framing === "head" ? takeHead(rest) : takeBody(rest);
      }
    }

    client.on("data", (chunk) => {
      if (busy) inbox.push(chunk);
      else feed(chunk);
    });
    up.on("data", (chunk) => {
      client.write(chunk);
      const request = current();
      if (request && reading && !request.complete) {
        readAnswer(request, reading, chunk);
        if (request.complete) ended(request);
        if (waiters.length > 0) notify();
      }
    });
    const clientGone = () => {
      const request = current();
      if (request && !request.complete && request.cutAt === null) request.cutAt = Date.now();
      end();
    };
    const daemonGone = () => {
      const request = current();
      if (request && request.cutAt === null) request.complete = true;
      end();
    };
    const end = () => {
      ended(current());
      if (counted) {
        counted = false;
        connectionsOpen--;
      }
      client.destroy();
      up.destroy();
      sockets.delete(client);
      sockets.delete(up);
    };
    client.on("close", clientGone);
    up.on("close", daemonGone);
    client.on("error", () => undefined);
    up.on("error", () => undefined);
  };
  const timer = setInterval(() => {
    if (relay || failed || !existsSync(sock)) return;
    try {
      renameSync(sock, real);
      relay = net.createServer(serve);
      relay.on("error", (err) => {
        failed = `the relay could not listen at ${sock}: ${err.message}`;
      });
      relay.listen(sock);
    } catch (err) {
      failed = `the relay could not take ${sock}: ${(err as Error).message}`;
    }
  }, 2);
  const isOpen = (request: RelayRequest) => !request.complete && request.cutAt === null;
  const peaks = () => ({
    connections: peakConnections,
    requests: peakRequests,
    connectionsTotal: connections,
    requestsTotal: requests.length,
  });
  return {
    requests,
    planted,
    open: () => requests.filter(isOpen),
    peaks,
    stub: (stubSpec) => {
      if (planted) return { hits: 0, remove: () => undefined };
      const stub: Stub = { spec: stubSpec, hits: 0 };
      stubs.push(stub);
      return {
        get hits() {
          return stub.hits;
        },
        remove: () => {
          const at = stubs.indexOf(stub);
          if (at >= 0) stubs.splice(at, 1);
        },
      };
    },
    seen: (match, since = 0) => matching(match, "sent", since),
    waitFor: (match, phase, bound, opts = {}) =>
      new Promise<RelayRequest[]>((resolve, reject) => {
        const since = opts.since ?? 0;
        const count = opts.count ?? 1;
        const already = matching(match, phase, since);
        if (already.length >= count) {
          resolve(already);
          return;
        }
        const leave = (waiter: Waiter) => {
          clearTimeout(waiter.timer);
          const at = waiters.indexOf(waiter);
          if (at >= 0) waiters.splice(at, 1);
        };
        const waiter: Waiter = {
          match,
          phase,
          since,
          count,
          timer: setTimeout(() => {
            leave(waiter);
            reject(
              new Error(
                `no request ${describeMatch(match)} was ${phase === "sent" ? "sent" : "answered"} in ${bound} ms (${matching(match, phase, since).length} of ${count}); the relay saw ${planted ? "none, planted" : `${requests.length} request(s)`}`,
              ),
            );
          }, bound),
          done: (found) => {
            leave(waiter);
            resolve(found);
          },
        };
        waiters.push(waiter);
      }),
    describe: () =>
      failed ||
      `daemon relay at ${sock}: ${requests.length} request(s) over ${connections} connection(s), peak ${peakConnections} connections and ${peakRequests} requests open at once, ${requests.filter(isOpen).length} open now${holdRoute ? `; planted hang: ${holdRoute} held (${requests.filter((request) => request.held).length} request(s))` : ""}${planted ? `; planted: ${gate} installs no stub and reports no request` : ""}${stubs.length > 0 ? `; stubs ${stubs.map((stub) => `${describeMatch(stub.spec)} x${stub.hits}`).join(", ")}` : ""}${stubErrors.length > 0 ? `; ${stubErrors.join("; ")}` : ""}`,
    stop: () => {
      const dir = process.env[POOL_STATS_DIR_ENV];
      if (dir) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, "daemon.json"), JSON.stringify(peaks()));
      }
      clearInterval(timer);
      for (const waiter of [...waiters]) clearTimeout(waiter.timer);
      waiters.length = 0;
      relay?.close();
      for (const socket of sockets) socket.destroy();
      try {
        rmSync(real, { force: true });
      } catch {
        /* best-effort */
      }
    },
  };
}
