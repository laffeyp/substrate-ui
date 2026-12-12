// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/window_host/main.ts
// Sprint 677 (connection refactor, stage 3): the window host's entry.
//
// A utility process, one per window. electron/main.ts forks it when it creates the window and kills
// it when the window closes (design paper r5, "Two kinds of host process"). This is the skeleton
// the later cards fill: it keeps a table of pane links and answers a ping on each with a pong. The
// window does not talk to its host yet; the first consumer is card 681 (a pane's record stream),
// and requests move in with card 680.
//
// How a pane link arrives: main posts `{ type: "pane", pane }` on process.parentPort with one end
// of a MessageChannelMain in `ports` (WORKING_AGREEMENT.md, "Electron 44.9.1: utility processes and
// ports"). The measured shape is
// process/planning/2026-12-04-connection-architecture-refactor/prototype/window_host.cjs.
//
// Sprint 681 (the walking skeleton): a pane's record stream runs here. The page posts `{ op:
// "stream", id, session, since }` on its pane's port; the host opens the session's record stream
// with requests.ts (Node `http` over daemon.sock) and posts back, for that id, the events
// `EventSource` gave the page's client (web/transport/substrate_client.ts `_openSse`) and
// harness/golden_master.ts records: `{ ev: "open" }`, `{ ev: "envelopes", envelopes }` (sprint 686:
// the envelopes of one socket read, in order, as one message), then one of `{ ev: "close" }` or `{
// ev: "error", reason }`. `{ op: "cancel", id }` ends the stream and nothing is posted for it. A
// pane's port closing cancels every stream the pane holds.
//
// Sprint 687: a record stream by its directory runs the same way. The page posts `{ op:
// "stream_path", id, root, since }`; the host opens `/api/records/by-path/events` and answers with
// the same events. The by-path route sends no `end` event, so its stream ends as `{ ev: "error" }`
// when the socket closes (requests.ts), as `EventSource` reported it.
//
// Sprint 688: a pane's short requests (`SubstrateClient.fetchJson`) run here too. The page posts `{
// op: "fetch", id, method, path, headers?, body?, timeoutMs? }`; the host sends it to the daemon
// with requests.ts and posts back, for that id, `{ ev: "response", status, text }` (the daemon's
// answer, body decoded as UTF-8 the way `Response.text()` decodes it) or `{ ev: "failed", failure,
// detail }` (`failure` is "network" or "timeout"). The page maps either to the `FetchResult` the
// pane's client returns (web/transport/pane_port_client.ts). A port closing leaves a request that
// can change the daemon's state running, as a page dropping a pane did not cancel its `fetch`:
// `closePaneNow` posts `/end` and drops the pane in the same tick, and the daemon must still get
// the end. The answer to a request whose port has closed goes nowhere. Which requests a close
// cancels, route by route, is card 692's (below).
//
// Sprint 692: every request has a deadline and a pane's close cancels what only reads. The page
// decides both and says so in the message: `family` (the vocabulary's route family; a message
// without one is dropped), `timeoutMs` (what is left of the family's deadline after the page's own
// queue, or none) and `survives` (the request can change the daemon's state, so the pane's close
// does not cancel it: ⌘W posts `/end` and drops the pane in one tick, and the `/end` must reach the
// daemon). web/transport/route_family.ts holds the table and its grounds. A deadline answers `{ ev:
// "failed", failure: "timeout" }`, as before; the page writes REQUEST_TIMED_OUT from it. A pane's
// close is `{ op: "close" }` on its port, sent before the page ends its side: the host aborts every
// held request that does not survive, drops the pane's streams, and answers `{ ev: "closed",
// cancelled: [{ id, family }] }`, which the page writes as REQUEST_CANCELLED (pane_closed). A port
// that closes without it (the window's page navigated, main replaced the link) cancels the same
// requests and says nothing: nothing is there to hear it. The window's own link closing cancels
// everything it holds, survivors included: the window is gone, and so is whoever asked.
//
// A connect to a dead daemon is retried for CONNECT_RETRY_BOUND_MS (requests.ts) and then fails as
// `network`, for a request with a deadline and for one with none, where `fetch` failed at once. A
// socket that is gone (ENOENT) fails at once.
//
// Sprint 689: the window's own requests (the editor, the sign-in card, the bars: those that belong
// to the window and to no pane) get a link of their own. Main posts `{ type: "window", window }`
// with one end of a MessageChannelMain; the host serves that port with the same handler as a pane's
// (`serveLink`), so the ops, the answers and the cancel rules are one set. The page tells the two
// kinds of port apart by the meta the preload hands over (`link: "window"` against `link: "pane"`);
// the host tells them by the message that brought each.
//
// Sprint 690: `daemonFetch` (web/transport/daemon_requests.ts), the page's `fetch` of the daemon,
// runs here over the window's link. It is the same `fetch` op with `raw: true`: the answer is `{
// ev: "response", status, statusText, headers, bytes }`, the status line's reason phrase, every
// header as a [name, value] pair, and the body as the bytes the daemon sent (an ArrayBuffer cut to
// exactly those bytes), so the page builds a `Response` whose `text()`, `json()` and
// `arrayBuffer()` read what `fetch`'s did. PUT joins the methods (the editor saves with it). `{ op:
// "cancel", id }` ends a request still in flight, as it ends a stream: the caller's `AbortSignal`
// is how a page cancels one, and the host aborts the request to the daemon.
//
// Sprint 691: the window's event streams (`daemonEvents`, web/transport/daemon_requests.ts: the two
// file watches and the sign-in card's pty stream) run here, on the same link. The page posts `{ op:
// "events", id, path, lastEventId }`; the host opens `path` as an `EventSource` does (requests.ts,
// `events`: `Accept: text/event-stream`, `Last-Event-ID` when the page has one, a 200 with a
// `text/event-stream` content type or the stream fails for good) and posts back, for that id, `{
// ev: "open" }`, then `{ ev: "events", events: [{ type, data, lastEventId }] }` (the events of one
// socket read, in order, any type, the data as the server sent it), `{ ev: "retry", ms }` when the
// server's `retry` field is read, `{ ev: "id", lastEventId }` when a blank line moves the last
// event ID with no event, and last `{ ev: "ended", fatal, reason }`: `fatal` is an answer an
// `EventSource` does not reconnect after (a status other than 200, another content type); any other
// end (the socket closed, the connect failed, the open passed its deadline) is not fatal and the
// page reconnects, as `EventSource` does. The host holds no reconnect state: each `events` op is
// one connection. `{ op: "cancel", id }` ends it and posts nothing.
//
// Sprint 697: the window closing. The window's page is gone when its window closes, so no page can
// write that its requests were cancelled; the host says it to main, which writes REQUEST_CANCELLED
// (window_closed). Two messages on `process.parentPort`, each `{ type, items: [{ id, family }] }`.
// `held_unheard` goes when a port closes with no `close` handshake and the host cancels what the
// port's close cancels (the renderer's end of the port dies with its window; the page that
// navigated does the same, which main tells apart: it writes only for a window that closes).
// `held_at_stop` answers main's `{ type: "release" }`, sent as main ends the host: the host aborts
// every request and stream it still holds on every link, survivors included (the window is gone,
// and so is whoever asked), and reports them. Main kills the process after the report.
//
// The module's port handling is `attachPane` and `attachWindow`, both over `serveLink`, exported
// with the daemon connection as a parameter, so the host's side of the protocol runs in a plain
// Node test (harness/request_deadlines.ts) over a real port. The ports and the parent port are the
// structural shapes the host uses (`HostPort`, `ParentPortLike`): Electron's `MessagePortMain` and
// `ParentPort` satisfy them, and a test's `MessageChannel` end behind a small adapter does too.
//
// Sprint 712 (stage 5): the window host's link to the service host. Main makes one
// MessageChannelMain for the window and posts one end here as `{ type: "service_link" }`
// (`serviceLink`). A route listed in `MOVED_STREAMS` is answered by the service host's file service
// over that link, not by the daemon: the host reads the session's workspace from the daemon's
// manifest (the daemon keeps the session table), asks the service host to watch it (`{ op: "watch",
// id, session, root }`), and reads back `open`, the stream's bytes (parsed as the daemon's stream
// is, so the page's handlers are called the same way) and `end`. A refusal by the service host and
// any manifest that names no absolute folder send the request to the daemon unchanged. With no link
// yet the request waits for one under its open deadline; a link that closes ends the stream as a
// socket that was cut ends, and the page reconnects.
//
// Sprint 713: the read group (`GET /api/session/<id>/file`, `/lines`, `/bytes`) is the service
// host's too. `MOVED_REQUESTS`, the second table, names them; `routedDaemon` sends a request that
// matches one over the same link as `{ op: "read", id, route, session, root, query }`, with the
// workspace from the session's manifest as the watch has it (read from the daemon on each read, so
// a session the daemon no longer knows is the daemon's 404), and builds the daemon's answer from
// what the service host posts back: `{ ev: "answer", status, statusText, headers, bytes }`. A read
// the service host does not answer (`{ ev: "refused" }`: a refusal, a fault, a number it does not
// read as Python does) goes to the daemon, whole, with what is left of the request's deadline; so
// does a read whose link closed under it, which no one lost anything by asking twice. With no link
// yet the request waits for one under its deadline, as the watch does.
//
// Sprint 714: the listing group (`GET /api/session/<id>/files`, `/files/list`, `/files/find`) is
// the service host's too. The same table names them and the same `{ op: "read", route, ... }`
// carries them, with route `files`, `list` and `find`; the answer, the refusal and the fallback to
// the daemon are the read group's (the service host answers a listing only when it can answer it as
// the daemon does; a folder it cannot read, a path outside the workspace and a pattern or name it
// does not read as Python does are the daemon's, with its text and its trace).
//
// Sprint 715: the diff group (`GET /api/session/<id>/diff`, with `?path=` for one file's hunks) is
// the service host's too: the same `{ op: "read", route: "diff", ... }`, the same answer, refusal
// and fallback. The service host runs git for it (electron/service_host/git.ts); a request that the
// window host cancels (`{ op: "cancel", id }`, which `movedRead` posts when its caller aborts or
// its deadline passes) stops the git runs the service host started.
//
// Sprint 716: the search group (`GET /api/session/<id>/search`, `POST …/search` and `POST
// …/search/replace`) is the service host's too. The two POSTs carry a JSON body, which
// `movedRequest` hands over as a string (a body the page sent as bytes is the daemon's) and
// `movedRead` posts with the read as `{ op: "read", route: "search" | "replace", ..., body }`. No
// cap on a body's size applies on the way: the page's port, this host and the link to the service
// host carry a message of any size, where the daemon refuses a body over 4 MiB with a 413 before it
// reads any of it. The answer, the refusal and the fallback to the daemon are the groups' before
// it.
//
// Sprint 717: the write group (`PUT /api/session/<id>/file`) is the service host's too: the same `{
// op: "read", route: "write", ..., body }` carries the save, whose body is the file's text in any
// size (the daemon reads a PUT body uncapped too), and the answer is the daemon's 200 with `{ path,
// size, sha256, written, seq }`. The service host writes the file and asks the daemon, which owns
// the record, to put the edit on it; a save the service host does not answer (`refused`: a stale
// `base_sha256`, an encoding the file is not in, a path outside the workspace) goes to the daemon
// whole, with nothing written, and a service host that dies mid-save leaves the daemon to be asked,
// as for a read: the temporary file is never the target, so the file is whole or as it was. A
// pane's close does not cancel a save (`completesOnClose`); a window's close does, before the
// service host asks the record.
//
// Complexity (sprint 711): the link's message handler (23), `fetchMessage` (20) and the parent
// port's handler (11) are held in
// eslint-suppressions.json; sprint 711 changes no behaviour. Each is one flat dispatch or one list
// of field checks, and splitting them is its own card.

