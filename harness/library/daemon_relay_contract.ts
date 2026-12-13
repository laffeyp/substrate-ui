// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { DaemonAnswer, RelayCall, StubReply } from "./http_framing";

/** A relay in front of the daemon's Unix socket that holds one route: the request line is read and
 *  never forwarded, so the host's request to it stays open until its deadline or its pane's close
 *  ends it, as card 661's prototype held a route (prototype/run.mjs). The daemon and every host
 *  reach the socket by one path (`<SUBSTRATE_HOME>/daemon.sock`: server.py's bind and
 *  window_host/requests.ts's connect), so the relay takes the daemon's place: when the socket
 *  appears it is renamed to `daemon.sock.real`, which the daemon's listening socket survives, and
 *  the relay listens at the old path and forwards every other request, byte for byte, to it. It is
 *  in place before the window's first request because the daemon binds the socket before it answers
 *  the health check main waits for.
 *
 *  LOAD_PLANT_HANG=1 holds `GET /api/session` (the session list: `loadLiveSessions`, the `/list`
 *  command and the Records page; no gate waits on it); LOAD_PLANT_HANG="METHOD /path" holds that
 *  route (an exact request line, no query). Unset: no relay, and `plantHang` returns null. */
export interface HangPlant {
  /** The held requests' ages, and the route. */
  describe(): string;
  stop(): void;
}

/** One request as the daemon's socket saw it. The host's connections to the daemon are Node's, in
 *  another process, so the page's tracker and Chromium see none of them; this is the only observer
 *  of whether a cancelled request's connection was really cut. */
export interface RelayRequest {
  /** The relay's number for the connection it arrived on; a keep-alive connection carries several
   * requests in turn. */
  connection: number;
  method: string;
  path: string;
  seenAt: number;
  /** The first byte of the daemon's answer, and the status line's code. A held request (a planted
   * hang) has neither. */
  answeredAt: number | null;
  status: number | null;
  /** The whole answer was read (its Content-Length bytes), or the daemon closed the connection. A
   * stream is never complete. */
  complete: boolean;
  /** The host closed its end of the connection while this request was the one on it and the answer
   *  was not complete: the relay closed its end to the daemon at the same moment, so the daemon saw
   *  the connection close. Null while it is open. */
  cutAt: number | null;
  /** The relay never forwarded it (LOAD_PLANT_HANG). */
  held: boolean;
  /** A stub of this gate answered it (sprint 704): `status` and `answeredAt` are the stub's, and
   * the daemon saw it only if the stub asked. */
  stubbed: boolean;
}

/** Which requests a stub or a wait is about: the method (any when absent) and the path with no
 * query, exactly (a string) or by pattern. */
export interface RequestMatch {
  method?: string;
  path: string | RegExp;
}

/** A stub on the daemon's socket. `answer` is called once the request (head and body) is whole, and
 *  decides:
 *  - answer it: return a `StubReply`, and the daemon never sees the request unless `daemon()` was
 *    called;
 *  - rewrite the daemon's answer: `const answer = await daemon()` (the request goes to the daemon
 *    on a connection of its own), then return `{ ...answer, json }`;
 *  - hold it: await whatever the gate holds the answer for, then return the answer (`daemon()`
 *    first, to hold a real answer, or a reply of its own);
 *  - pass it on unchanged: return `undefined` (the request goes to the daemon on its connection, as
 *    if there were no stub; no hit is counted).
 *  A request matching no stub is forwarded as it arrives, byte for byte. The host sends one request
 *  at a time on a connection (Node's agent does not pipeline), and a stub answers them in that
 *  order. */
export interface StubSpec extends RequestMatch {
  answer(
    call: RelayCall,
    daemon: () => Promise<DaemonAnswer>,
  ): StubReply | undefined | Promise<StubReply | undefined>;
}

export interface StubHandle {
  /** The requests this stub answered (a request it passed on is not one). */
  readonly hits: number;
  /** The stub stops matching; a request already collected is still answered. */
  remove(): void;
}

/** A relay in front of the daemon's Unix socket that forwards every byte and records each request's
 *  life on the daemon's side; with LOAD_PLANT_HANG set it also holds that route, as `plantHang`
 *  does (the two take the daemon's socket the same way, so a gate uses one). Since sprint 704 it
 *  also stubs requests and waits for them (`stub`, `waitFor`): the five gates that used the page's
 *  network for this (`win.route`, `waitForRequest`, `page.on("request")`) cannot, because every
 *  request the window makes is the window host's. */
export interface DaemonWatch extends HangPlant {
  readonly requests: RelayRequest[];
  /** The requests with no complete answer and no cut. */
  open(): RelayRequest[];
  /** What the daemon's socket held, over the whole run (sprint 675): connections established at
   *  once (a keep-alive connection counts while it idles, a stream while it is open), requests open
   *  at once (a stream counts for as long as it is open), and the totals. */
  peaks(): {
    connections: number;
    requests: number;
    connectionsTotal: number;
    requestsTotal: number;
  };
  /** Installs a stub. Install it before the request it serves can be sent: a request already on its
   * way is not stubbed. */
  stub(spec: StubSpec): StubHandle;
  /** The requests sent (`seenAt`) at or after `since` that match. */
  seen(match: RequestMatch, since?: number): RelayRequest[];
  /** Resolves with the matching requests when `count` (default 1) of them have been sent, or
   *  answered by the daemon or a stub (`phase` "answered"), at or after `since`; rejects naming
   *  what was seen when `bound` ms pass. */
  waitFor(
    match: RequestMatch,
    phase: "sent" | "answered",
    bound: number,
    opts?: { since?: number; count?: number },
  ): Promise<RelayRequest[]>;
  /** The gate's planted removal is on (`GATE_PLANT_NO_STUB`): `stub` installs nothing and `seen`
   * and `waitFor` report no request. */
  readonly planted: boolean;
}