import type { IncomingHttpHeaders } from "node:http";
import { RequestTimedOutRouteFamily } from "../signals.gen";
import type { ReadRoute } from "../service_host/files";
import {
  Cancelled,
  DaemonRequests,
  SseParser,
  recordEventsPath,
  sessionEventsPath,
  type RequestResult,
  type RequestSpec,
  type StreamEnd,
  type StreamHandle,
  type StreamSpec,
} from "./requests";

/** What the host uses of a pane's port: Electron's `MessagePortMain` has all of it. */
export interface HostPort {
  on(event: "message", listener: (ev: { data: unknown }) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  postMessage(message: unknown): void;
  start(): void;
  close(): void;
}

/** What the host uses of `process.parentPort`, which exists in an Electron utility process only. */
interface ParentPortLike {
  on(event: "message", listener: (ev: { data: unknown; ports: HostPort[] }) => void): unknown;
  postMessage(message: unknown): void;
}

const parentPort = (process as unknown as { parentPort?: ParentPortLike }).parentPort;

/** What a pane's requests use of the daemon connection: the whole of `DaemonRequests`'
 * short-request and stream calls. */
export type DaemonLike = Pick<DaemonRequests, "request" | "openStream">;

/** The longest delay `setTimeout` takes (Node: a larger one fires after 1 ms). A fetch that names
 *  no `timeoutMs` has this deadline, about 24.8 days: a request with no deadline of its own has
 *  none, and some answers are held for minutes by design (a turn's POST until the turn parks,
 *  `server.py` `turn_sync`; `/language` over a long record), so a default shorter than that would
 *  end a request the page waits for today. Card 692 sets the deadlines. */
export const NO_DEADLINE_MS = 2 ** 31 - 1;

/** The deadline on a stream's open: the connect, its retries and the response head. Once the stream
 *  is open it has none. `EventSource` has no such deadline, and a stream that cannot open ends as
 *  `error`, which the pane's controller answers by trying again after a second
 *  (`RunController.handleStreamError`). */
const STREAM_OPEN_DEADLINE_MS = 30_000;

// ── routes moved to the service host (sprint 712, connection refactor stage 5)
// ─────────────────────────────────────────

/** A route the service host answers in place of the daemon. This table is the one place that says
 *  which; every other request goes to the daemon as before (Strangler Fig: a route moves when its
 *  row is added, and the daemon's own route is removed in stage 9). */
export interface MovedRoute {
  /** The route's name, for the trace and a failing test. */
  name: string;
  /** The path, with the session id as its one capture group. */
  path: RegExp;
}
/** Streams moved to the service host. Later cards of stage 5 add the short routes (files, diff,
 * search, replace) as a second table, by route family. */
export const MOVED_STREAMS: readonly MovedRoute[] = [
  { name: "files watch", path: /^\/api\/session\/([^/]+)\/files\/watch$/ },
];

/** A short request the service host answers in place of the daemon (sprint 713). `route` is the
 *  op's name for it; `post` is true for a route the page POSTs a JSON body to (sprint 716), which
 *  `GET` also reaches when `get` is true. */
export interface MovedRequest extends MovedRoute {
  route: ReadRoute;
  get?: boolean;
  post?: boolean;
  /** True for a route the page PUTs a body to (sprint 717). */
  put?: boolean;
}
/** Short routes moved to the service host: the read group (sprint 713), the listing group (sprint
 *  714: `/files`, `/files/list`, `/files/find`), the diff group (sprint 715: `/diff`), the search
 *  group (sprint 716: GET and POST `/search`, POST `/search/replace`) and the write group (sprint
 *  717: PUT `/file`). The path has the session id as its one capture group; an id with a character
 *  a path needs escaped is the daemon's, as is a path with a `%`. */
export const MOVED_REQUESTS: readonly MovedRequest[] = [
  {
    name: "file read",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/file$/,
    route: "file",
  },
  {
    name: "lines read",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/lines$/,
    route: "lines",
  },
  {
    name: "bytes read",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/bytes$/,
    route: "bytes",
  },
  {
    name: "folder listing",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/files$/,
    route: "files",
  },
  {
    name: "file list",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/files\/list$/,
    route: "list",
  },
  {
    name: "name find",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/files\/find$/,
    route: "find",
  },
  {
    name: "workspace diff",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/diff$/,
    route: "diff",
  },
  {
    name: "workspace search",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/search$/,
    route: "search",
    post: true,
  },
  {
    name: "workspace replace",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/search\/replace$/,
    route: "replace",
    get: false,
    post: true,
  },
  {
    name: "file write",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/file$/,
    route: "write",
    get: false,
    put: true,
  },
];

/** What a request names when the service host answers it: the route, the session and the query
 *  string (and for a POST or a PUT its body, a string), or null for a request the daemon answers.
 */
export function movedRequest(
  method: string | undefined,
  target: string,
  body?: string | Uint8Array,
): { route: ReadRoute; session: string; query: string; body?: string } | null {
  const verb = method ?? "GET";
  const url = verb === "GET" || verb === "POST" || verb === "PUT" ? plainTarget(target) : null;
  const found = url === null ? null : movedRow(url.pathname, verb);
  if (url === null || found === null) return null;
  const query = url.search.startsWith("?") ? url.search.slice(1) : "";
  return verb === "GET"
    ? { route: found.moved.route, session: found.session, query }
    : movedWithBody(found.moved, found.session, query, body);
}

/** The row of `MOVED_REQUESTS` that takes `verb` at `pathname`, with the session its path names. */
function movedRow(pathname: string, verb: string): { moved: MovedRequest; session: string } | null {
  for (const moved of MOVED_REQUESTS) {
    const match = moved.path.exec(pathname);
    if (match && takesVerb(moved, verb)) return { moved, session: match[1] };
  }
  return null;
}

/** True when the route is moved for this method: a GET unless the row says `get: false`, a POST or
 * a PUT only when it says so. */
function takesVerb(moved: MovedRequest, verb: string): boolean {
  if (verb === "GET") return moved.get !== false;
  return verb === "POST" ? moved.post === true : moved.put === true;
}

/** A request target as a URL whose path holds no percent escape (one is the daemon's), or null. */
function plainTarget(target: string): URL | null {
  try {
    const url = new URL(target, "http://daemon.invalid");
    return url.pathname.includes("%") ? null : url;
  } catch {
    return null;
  }
}

/** A POST or a PUT to a moved route: the route with its body as a string, or null when the body is
 * bytes. */
function movedWithBody(
  moved: MovedRequest,
  session: string,
  query: string,
  body: string | Uint8Array | undefined,
): { route: ReadRoute; session: string; query: string; body: string } | null {
  if (body !== undefined && typeof body !== "string") return null;
  return { route: moved.route, session, query, body: body ?? "" };
}

/** The session a moved stream names, or null for a path that is not one. */
export function movedStreamSession(path: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(path, "http://daemon.invalid").pathname;
  } catch {
    return null;
  }
  for (const route of MOVED_STREAMS) {
    const match = route.path.exec(pathname);
    if (match) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** What the service host posts on a window host's link, for the request the id names. */
interface ServiceMessage {
  id?: unknown;
  ev?: unknown;
  bytes?: unknown;
  reason?: unknown;
  status?: unknown;
  statusText?: unknown;
  headers?: unknown;
}

/** This window host's end of its link to the service host: the port main makes for the window and
 *  its host (sprint 712). A new port replaces the old one (the service host restarted); a port that
 *  closes ends every request that was waiting on it. */
export class ServiceLink {
  private port: HostPort | null = null;
  private readonly listeners = new Map<string, (message: ServiceMessage) => void>();
  private readonly linkedWaiters = new Set<() => void>();
  private next = 0;

  get linked(): boolean {
    return this.port !== null;
  }

  attach(port: HostPort): void {
    const old = this.port;
    this.port = port;
    if (old && old !== port) {
      try {
        old.close();
      } catch {
        /* already closed */
      }
      this.endAll();
    }
    port.on("message", (ev) => {
      const m = ev.data as ServiceMessage | null;
      if (m && typeof m.id === "string") this.listeners.get(m.id)?.(m);
    });
    port.on("close", () => {
      if (this.port === port) {
        this.port = null;
        this.endAll();
      }
    });
    port.start();
    for (const waiter of [...this.linkedWaiters]) waiter();
  }

  /** A fresh id for a request on this link. */
  newId(): string {
    this.next += 1;
    return `m${this.next}`;
  }

  /** Calls `listener` with each message the service host posts for `id`, until `forget`. */
  listen(id: string, listener: (message: ServiceMessage) => void): void {
    this.listeners.set(id, listener);
  }
  forget(id: string): void {
    this.listeners.delete(id);
  }

  post(message: unknown): void {
    try {
      this.port?.postMessage(message);
    } catch {
      /* the port closed */
    }
  }

  /** Runs `then` once a port is attached: at once if one is. Returns what undoes the wait. */
  whenLinked(then: () => void): () => void {
    if (this.port) {
      then();
      return () => undefined;
    }
    const waiter = (): void => {
      this.linkedWaiters.delete(waiter);
      then();
    };
    this.linkedWaiters.add(waiter);
    return () => {
      this.linkedWaiters.delete(waiter);
    };
  }

  /** Every request waiting on a link that is gone hears it end. */
  private endAll(): void {
    for (const [id, listener] of [...this.listeners]) {
      this.listeners.delete(id);
      listener({ id, ev: "link_closed" });
    }
  }
}

/** Reads `workspace` from the daemon's answer to GET /api/session/<id>: the absolute folder the
 *  service host can watch, or null for any answer the daemon should give the watch itself (an
 *  unknown session, a session with no workspace, a `~` path, a daemon that did not answer). */
function workspaceFromManifest(result: Awaited<ReturnType<DaemonLike["request"]>>): string | null {
  if (result.kind !== "response" || result.status !== 200) return null;
  try {
    const workspace = (JSON.parse(result.body.toString("utf8")) as { workspace?: unknown })
      .workspace;
    return typeof workspace === "string" && workspace.startsWith("/") ? workspace : null;
  } catch {
    return null;
  }
}

/** One moved event stream, opened for the pane or window that asked. The workspace comes from the
 *  session's manifest, which the daemon keeps; the watch itself is the service host's. Whatever the
 *  service host cannot answer goes to the daemon unchanged, so a refusal keeps the daemon's own
 *  text and trace. What the page's `EventSource` is told is what it was told when the daemon's
 *  stream was the source. */
function openMovedStream(
  daemon: DaemonLike,
  service: ServiceLink,
  spec: StreamSpec,
  session: string,
): StreamHandle {
  const { handlers } = spec;
  let over = false;
  let delegated: StreamHandle | null = null;
  let id: string | null = null;
  let stopWaiting: () => void = () => undefined;
  const lookup = new AbortController();
  const finish = (end: StreamEnd): void => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    stopWaiting();
    lookup.abort();
    if (id !== null) {
      service.forget(id);
      id = null;
    }
    handlers.onEnd(end);
  };
  const timer = setTimeout(
    () => finish({ kind: "timeout", deadlineMs: spec.openDeadlineMs }),
    spec.openDeadlineMs,
  );
  const toDaemon = (): void => {
    if (over) return;
    clearTimeout(timer);
    stopWaiting();
    if (id !== null) {
      service.forget(id);
      id = null;
    }
    delegated = daemon.openStream(spec);
  };
  const parser = new SseParser({
    onRetry: (ms) => handlers.onRetry?.(ms),
    lastEventId: spec.events?.lastEventId ?? "",
  });
  let reportedId = spec.events?.lastEventId ?? "";
  /** The bytes of the watch's stream, parsed as the daemon's stream is: each event, then the last
   * event ID if it moved. */
  const feed = (bytes: ArrayBuffer): void => {
    for (const event of parser.push(new Uint8Array(bytes))) {
      if (over) return;
      handlers.onEvent?.(event);
    }
    if (!over && parser.lastEventId !== reportedId) {
      reportedId = parser.lastEventId;
      handlers.onId?.(reportedId);
    }
  };
  const onMessage = (m: ServiceMessage): void => {
    if (over) return;
    switch (m.ev) {
      case "refused":
        toDaemon();
        break;
      case "open":
        clearTimeout(timer);
        handlers.onOpen();
        break;
      case "bytes":
        if (m.bytes instanceof ArrayBuffer) feed(m.bytes);
        break;
      case "end":
        finish({
          kind: "error",
          reason: typeof m.reason === "string" ? m.reason : "the service host ended the watch",
        });
        break;
      case "link_closed":
        finish({ kind: "error", reason: "the link to the service host closed" });
        break;
    }
  };
  void daemon
    .request({
      path: `/api/session/${encodeURIComponent(session)}`,
      method: "GET",
      deadlineMs: spec.openDeadlineMs,
      signal: lookup.signal,
    })
    .then((result) => {
      if (over) return;
      const root = workspaceFromManifest(result);
      if (root === null) {
        toDaemon();
        return;
      }
      stopWaiting = service.whenLinked(() => {
        if (over) return;
        id = service.newId();
        service.listen(id, onMessage);
        service.post({ op: "watch", id, session, root });
      });
    });
  return {
    cancel: (why = "cancelled") => {
      if (delegated) {
        delegated.cancel(why);
        return;
      }
      if (id !== null && !over) service.post({ op: "cancel", id });
      finish({ kind: "cancelled", why });
    },
  };
}

/** The daemon's answer, as the service host's `answer` message gives it: the status, its reason
 *  phrase, the headers (lower-cased names, as Node reads them) and the body's bytes. Null for a
 *  message that is not one. */
function answerResult(m: ServiceMessage): RequestResult | null {
  if (
    typeof m.status !== "number" ||
    typeof m.statusText !== "string" ||
    !(m.bytes instanceof ArrayBuffer) ||
    !Array.isArray(m.headers)
  )
    return null;
  const headers: IncomingHttpHeaders = {};
  for (const pair of m.headers as unknown[]) {
    if (Array.isArray(pair) && typeof pair[0] === "string" && typeof pair[1] === "string")
      headers[pair[0]] = pair[1];
  }
  return {
    kind: "response",
    status: m.status,
    statusText: m.statusText,
    headers,
    body: Buffer.from(m.bytes),
    retries: 0,
    queuedMs: 0,
    reusedSocket: false,
  };
}

/** One moved read for the pane or window that asked: the workspace from the session's manifest, the
 *  read on the service host, and the daemon's own answer when the service host does not give one.
 *  Resolves, never rejects, as `DaemonRequests.request` does. */
function movedRead(
  daemon: DaemonLike,
  service: ServiceLink,
  spec: RequestSpec,
  moved: { route: ReadRoute; session: string; query: string; body?: string },
): Promise<RequestResult> {
  return new Promise<RequestResult>((resolve) => {
    const began = Date.now();
    let over = false;
    let id: string | null = null;
    let stopWaiting: () => void = () => undefined;
    const lookup = new AbortController();
    const settle = (): boolean => {
      if (over) return false;
      over = true;
      clearTimeout(timer);
      spec.signal?.removeEventListener("abort", onAbort);
      stopWaiting();
      lookup.abort();
      if (id !== null) {
        service.post({ op: "cancel", id });
        service.forget(id);
        id = null;
      }
      return true;
    };
    const finish = (result: RequestResult): void => {
      if (settle()) resolve(result);
    };
    const toDaemon = (): void => {
      if (!settle()) return;
      resolve(
        daemon.request({
          ...spec,
          deadlineMs: Math.max(1, spec.deadlineMs - (Date.now() - began)),
        }),
      );
    };
    const timer = setTimeout(
      () => finish({ kind: "timeout", deadlineMs: spec.deadlineMs, retries: 0 }),
      spec.deadlineMs,
    );
    function onAbort(): void {
      const reason: unknown = spec.signal?.reason;
      finish({
        kind: "cancelled",
        why: reason instanceof Cancelled ? reason.why : "cancelled",
        retries: 0,
      });
    }
    const onMessage = (m: ServiceMessage): void => {
      if (m.ev === "answer") {
        const result = answerResult(m);
        if (result) finish(result);
        else toDaemon();
      } else if (m.ev === "refused" || m.ev === "link_closed") toDaemon();
    };
    if (spec.signal?.aborted) {
      onAbort();
      return;
    }
    spec.signal?.addEventListener("abort", onAbort, { once: true });
    void daemon
      .request({
        path: `/api/session/${encodeURIComponent(moved.session)}`,
        method: "GET",
        deadlineMs: spec.deadlineMs,
        signal: lookup.signal,
      })
      .then((result) => {
        if (over) return;
        const root = workspaceFromManifest(result);
        if (root === null) {
          toDaemon();
          return;
        }
        stopWaiting = service.whenLinked(() => {
          if (over) return;
          id = service.newId();
          service.listen(id, onMessage);
          service.post({
            op: "read",
            id,
            route: moved.route,
            session: moved.session,
            root,
            query: moved.query,
            ...(moved.body === undefined ? {} : { body: moved.body }),
          });
        });
      });
  });
}

/** The daemon connection with the moved routes sent to the service host. */
export function routedDaemon(daemon: DaemonLike, service: ServiceLink): DaemonLike {
  return {
    request: (spec) => {
      const moved = movedRequest(spec.method, spec.path, spec.body);
      return moved === null ? daemon.request(spec) : movedRead(daemon, service, spec, moved);
    },
    openStream: (spec) => {
      const session = spec.events ? movedStreamSession(spec.path) : null;
      return session === null
        ? daemon.openStream(spec)
        : openMovedStream(daemon, service, spec, session);
    },
  };
}

/** This host's connection to the daemon: every stream and request of this window's panes. */
const defaultDaemon = new DaemonRequests();
/** This host's link to the service host: the port main posts as `{ type: "service_link" }`. */
export const serviceLink = new ServiceLink();
/** What the pane and window links send through: the daemon, less the routes the service host
 * answers. */
const routed: DaemonLike = routedDaemon(defaultDaemon, serviceLink);

/** What the page is told when a stream ends, as `EventSource` would have ended it. A status other
 *  than 200 fails an `EventSource` for good (`readyState` CLOSED), which the client reports as
 *  `onClose`; a socket that ends without the server's `end` event, a connect that fails and an open
 *  that passes its deadline leave it reconnecting, which the client reports as `onError`. A cancel
 *  is the page's own act and is not reported. */
function endEvent(
  end: StreamEnd,
): { ev: "close" } | { ev: "error"; reason: string; timedOut?: number } | null {
  switch (end.kind) {
    case "close":
      return { ev: "close" };
    case "error":
      return { ev: "error", reason: end.reason };
    case "cancelled":
      return null;
    case "timeout":
      return {
        ev: "error",
        reason: `no response within ${end.deadlineMs} ms`,
        timedOut: end.deadlineMs,
      };
    case "failed":
      return end.status !== undefined ? { ev: "close" } : { ev: "error", reason: end.code };
  }
}

/** The pane links this host holds, by pane id: the end of each pane's channel that main posted
 * here. */
const paneLinks = new Map<number, HostPort>();
/** The window's own link, the end of its channel that main posted here (sprint 689); null until one
 * arrives. */
let windowLink: HostPort | null = null;

/** A request or stream this host cancelled, as main is told: the page's id for it and its route
 * family. */
export interface HeldRequest {
  id: string;
  family: string;
}
/** What each open link does to end everything it holds, survivors included; `heldAtStop` runs them
 * all. */
const linkStoppers = new Set<() => HeldRequest[]>();
/** Sprint 697: the host is being stopped. Aborts every request and stream every link holds, and
 * returns what it ended. */
export function heldAtStop(): HeldRequest[] {
  return [...linkStoppers].flatMap((stop) => stop());
}
/** What the host tells main on `process.parentPort`; none outside a utility process (the Node
 * tests). */
function tellMain(message: { type: "held_unheard" | "held_at_stop"; items: HeldRequest[] }): void {
  try {
    parentPort?.postMessage(message);
  } catch {
    /* the parent is gone */
  }
}

/** The daemon's answer to a fetch, as the page is told it: the status and the body as text.
 *  `TextDecoder` decodes as UTF-8 and drops a leading byte-order mark, as `Response.text()` does.
 */
const decodeBody = (body: Buffer): string => new TextDecoder().decode(body);

/** The path a `fetch` of `path` sends: the WHATWG URL parse of it against any base, which
 *  percent-encodes what a request line may not carry and resolves dot segments, as Chromium's
 *  `fetch` does for the same string. */
function requestTarget(path: string): string {
  const url = new URL(path, "http://daemon.invalid");
  return url.pathname + url.search;
}

/** The response's headers as [name, value] pairs, one per value: a header the daemon repeated stays
 *  repeated, and `Headers` joins the pairs the way `fetch`'s did. */
function headerPairs(headers: IncomingHttpHeaders): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (const [name, value] of Object.entries(headers)) {
    if (Array.isArray(value)) for (const each of value) pairs.push([name, each]);
    else if (value !== undefined) pairs.push([name, value]);
  }
  return pairs;
}

/** The body's bytes as an ArrayBuffer of exactly its length. A `Buffer` from `Buffer.concat` may be
 *  a view of a larger pooled block, and posting the view would copy the whole block, with whatever
 *  other requests left in it. */
function exactBytes(body: Buffer): ArrayBuffer {
  return body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer;
}

const FETCH_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

const FAMILIES: ReadonlySet<string> = new Set(Object.values(RequestTimedOutRouteFamily));

/** A request this link holds that a close may cancel. */
interface HeldFetch {
  abort: AbortController;
  family: string;
  survives: boolean;
}

/** What `fetchJson` told a pane that its connection to the daemon failed with: a fetch that cannot
 *  reach the server rejects with `TypeError("Failed to fetch")` in Chromium, which the page's
 *  client reports as this detail. */
const NETWORK_DETAIL = "Failed to fetch";

export function attachPane(pane: number, port: HostPort, daemon: DaemonLike = routed) {
  // A pane that is linked again (its window reloaded, or main restarted its link) replaces its old
  // link.
  const old = paneLinks.get(pane);
  if (old && old !== port) {
    try {
      old.close();
    } catch {
      /* already closed */
    }
  }
  paneLinks.set(pane, port);
  serveLink(port, daemon, () => {
    if (paneLinks.get(pane) === port) paneLinks.delete(pane);
  });
}

/** The window's own link (sprint 689): the port for requests that belong to the window and to no
 *  pane. A window has one; a link posted again (its page reloaded, or main restarted this host)
 *  replaces the old one. It is served by the same handler as a pane's link, `serveLink`, so a
 *  request or stream means the same on either. */
export function attachWindow(port: HostPort, daemon: DaemonLike = routed) {
  const old = windowLink;
  if (old && old !== port) {
    try {
      old.close();
    } catch {
      /* already closed */
    }
  }
  windowLink = port;
  serveLink(
    port,
    daemon,
    () => {
      if (windowLink === port) windowLink = null;
    },
    true,
  );
}

/** The one request-and-stream handler of this host: everything a pane's link or the window's link
 *  carries (ping, fetch, stream, stream_path, cancel). `onClosed` runs when the port closes, before
 *  the link's streams are dropped. */
function serveLink(port: HostPort, daemon: DaemonLike, onClosed: () => void, isWindow = false) {
  /** A stream this link holds open: its handle, and the envelopes read from the socket and not yet
   * posted. */
  interface OpenStream {
    handle: StreamHandle | null;
    batch: unknown[];
    scheduled: boolean;
    dropped: boolean;
  }
  /** The streams this pane holds open, by the id the page gave each. */
  const streams = new Map<string, OpenStream>();
  /** The short requests this pane holds, by id, until each is answered: what cancels each. */
  const fetches = new Map<string, HeldFetch>();
  const post = (message: unknown): void => {
    try {
      port.postMessage(message);
    } catch {
      /* the port closed */
    }
  };
  /** Ends a stream the pane no longer wants: what it had read and not posted is dropped, so a
   * cancel posts nothing. */
  const drop = (stream: OpenStream, why: string): void => {
    stream.dropped = true;
    stream.batch = [];
    stream.handle?.cancel(why);
  };
  /** One short request: sent to the daemon, answered on the port. */
  const fetchOne = (m: FetchMessage): void => {
    const { id, method, headers, body, timeoutMs, raw, family, survives } = m;
    let target: string;
    try {
      target = requestTarget(m.path);
    } catch {
      post({ id, ev: "failed", failure: "network", detail: NETWORK_DETAIL });
      return;
    }
    const abort = new AbortController();
    fetches.set(id, { abort, family, survives });
    const answer = (result: Awaited<ReturnType<DaemonLike["request"]>>): void => {
      fetches.delete(id);
      switch (result.kind) {
        case "response":
          if (raw)
            post({
              id,
              ev: "response",
              status: result.status,
              statusText: result.statusText,
              headers: headerPairs(result.headers),
              bytes: exactBytes(result.body),
            });
          else post({ id, ev: "response", status: result.status, text: decodeBody(result.body) });
          break;
        case "timeout":
          post({
            id,
            ev: "failed",
            failure: "timeout",
            detail: `timed out after ${result.deadlineMs} ms (${method} ${m.path})`,
          });
          break;
        case "cancelled":
          break; // the page asked (`{ op: "cancel" }`) and has its own answer
        case "failed":
          post({ id, ev: "failed", failure: "network", detail: NETWORK_DETAIL });
          break;
      }
    };
    daemon
      .request({
        path: target,
        method,
        headers,
        body,
        deadlineMs: timeoutMs ?? NO_DEADLINE_MS,
        signal: abort.signal,
      })
      .then(answer, () =>
        answer({ kind: "failed", code: "request threw", message: "the request threw", retries: 0 }),
      );
  };
  /** One event stream, opened as an `EventSource` opens its connection. */
  const openEvents = ({ id, path, lastEventId }: EventsMessage): void => {
    let target: string;
    try {
      target = requestTarget(path);
    } catch {
      post({ id, ev: "ended", fatal: false, reason: "the path is not a URL" });
      return;
    }
    const stream: OpenStream = { handle: null, batch: [], scheduled: false, dropped: false };
    /** Posts the events read since the last post as one message, in the order read. */
    const flush = (): void => {
      stream.scheduled = false;
      if (stream.dropped || stream.batch.length === 0) return;
      const events = stream.batch;
      stream.batch = [];
      post({ id, ev: "events", events });
    };
    streams.set(id, stream);
    stream.handle = daemon.openStream({
      path: target,
      openDeadlineMs: STREAM_OPEN_DEADLINE_MS,
      events: { lastEventId },
      handlers: {
        onOpen: () => post({ id, ev: "open" }),
        onEnvelope: () => undefined,
        onEvent: (event) => {
          stream.batch.push({ type: event.type, data: event.data, lastEventId: event.lastEventId });
          if (!stream.scheduled) {
            stream.scheduled = true;
            queueMicrotask(flush);
          }
        },
        onRetry: (ms) => {
          flush();
          if (!stream.dropped) post({ id, ev: "retry", ms });
        },
        onId: (moved) => {
          flush();
          if (!stream.dropped) post({ id, ev: "id", lastEventId: moved });
        },
        onEnd: (end) => {
          flush();
          streams.delete(id);
          const over = eventsEnd(end);
          if (over) post({ id, ...over });
        },
      },
    });
  };
  port.on("message", (ev) => {
    const m = ev.data as {
      op?: string;
      id?: unknown;
      t?: number;
      session?: unknown;
      root?: unknown;
      since?: unknown;
    } | null;
    if (!m) return;
    if (m.op === "ping") post({ ev: "pong", id: m.id, t: m.t, pid: process.pid });
    else if (m.op === "fetch") {
      const request = fetchMessage(m);
      if (request && !fetches.has(request.id)) fetchOne(request);
    } else if (m.op === "stream" || m.op === "stream_path") {
      const by = m.op === "stream" ? m.session : m.root;
      if (
        typeof m.id !== "string" ||
        typeof by !== "string" ||
        by === "" ||
        !Number.isSafeInteger(m.since) ||
        streams.has(m.id)
      )
        return;
      const id = m.id;
      const since = m.since as number;
      const stream: OpenStream = { handle: null, batch: [], scheduled: false, dropped: false };
      /** Posts the envelopes read since the last post as one message, in the order read. */
      const flush = (): void => {
        stream.scheduled = false;
        if (stream.dropped || stream.batch.length === 0) return;
        const envelopes = stream.batch;
        stream.batch = [];
        post({ id, ev: "envelopes", envelopes });
      };
      streams.set(id, stream);
      stream.handle = daemon.openStream({
        path: m.op === "stream" ? sessionEventsPath(by, since) : recordEventsPath(by, since),
        openDeadlineMs: STREAM_OPEN_DEADLINE_MS,
        handlers: {
          onOpen: () => post({ id, ev: "open" }),
          // One socket read parses into many frames, each handed here in turn, inside one `data`
          // callback. The microtask runs when that callback returns, so the frames of one read go
          // out as one message: the page takes in a read's worth of envelopes per task, as
          // `EventSource` does, where a message each costs the page a task each.
          onEnvelope: (envelope) => {
            stream.batch.push(envelope);
            if (!stream.scheduled) {
              stream.scheduled = true;
              queueMicrotask(flush);
            }
          },
          onEnd: (end) => {
            flush();
            streams.delete(id);
            const event = endEvent(end);
            if (event) post({ id, ...event });
          },
        },
      });
    } else if (m.op === "events") {
      const event = eventsMessage(m);
      if (event && !streams.has(event.id)) openEvents(event);
    } else if (m.op === "cancel" && typeof m.id === "string") {
      const stream = streams.get(m.id);
      streams.delete(m.id);
      if (stream) drop(stream, "cancelled by its pane");
      const request = fetches.get(m.id);
      if (request) request.abort.abort(new Cancelled("cancelled by its caller"));
    } else if (m.op === "close") {
      // The pane is closing and will end its side once it has been told what was cancelled (sprint
      // 692).
      post({ ev: "closed", cancelled: cancelHeld(false, "the pane closed") });
    }
  });
  /** Aborts what this link holds that a close cancels: every stream, and every request that does
   *  not survive (all of them when `everything`). Returns what it ended, for the page to write. */
  function cancelHeld(everything: boolean, why: string): Array<{ id: string; family: string }> {
    const cancelled: Array<{ id: string; family: string }> = [];
    for (const [id, held] of [...fetches]) {
      if (held.survives && !everything) continue;
      fetches.delete(id);
      held.abort.abort(new Cancelled(why));
      cancelled.push({ id, family: held.family });
    }
    for (const [id, stream] of [...streams]) {
      streams.delete(id);
      drop(stream, why);
      cancelled.push({ id, family: RequestTimedOutRouteFamily.STREAM });
    }
    return cancelled;
  }
  const stopper = (): HeldRequest[] => cancelHeld(true, "the window host stopped");
  linkStoppers.add(stopper);
  // The port's `close` event is the host's only signal that the pane's side is gone (prototype
  // section 3). A close with no `close` handshake leaves nobody to hear what it cancels, so main is
  // told (sprint 697): it writes the tag if the window closed.
  port.on("close", () => {
    onClosed();
    linkStoppers.delete(stopper);
    const items = cancelHeld(isWindow, isWindow ? "the window closed" : "the pane's port closed");
    if (items.length > 0) tellMain({ type: "held_unheard", items });
  });
  port.start();
}

/** What the page is told when an event stream ends. An `EventSource` fails for good on an answer
 *  other than 200 or one that is not `text/event-stream` (readyState CLOSED, no reconnect), which
 *  is `fatal`; a socket that closes, a connect that fails and an open past its deadline leave it
 *  reconnecting. A cancel is the page's own act and is not reported. */
function eventsEnd(
  end: StreamEnd,
): { ev: "ended"; fatal: boolean; reason: string; timedOut?: number } | null {
  switch (end.kind) {
    case "cancelled":
      return null;
    case "close":
      return { ev: "ended", fatal: false, reason: "closed" };
    case "error":
      return { ev: "ended", fatal: false, reason: end.reason };
    case "timeout":
      return {
        ev: "ended",
        fatal: false,
        reason: `no response within ${end.deadlineMs} ms`,
        timedOut: end.deadlineMs,
      };
    case "failed":
      return { ev: "ended", fatal: end.status !== undefined, reason: end.message };
  }
}

/** A well-formed `events` message, or null: a string id, a path that is a path, a last event ID
 *  that is a string a header can carry (one it cannot is not sent, as the page sends none). */
interface EventsMessage {
  id: string;
  path: string;
  lastEventId: string;
}
function eventsMessage(m: Record<string, unknown>): EventsMessage | null {
  const { id, path, lastEventId } = m;
  if (typeof id !== "string" || typeof path !== "string" || !path.startsWith("/")) return null;
  if (lastEventId !== undefined && typeof lastEventId !== "string") return null;
  const carried =
    typeof lastEventId === "string" && /^[\t\x20-\x7e\x80-\xff]*$/.test(lastEventId)
      ? lastEventId
      : "";
  return { id, path, lastEventId: carried };
}

/** Header names are RFC 9110 tokens and values carry no control character other than a tab:
 *  `http.request` throws on anything else, and a throw inside the host's queue would end the host.
 */
function wellFormedHeaders(headers: unknown): headers is Record<string, string> {
  if (typeof headers !== "object" || headers === null || Array.isArray(headers)) return false;
  return Object.entries(headers).every(
    ([name, value]) =>
      /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) &&
      typeof value === "string" &&
      /^[\t\x20-\x7e\x80-\xff]*$/.test(value),
  );
}

/** A well-formed `fetch` message, or null. The page is the host's only peer on this port and any
 *  script in it can post here, so each field is checked: a method `fetchJson` can name, a path that
 *  is a path, header values that are strings, a body that is a string, a deadline that is a
 *  positive finite number. */
interface FetchMessage {
  id: string;
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string | undefined;
  timeoutMs: number | undefined;
  raw: boolean;
  family: string;
  survives: boolean;
}
function fetchMessage(m: Record<string, unknown>): FetchMessage | null {
  const { id, method, path, headers, body, timeoutMs, raw, family, survives } = m;
  if (raw !== undefined && typeof raw !== "boolean") return null;
  if (typeof family !== "string" || !FAMILIES.has(family) || typeof survives !== "boolean")
    return null;
  if (
    typeof id !== "string" ||
    typeof method !== "string" ||
    !FETCH_METHODS.has(method) ||
    typeof path !== "string" ||
    !path.startsWith("/")
  )
    return null;
  if (headers !== undefined && !wellFormedHeaders(headers)) return null;
  if (body !== undefined && typeof body !== "string") return null;
  if (
    timeoutMs !== undefined &&
    !(typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0)
  )
    return null;
  return {
    id,
    method,
    path,
    headers: headers ?? {},
    body,
    timeoutMs,
    raw: raw === true,
    family,
    survives,
  };
}

/** What main posts on the parent port: a pane's, the window's or the service host's link (each with
 * its port), or the order to release. */
function onParentMessage(ev: { data: unknown; ports: HostPort[] }): void {
  const m = ev.data as { type?: string; pane?: number; window?: number } | null;
  if (!m) return;
  if (m.type === "release") {
    tellMain({ type: "held_at_stop", items: heldAtStop() });
    return;
  }
  const port = ev.ports[0] as HostPort | undefined;
  if (port === undefined) return;
  if (m.type === "pane" && typeof m.pane === "number") attachPane(m.pane, port);
  else if (m.type === "window" && typeof m.window === "number") attachWindow(port);
  else if (m.type === "service_link") serviceLink.attach(port);
}

if (parentPort) {
  parentPort.on("message", onParentMessage);
  parentPort.postMessage({ type: "ready", pid: process.pid });
}
