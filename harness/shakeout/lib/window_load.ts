// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The drivers the connection-load gates share (connection-architecture refactor, stage 1): card
// 657's harness/shakeout/connection_budget.ts (one window) and card 664's
// harness/shakeout/four_windows_load.ts (several windows). Moved out of connection_budget.ts
// without change to what they do; each now takes the window it acts on, and the bookkeeping (what
// the network did, which steps held) is an object the gate owns, so a gate with four windows keeps
// one record of all of them.
//
// What it drives, per window: session panes whose turns stream (STREAM_COMMAND prints a line every
// 0.2 s for five minutes), the editor in one pane on a workspace of its own, and in that editor
// what a person does: list the tree, open a file, type and save it, open and scroll a 100,000-line
// file, read a lines page and a bytes page of large files, let the file watch fire, and search the
// workspace.
//
// How it reads the requests (sprint 695). Two places, one list. (1) The page's network:
// Playwright's request, response, finished and failed events for the window. They fire in the
// renderer, before Chromium's per-origin queue, so a request held in the queue is a request with no
// response; they still carry the page itself, its `/assets/` chunks and a `fetch` the gate makes in
// the page. (2) The client boundary (`Network.watchClient`): since cards 681 to 691 every request
// and stream the window makes runs in its window host, so Chromium sees none of them. The tracker
// reads them where the page hands them over, whatever process then runs them: the methods on
// ElectronSubstrateClient's prototype (`fetchJson`, `streamRecord`, `streamRecordByPath`, every
// pane's client shares them) and the window link's port (`windowFetch` and `openWindowEvents` of
// web/transport/window_link.ts, whose only exit is `port.postMessage` and whose only entry is the
// port's messages). Each lands in the same `Tracked` list, with its sender (`page`, `pane N`,
// `window`), method, path, send time, first answer and settle time.
//
// The window link's queue (sprint 707). A request the page makes before the window's port arrives
// waits in web/transport/window_link.ts's queue, and the port's `postMessage`, where the tracker
// reads the others, has not run for it. The page's module puts its observer on
// `window.__windowLinkObserver` (card 692); the tracker wraps its two methods, so a queued request
// is in the list from the call (`queued` true, its age counted from the call, as its deadline is)
// and says how it left: sent on the port, timed out or aborted.
//
// What fails a gate (sprint 707). `reportTracker` waits, as long as a step waits for a read
// (READ_BOUND), for every request still without an answer to answer; one that has none then is a
// held request, and the gate fails on a step that names it. A request is not held while it is in
// flight at the last step, so the wait ends the moment the list is empty. A turn's POST is the one
// exclusion (see `Network.unanswered`).
//
// How a gate stubs or waits for a request (sprint 704). Playwright's `win.route`, `waitForRequest`
// and `page.on("request")` act on the page's network, which has carried none of the window's
// requests since cards 681 to 691: a route never fires and a wait never resolves. The daemon relay
// (`watchDaemon`, sprint 697) sits where the requests now run, in front of the daemon's socket, so
// a gate does there what it did on the page: `stub` answers a method and path with a given status
// and body, rewrites the daemon's answer, holds it, or passes the request on; `waitFor` resolves
// when a matching request has been sent or answered. `GATE_PLANT_NO_STUB=<gate>` removes a gate's
// stubs and waits, to show the gate fails on the step they serve.

import { spawnSync } from "node:child_process";
import { STATUS_CODES } from "node:http";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import * as net from "node:net";
import { join } from "node:path";
import type { ElectronApplication, Page, Request } from "playwright";
import { PaneDrawnConnection, type Signal } from "../../../web/vocabulary/signals.gen";
import { POOL_STATS_DIR_ENV } from "../../../electron/window_host/requests";
import { daemonAt, daemonOf } from "../../library/daemon_client";
import { backendPids } from "../../library/process_lookup";
import { bigWorkspace } from "../../library/code_fixture_workspace";
import { scratchDir } from "../../library/scratch_folders";
import type { Launch } from "../../library/launch";

export const READ_BOUND = 5_000;
export const WATCH_BOUND = 2_000;
export const REPLY_BOUND = 10_000;
export const ATTACH_BOUND = 10_000;
export const QUIT_BOUND = 3_000;
export const POLL_MS = 50;
export const STREAM_LINES = 1_500;
// One line every 0.2 s for 5 minutes: the turn is still running when the last step ends.
export const STREAM_COMMAND = `i=0; while [ $i -lt ${STREAM_LINES} ]; do i=$((i+1)); echo "budget tick $i abcdefghijklmnopqrstuvwxyz"; sleep 0.2; done`;
export const BIG_TEXT_LINES = 100_000;
export const BIG_BIN_BYTES = 3 * 1024 * 1024;
export const BIG_TEXT_LAST = `line ${String(BIG_TEXT_LINES).padStart(7, "0")}`;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// ── what the network did
// ──────────────────────────────────────────────────────────────────────────

/** One request a window made. `streamsInWindow` and `streamsTotal` are the streams open when it was
 * sent. */
export interface Tracked {
  win: number;
  method: string;
  path: string;
  type: string;
  t0: number;
  tResponse: number | null;
  tEnd: number | null;
  streamsInWindow: number;
  streamsTotal: number;
  /** Who sent it: `page` (Chromium's network), `pane N` (the pane's client) or `window` (the window
   * link). */
  sender: string;
  /** Where it was read: Chromium's network, the pane client's methods, or the window link's port.
   */
  via: "network" | "client" | "window-link";
  /** How it ended, when the client boundary says (`ok`, `http_error:404`, `timeout:0`, `cancelled`,
   * `port closed`, ...). */
  outcome?: string;
  /** The page document that sent it; a reload ends the old document's entries. */
  doc?: string;
  /** True from the call while the request waits in the window link's queue for the window's port
   * (sprint 707); false once it left. */
  queued?: boolean;
}

/** A request the deadline ended: the pane client's typed `timeout`, the window link's `failed` with
 *  the host's `timeout`, a queued request or stream open whose deadline passed first (`timeout`). A
 *  cancel, a closed port and a refused answer are not this. */
export const timedOut = (entry: Tracked): boolean =>
  entry.tEnd !== null && /^(timeout|failed:timeout)/.test(entry.outcome ?? "");

/** One request as a gate's failure lists it: what it is, how long it has waited (or waited before
 * its deadline ended it), who sent it. A held turn POST is named as held. */
export function pendingLine(entry: Tracked, now = Date.now()): string {
  const held = isTurnPost(entry);
  const state = timedOut(entry)
    ? `timed out after ${(entry.tEnd ?? now) - entry.t0} ms`
    : `${held ? "held" : "pending"} ${now - entry.t0} ms`;
  return `${held ? "HELD " : ""}${entry.method} ${entry.path} (${entry.type}), ${state} [${entry.sender}${entry.queued ? ", still queued: the window's port has not arrived" : ""}]`;
}

const isStream = (entry: Tracked) => entry.type === "eventsource";
export const isTurnPost = (entry: { method: string; path: string }) =>
  entry.method === "POST" && /^\/api\/session\/[^/?]+\/turn$/.test(entry.path);

export class Network {
  readonly tracked: Tracked[] = [];
  readonly peakByWindow = new Map<number, number>();
  peakTotal = 0;
  private readonly closed = new Set<number>();

  /** Streams that have answered and not ended, in one window or in all windows still open. */
  streamsOpen(win?: number): Tracked[] {
    return this.tracked.filter(
      (entry) =>
        isStream(entry) &&
        entry.tResponse !== null &&
        entry.tEnd === null &&
        !this.closed.has(entry.win) &&
        (win === undefined || entry.win === win),
    );
  }

  /** Requests sent with no response yet, in one window or in all windows still open. */
  pendingNow(win?: number): Tracked[] {
    return this.tracked.filter(
      (entry) =>
        entry.tResponse === null &&
        entry.tEnd === null &&
        !this.closed.has(entry.win) &&
        (win === undefined || entry.win === win),
    );
  }

  /** The turn POSTs the window sent that the daemon has not answered: `POST /api/session/<id>/turn`
   *  is answered when the turn parks (server.py turn_sync), so each running turn the window started
   *  holds a connection beside its stream, and a message queued behind it holds another (inventory
   *  row C17). */
  heldTurns(win?: number): Tracked[] {
    return this.pendingNow(win).filter(isTurnPost);
  }

  /** The requests a gate may not leave without an answer: every request sent with no answer, in a
   *  window still open, except a turn's POST. A turn's POST is answered when the turn parks
   *  (server.py `turn_sync`), and every gate's scripted turn runs five minutes (STREAM_COMMAND), so
   *  it is open at the gate's end by design; it is counted and named as held (`heldTurns`) and a
   *  hung one is a turn the daemon never parked, which the gate's own steps (the turn's envelopes)
   *  judge. Nothing else is left out: a stream whose open has no answer never opened, and a request
   *  waiting in the window link's queue is one the port never took. */
  unanswered(): Tracked[] {
    return this.pendingNow().filter((entry) => !isTurnPost(entry));
  }

  /** The requests the deadline ended, in any window: a request that waited its whole deadline (30 s
   *  for a short route) is held by any reading, and a gate that ends after it would not see it
   *  pending. A gate that sets a deadline on purpose names those requests in `reportTracker`'s
   *  `expected`. */
  timedOut(): Tracked[] {
    return this.tracked.filter(timedOut);
  }

  /** A closed window's page takes its requests with it, with no event; its entries leave the open
   * counts. */
  markClosed(win: number): void {
    this.closed.add(win);
  }

  watch(page: Page, origin: string, win: number): void {
    const byRequest = new Map<Request, Tracked>();
    page.on("request", (request) => {
      const url = request.url();
      // The API, the page's chunks (`/assets/`, a grammar the editor loads on a file's first open)
      // and the page itself (`/`) share Chromium's pool with the streams (inventory rows P01, P02,
      // M02).
      if (!(
        url.startsWith(`${origin}/api/`) ||
        url.startsWith(`${origin}/assets/`) ||
        url === `${origin}/` ||
        url.startsWith(`${origin}/?`)
      ))
        return;
      const entry: Tracked = {
        win,
        method: request.method(),
        path: url.slice(origin.length),
        type: request.resourceType(),
        t0: Date.now(),
        tResponse: null,
        tEnd: null,
        streamsInWindow: this.streamsOpen(win).length,
        streamsTotal: this.streamsOpen().length,
        sender: "page",
        via: "network",
      };
      byRequest.set(request, entry);
      this.tracked.push(entry);
    });
    page.on("response", (response) => {
      const entry = byRequest.get(response.request());
      if (!entry) return;
      entry.tResponse = Date.now();
      this.peakTotal = Math.max(this.peakTotal, this.streamsOpen().length);
      this.peakByWindow.set(
        win,
        Math.max(this.peakByWindow.get(win) ?? 0, this.streamsOpen(win).length),
      );
    });
    const ended = (request: Request) => {
      const entry = byRequest.get(request);
      if (entry && entry.tEnd === null) entry.tEnd = Date.now();
    };
    page.on("requestfinished", ended);
    page.on("requestfailed", ended);
  }

  private readonly clientPages = new Set<Page>();
  private readonly byKey = new Map<string, Tracked>();
  private readonly docOf = new Map<number, string>();
  /** What the tracker has seen of each window's client boundary: the pane clients' methods wrapped,
   * the window link's port met. */
  private readonly boundary = new Map<
    number,
    { wrapped: boolean; hooked: boolean; windowPortAt: number | null; records: number }
  >();

  /** Reads the window's requests at the client boundary (see this file's header), into `tracked`.
   *  Installed in the current document and in every later one (a reload). A call the document made
   *  before this ran is not seen: the page's boot loaders in the first window, which the gates that
   *  time them read from the controller's own signals instead. */
  async watchClient(page: Page, win: number): Promise<void> {
    if (this.clientPages.has(page)) return;
    this.clientPages.add(page);
    this.boundary.set(win, { wrapped: false, hooked: false, windowPortAt: null, records: 0 });
    await page.exposeFunction("__trackNote", (rec: TrackRec) => {
      this.take(win, rec);
    });
    await page.addInitScript(TRACKER_SCRIPT);
    // The document that is already up runs it now; one still loading runs it through the init
    // script.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await page.evaluate(TRACKER_SCRIPT);
        break;
      } catch {
        await sleep(100);
      }
    }
  }

  /** The tracker's own state for window `win`: whether the pane clients' methods are wrapped and
   * the window link's port has been met. */
  describeBoundary(win: number): string {
    const seen = this.boundary.get(win);
    if (!seen) return `w${win}: the client boundary is not watched`;
    return `w${win}: pane clients ${seen.wrapped ? "wrapped" : "NOT wrapped"}; window link queue ${seen.hooked ? "hooked" : "NOT hooked"}; window link ${seen.windowPortAt === null ? "no request seen yet" : `first request +${seen.windowPortAt - this.firstSeen(win)} ms`}; ${seen.records} records, ${this.tracked.filter((entry) => entry.win === win && entry.via !== "network").length} requests read at the boundary`;
  }

  /** True when the pane clients are wrapped in window `win`: a gate that drives panes with it
   * unwrapped is reading nothing of them. */
  clientWrapped(win: number): boolean {
    return this.boundary.get(win)?.wrapped === true;
  }

  /** True when the window link's queue observer is wrapped in window `win`: a request that waits
   * for the window's port is read only then. */
  queueHooked(win: number): boolean {
    return this.boundary.get(win)?.hooked === true;
  }

  /** True when `watchClient` was called for window `win`. The window's watch streams run on the
   *  window link, which Chromium's network does not carry; a step that waits for one reads nothing
   *  unless the client boundary is watched (sprint 705). */
  clientWatched(win: number): boolean {
    return this.boundary.has(win);
  }

  private firstSeen(win: number): number {
    return this.tracked.find((entry) => entry.win === win && entry.via !== "network")?.t0 ?? 0;
  }

  private take(win: number, rec: TrackRec): void {
    const seen = this.boundary.get(win);
    if (seen) seen.records++;
    if (rec.ev === "doc") {
      this.newDocument(win, rec);
      return;
    }
    if (rec.ev === "wrapped") {
      if (seen) seen.wrapped = true;
      return;
    }
    if (rec.ev === "hooked") {
      if (seen) seen.hooked = true;
      return;
    }
    if (rec.ev === "left") {
      const queued = this.byKey.get(`${win}|${rec.doc}|${rec.id}`);
      if (queued) queued.queued = false;
      return;
    }
    if (rec.ev === "sent") {
      this.sent(win, rec);
      return;
    }
    this.update(win, rec);
  }

  /** An answer or an end for a request the tracker saw sent. */
  private update(win: number, rec: TrackRec): void {
    const entry = this.byKey.get(`${win}|${rec.doc}|${rec.id}`);
    if (!entry) return;
    if (rec.ev !== "ended") this.answered(win, entry, rec);
    if (rec.ev !== "answered" && entry.tEnd === null) {
      entry.tEnd = rec.t;
      entry.outcome = rec.how ?? entry.outcome;
    }
  }

  /** A reload ends the old document's requests: the page took them with it, with no event. */
  private newDocument(win: number, rec: TrackRec): void {
    this.docOf.set(win, rec.doc);
    for (const entry of this.tracked) {
      if (
        entry.win === win &&
        entry.via !== "network" &&
        entry.doc !== rec.doc &&
        entry.tEnd === null
      ) {
        entry.tEnd = rec.t;
        entry.outcome ??= "document replaced";
      }
    }
  }

  private sent(win: number, rec: TrackRec): void {
    const seen = this.boundary.get(win);
    if (seen && rec.via === "window-link" && seen.windowPortAt === null) seen.windowPortAt = rec.t;
    const entry: Tracked = {
      win,
      method: rec.method ?? "GET",
      path: rec.path ?? "",
      type: rec.kind === "stream" ? "eventsource" : "fetch",
      t0: rec.t,
      tResponse: null,
      tEnd: null,
      streamsInWindow: this.streamsOpen(win).length,
      streamsTotal: this.streamsOpen().length,
      sender: rec.sender ?? "?",
      via: rec.via ?? "client",
      doc: rec.doc,
      queued: rec.queued === true,
    };
    this.byKey.set(`${win}|${rec.doc}|${rec.id}`, entry);
    this.tracked.push(entry);
  }

  private answered(win: number, entry: Tracked, rec: TrackRec): void {
    entry.tResponse ??= rec.t;
    this.peakTotal = Math.max(this.peakTotal, this.streamsOpen().length);
    this.peakByWindow.set(
      win,
      Math.max(this.peakByWindow.get(win) ?? 0, this.streamsOpen(win).length),
    );
  }
}

/** What the page's tracker reports (TRACKER_SCRIPT). */
interface TrackRec {
  ev: "doc" | "wrapped" | "hooked" | "sent" | "left" | "answered" | "ended" | "settled";
  doc: string;
  t: number;
  id?: string;
  kind?: "fetch" | "stream";
  sender?: string;
  via?: "client" | "window-link";
  method?: string;
  path?: string;
  how?: string;
  queued?: boolean;
}

/** The page's end of the tracker. Runs in the page's main world, before the page's own scripts when
 *  installed as an init script and at once in a document that is already up; the second run in one
 *  document does nothing.
 *
 *  Pane clients: every pane's `ElectronSubstrateClient` shares one prototype, reached through
 *  `window.__vm.get(1).client` (a setter on `window.__vm` catches the registry the moment
 *  web/reveal.ts assigns it, which is before pane 1's loaders run). `fetchJson` is wrapped to
 *  report the call and its settle; `streamRecord` and `streamRecordByPath` to report the call, the
 *  handler's `onOpen` (the first answer), and `onClose`, `onError` or the unsubscribe (the end).
 *  The wrappers call the original with the same arguments and return what it returns; the handlers
 *  object passed on forwards to the caller's own.
 *
 *  The window link (web/transport/window_link.ts): `windowFetch` and `openWindowEvents` are module
 *  exports the page's bundle binds, so no code outside the bundle can wrap them; their only exit is
 *  `port.postMessage` of `{ op, id }` with an id of `w<n>` or `e<n>` (a pane client's ids start `f`
 *  and `s`), and their only entry is the port's `message` events.
 *  `MessagePort.prototype.postMessage` is wrapped to report such a message and to attach a listener
 *  to the port it was posted on, which reports the host's answers and the port's close.
 *
 *  The window link's queue (sprint 707): before the port arrives the module queues a request and
 *  calls `windowLinkObserver.queued`; the module puts that object on `window.__windowLinkObserver`
 *  when it loads, and calls its two methods through the object, so wrapping them there sees every
 *  call. The queued request is reported as sent at the call (`queued`), `dequeued(id, "sent")`
 *  reports it left (`left`; the port's `postMessage` that follows is not reported again), and
 *  `"timeout"` and `"aborted"` end it. */
const TRACKER_SCRIPT = `(function () {
  if (window.__loadTracker) return "already";
  var tk = window.__loadTracker = { doc: String(Math.round(performance.timeOrigin)), buf: [], seq: 0, open: {}, ports: [], known: {} };
  function flush() {
    var f = window.__trackNote;
    if (typeof f !== "function") return;
    while (tk.buf.length) { var r = tk.buf.shift(); try { f(r); } catch (e) { tk.buf.unshift(r); return; } }
  }
  function emit(rec) { rec.doc = tk.doc; rec.t = Date.now(); tk.buf.push(rec); flush(); }
  setInterval(flush, 100);
  emit({ ev: "doc" });

  function nid() { return "c" + (++tk.seq); }

  function wrapProto(registry) {
    var controller = registry && typeof registry.get === "function" ? registry.get(1) : null;
    var client = controller && controller.client;
    if (!client) return;
    var proto = Object.getPrototypeOf(client);
    if (proto.__loadTracked) return;
    proto.__loadTracked = true;
    var fetchJson = proto.fetchJson;
    proto.fetchJson = function (path, opts) {
      var id = nid();
      emit({ ev: "sent", id: id, kind: "fetch", via: "client", sender: "pane " + this.paneId, method: (opts && opts.method) || "GET", path: String(path) });
      var result = fetchJson.call(this, path, opts);
      result.then(
        function (r) { emit({ ev: "settled", id: id, how: r && r.ok ? "ok" : (r ? r.failureClass + ":" + r.status : "?") }); },
        function () { emit({ ev: "settled", id: id, how: "rejected" }); });
      return result;
    };
    function wrapStream(name, pathOf) {
      var original = proto[name];
      proto[name] = function (key, since, handlers) {
        var id = nid();
        emit({ ev: "sent", id: id, kind: "stream", via: "client", sender: "pane " + this.paneId, method: "GET", path: pathOf(key, since) });
        var forward = {
          onEnvelope: function (env) { return handlers.onEnvelope(env); },
          onOpen: function () { emit({ ev: "answered", id: id }); if (handlers.onOpen) handlers.onOpen(); },
          onClose: function () { emit({ ev: "ended", id: id, how: "close" }); if (handlers.onClose) handlers.onClose(); },
          onError: function (e) { emit({ ev: "ended", id: id, how: "error" }); if (handlers.onError) handlers.onError(e); }
        };
        var unsubscribe = original.call(this, key, since, forward);
        return function () { emit({ ev: "ended", id: id, how: "unsubscribed" }); return unsubscribe(); };
      };
    }
    wrapStream("streamRecord", function (session, since) { return "/api/session/" + encodeURIComponent(session) + "/events?since_seq=" + since; });
    wrapStream("streamRecordByPath", function (root, since) { return "/api/records/by-path/events?path=" + encodeURIComponent(root) + "&since_seq=" + since; });
    emit({ ev: "wrapped" });
  }
  if (window.__vm) wrapProto(window.__vm);
  else {
    var held;
    Object.defineProperty(window, "__vm", {
      configurable: true, enumerable: true,
      get: function () { return held; },
      set: function (value) {
        Object.defineProperty(window, "__vm", { value: value, writable: true, configurable: true, enumerable: true });
        try { wrapProto(value); } catch (e) { /* the gate reports an unwrapped boundary */ }
      }
    });
  }

  function hookQueue(observer) {
    if (!observer || observer.__loadTracked) return;
    observer.__loadTracked = true;
    var queued = observer.queued, dequeued = observer.dequeued;
    observer.queued = function (id, op, method, path) {
      tk.known[id] = 1;
      emit({ ev: "sent", id: id, kind: op === "events" ? "stream" : "fetch", via: "window-link", sender: "window", method: method, path: path, queued: true });
      return queued.apply(this, arguments);
    };
    observer.dequeued = function (id, how) {
      if (how === "sent") emit({ ev: "left", id: id });
      else emit({ ev: "ended", id: id, how: how });
      return dequeued.apply(this, arguments);
    };
    emit({ ev: "hooked" });
  }
  if (window.__windowLinkObserver) hookQueue(window.__windowLinkObserver);
  else {
    Object.defineProperty(window, "__windowLinkObserver", {
      configurable: true, enumerable: true,
      get: function () { return undefined; },
      set: function (value) {
        Object.defineProperty(window, "__windowLinkObserver", { value: value, writable: true, configurable: true, enumerable: true });
        try { hookQueue(value); } catch (e) { /* the gate reports an unhooked queue */ }
      }
    });
  }

  var LINK_ID = /^[we]\\d+$/;
  function incoming(m) {
    if (!m || typeof m.id !== "string" || !LINK_ID.test(m.id)) return;
    if (m.ev === "response") { delete tk.open[m.id]; emit({ ev: "settled", id: m.id, how: "status " + m.status }); }
    else if (m.ev === "failed") { delete tk.open[m.id]; emit({ ev: "settled", id: m.id, how: "failed:" + String(m.failure) }); }
    else if (m.ev === "open") emit({ ev: "answered", id: m.id });
    else if (m.ev === "ended") { delete tk.open[m.id]; emit({ ev: "ended", id: m.id, how: typeof m.timedOut === "number" ? "timeout" : (m.fatal === true ? "fatal" : "cut") }); }
  }
  function attach(port) {
    if (tk.ports.indexOf(port) >= 0) return;
    tk.ports.push(port);
    port.addEventListener("message", function (ev) { try { incoming(ev.data); } catch (e) { /* observing only */ } });
    port.addEventListener("close", function () {
      Object.keys(tk.open).forEach(function (id) { delete tk.open[id]; emit({ ev: "ended", id: id, how: "port closed" }); });
    });
  }
  function outgoing(port, m) {
    attach(port);
    // A request the queue held was reported at the call; the message that goes out when the port arrives is the same request.
    if (m.op === "fetch") { tk.open[m.id] = 1; if (!tk.known[m.id]) emit({ ev: "sent", id: m.id, kind: "fetch", via: "window-link", sender: "window", method: m.method, path: m.path }); }
    else if (m.op === "events") { tk.open[m.id] = 1; if (!tk.known[m.id]) emit({ ev: "sent", id: m.id, kind: "stream", via: "window-link", sender: "window", method: "GET", path: m.path }); }
    else if (m.op === "cancel") { delete tk.open[m.id]; emit({ ev: "ended", id: m.id, how: "cancelled" }); }
  }
  var post = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function (message) {
    try { if (message && typeof message === "object" && typeof message.id === "string" && LINK_ID.test(message.id)) outgoing(this, message); } catch (e) { /* observing only */ }
    return post.apply(this, arguments);
  };
  return "installed";
})()`;

/** Chromium's connections to the daemon, read from the operating system: the client ends of
 *  established TCP connections to `port`, minus the gate's own process (its POST /turn calls hold
 *  connections too). */
export function chromiumConnections(port: string): number {
  const out =
    spawnSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:ESTABLISHED", "-Fpn"], { encoding: "utf8" })
      .stdout || "";
  let pid = 0;
  let count = 0;
  for (const line of out.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    else if (line.startsWith("n") && line.endsWith(`->127.0.0.1:${port}`) && pid !== process.pid)
      count++;
  }
  return count;
}

// ── steps and their verdicts
// ──────────────────────────────────────────────────────────────────────

export interface Verdict {
  name: string;
  bound: number;
  ms: number;
  ok: boolean;
  why: string;
  streams: string;
  pending?: string[];
}

export class Steps {
  readonly verdicts: Verdict[] = [];
  /** `probe`: a line recorded at the start of each step (a gate that reports the streams open
   *  then). `onMiss`: the requests waiting when a step misses, read then, since a later step may
   *  leave the pane and end them. */
  constructor(
    private readonly probe: () => string = () => "",
    private readonly onMiss: () => string[] = () => [],
  ) {}

  /** One named step with a bound. Returns whether it held; a miss is recorded, never thrown, so the
   *  steps that do not depend on it still run and the report holds every miss. */
  async step(name: string, bound: number, fn: () => Promise<void>): Promise<boolean> {
    const started = Date.now();
    const streams = this.probe();
    try {
      await fn();
      this.verdicts.push({ name, bound, ms: Date.now() - started, ok: true, why: "", streams });
      return true;
    } catch (err) {
      this.verdicts.push({
        name,
        bound,
        ms: Date.now() - started,
        ok: false,
        why: (err as Error).message.split("\n")[0],
        streams,
        pending: this.onMiss(),
      });
      return false;
    }
  }
}

/** Polls `read` every 50 ms until `ok` holds or `bound` ms pass; throws naming what was last read.
 */
export async function until<T>(
  what: string,
  bound: number,
  read: () => Promise<T>,
  ok: (value: T) => boolean,
): Promise<T> {
  const deadline = Date.now() + bound;
  let value = await read();
  while (!ok(value)) {
    if (Date.now() >= deadline)
      throw new Error(`${what}; last read ${JSON.stringify(value)?.slice(0, 160)}`);
    await sleep(POLL_MS);
    value = await read();
  }
  return value;
}

// ── reading and driving a window
// ──────────────────────────────────────────────────────────────────

export interface PaneState {
  sessionId: string | null;
  connection: string;
  parkReason: string | null;
  workspacePath: string | null;
  envelopes: number;
}

export const paneState = (win: Page, pane: number) =>
  win.evaluate<PaneState | null>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return null;
  var s = c.snapshot();
  return { sessionId: s.sessionId, connection: s.connection, parkReason: s.parkReason, workspacePath: s.workspacePath, envelopes: s.rawEnvelopes.length };
})()`);

/** Starts the attach and returns: the controller's own requests may queue, so the page's promise is
 * not awaited. */
export async function startAttach(win: Page, pane: number, sessionId: string): Promise<void> {
  await win.evaluate(`(function () {
    var vm = window.__vm;
    var c = vm.get(${pane}) || vm.spawn(${pane});
    c.attachExisting(${JSON.stringify(sessionId)});
    return null;
  })()`);
}

export const paneCount = (win: Page) =>
  win.evaluate<number>("document.querySelectorAll('[data-pane]').length");

export async function splitPane(win: Page, count: number): Promise<void> {
  await win.keyboard.press(count % 2 === 0 ? "Meta+d" : "Meta+Shift+d");
  await until(
    `${count} panes drawn`,
    10_000,
    () => paneCount(win),
    (shown) => shown === count,
  );
}

/** Splits the largest pane (the newest of equal ones) along its longer side, so `count` panes share
 *  the window evenly. `splitPane` halves whichever pane has the focus, which in a gate is the pane
 *  it made last: the eighth pane of a 1512 x 945 window is then 94 x 109 px, narrower than the
 *  pane's own 22 px side padding and the bar's 16 px, so its input bar is 0 px wide and a person
 *  could not type in it either (sprint 700). A gate that sends a message from each of eight panes
 *  splits this way. The pane is focused by the click event its own handler takes, so no point is
 *  hit-tested over a picker. */
export async function splitLargest(win: Page, count: number): Promise<void> {
  const wide = await win.evaluate<boolean>(`(function () {
    var best = null;
    Array.prototype.forEach.call(document.querySelectorAll('[data-pane]'), function (e) {
      var r = e.getBoundingClientRect(), area = r.width * r.height, id = Number(e.getAttribute('data-pane'));
      if (!best || area > best.area + 1 || (Math.abs(area - best.area) <= 1 && id > best.id)) best = { e: e, area: area, id: id, wide: r.width >= r.height };
    });
    best.e.click();
    return best.wide;
  })()`);
  await win.keyboard.press(wide ? "Meta+d" : "Meta+Shift+d");
  await until(
    `${count} panes drawn`,
    10_000,
    () => paneCount(win),
    (shown) => shown === count,
  );
}

export async function focusPane(win: Page, pane: number): Promise<void> {
  const box = await win.locator(`[data-pane="${pane}"]`).first().boundingBox();
  if (!box) throw new Error(`pane ${pane} has no box`);
  await win.mouse.click(box.x + Math.min(40, box.width / 2), box.y + Math.min(80, box.height / 2));
}

const editorShown = (win: Page) =>
  win.evaluate<boolean>(
    "Array.from(document.querySelectorAll('[data-editor-view]')).some(function (e) { return e.offsetParent !== null; })",
  );

export async function setEditor(win: Page, on: boolean, bound: number): Promise<void> {
  if ((await editorShown(win)) === on) return;
  await win.keyboard.press("Meta+Shift+E");
  await until(
    `the editor ${on ? "shown" : "hidden"}`,
    bound,
    () => editorShown(win),
    (shown) => shown === on,
  );
}

const treeRows = (win: Page) =>
  win.evaluate<string[]>(
    "Array.from(document.querySelectorAll('[data-tree-row]')).filter(function (e) { return e.offsetParent !== null; }).map(function (e) { return e.getAttribute('data-tree-row'); })",
  );
const codeText = (win: Page) =>
  win.evaluate<string>(
    "(function () { var h = Array.from(document.querySelectorAll('[data-editor-code]')).filter(function (e) { return e.offsetParent !== null; })[0] || document.querySelector('[data-editor-code]'); var r = h && h.shadowRoot; var c = r && r.querySelector('.cm-content'); return c ? c.textContent : ''; })()",
  );
const activeTab = (win: Page) =>
  win.evaluate<string | null>(
    "(function () { var t = document.querySelector('[data-editor-tab][data-active=\"1\"]'); return t ? t.getAttribute('data-editor-tab') : null; })()",
  );
const searchRows = (win: Page) =>
  win.evaluate<number>("document.querySelectorAll('[data-search-line]').length");

async function openTabNamed(win: Page, rel: string, shows: string): Promise<void> {
  await until(
    `the tree row ${rel}`,
    READ_BOUND,
    () => treeRows(win),
    (rows) => rows.includes(rel),
  );
  await win.locator(`[data-tree-row="${rel}"]`).first().click();
  await until(
    `${rel} active with its text`,
    READ_BOUND,
    async () => {
      const code = await codeText(win);
      return { tab: await activeTab(win), shown: code.includes(shows), code: code.slice(0, 60) };
    },
    (read) => read.tab === rel && read.shown,
  );
}

/** A slice read the gate makes for itself, as the lines and bytes views do for the person: from the
 *  gate's process, under the step's bound (sprint 706: the page opens no connection, so the read
 *  cannot start in the window). A read the daemon holds past the bound is a miss at the bound. */
async function sliceRead(win: Page, url: string): Promise<void> {
  const path = url.split("?")[0];
  const got = await daemonOf(win).call("GET", url, undefined, READ_BOUND);
  if (got.status !== 200)
    throw new Error(`${path} answered ${JSON.stringify({ status: got.status })}`);
}

// ── what a person does in one pane's editor
// ───────────────────────────────────────────────────────

export interface Workspace {
  root: string;
  session: string;
  pane: number;
  label: string;
}

/** What one window's editor run needs: the page, the bookkeeping, how a save reaches this window,
 *  and (optional) a screenshot taken when the search has settled, with the editor still open. */
export interface Ctx {
  win: Page;
  net: Network;
  steps: Steps;
  save: () => Promise<void>;
  shot?: () => Promise<void>;
  /** The window's number in `net` (default 1). */
  no?: number;
  /** More of what a person does in the editor, run once the search has settled, with the editor
   * still open. */
  after?: (ws: Workspace) => Promise<void>;
}

const at = (ws: Workspace, what: string) => `${ws.label} ${what}`;

async function typeAndSave(ctx: Ctx, ws: Workspace): Promise<void> {
  const typed = `budget-${ws.label.replace(/ /g, "-")}-needle `;
  await ctx.win.locator("[data-editor-code]").filter({ visible: true }).first().click();
  await ctx.win.keyboard.press("Meta+ArrowUp");
  await ctx.win.keyboard.type(typed);
  await ctx.save();
  await until(
    "save_me.txt on disk",
    READ_BOUND,
    () => Promise.resolve(readFileSync(join(ws.root, "save_me.txt"), "utf8")),
    (text) => text.startsWith(typed),
  );
}

async function scrollToEnd(win: Page): Promise<void> {
  await win.locator("[data-editor-code]").filter({ visible: true }).first().click();
  await win.keyboard.press("Meta+ArrowDown");
  await until(
    "the last line",
    READ_BOUND,
    () => codeText(win),
    (text) => text.includes(BIG_TEXT_LAST),
  );
}

async function exerciseFiles(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  const shown = await steps.step(at(ws, "open save_me.txt"), READ_BOUND, () =>
    openTabNamed(win, "save_me.txt", "save me"),
  );
  if (shown)
    await steps.step(at(ws, "type and save lands on disk"), READ_BOUND, () => typeAndSave(ctx, ws));
  const big = await steps.step(at(ws, `open big.txt (${BIG_TEXT_LINES} lines)`), READ_BOUND, () =>
    openTabNamed(win, "big.txt", "line 0000001"),
  );
  if (big)
    await steps.step(at(ws, "scroll big.txt to its end"), READ_BOUND, () => scrollToEnd(win));
}

async function exerciseSliceReads(ctx: Ctx, ws: Workspace): Promise<void> {
  const base = `/api/session/${encodeURIComponent(ws.session)}`;
  await ctx.steps.step(at(ws, "lines read of big.txt"), READ_BOUND, () =>
    sliceRead(ctx.win, `${base}/lines?path=big.txt&from=${BIG_TEXT_LINES - 1000}&count=1000`),
  );
  await ctx.steps.step(at(ws, "bytes read of big.bin"), READ_BOUND, () =>
    sliceRead(
      ctx.win,
      `${base}/bytes?path=big.bin&offset=${BIG_BIN_BYTES - 262_144}&length=262144`,
    ),
  );
}

async function exerciseWatch(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, net, steps } = ctx;
  const watchPath = `/api/session/${encodeURIComponent(ws.session)}/files/watch`;
  const watching = await steps.step(at(ws, "the watch stream opens"), READ_BOUND, async () => {
    // The watch is an `events` stream on the window link (sprint 691), read by the tracker; with
    // the client boundary unwatched the list below never holds it and the step would report "last
    // read 0" for a gate that forgot `net.watchClient` (sprint 705).
    if (!net.clientWatched(ctx.no ?? 1))
      throw new Error(
        `the client boundary of window ${ctx.no ?? 1} is not watched: the gate must call net.watchClient(page, ${ctx.no ?? 1}) before the editor opens, since the watch runs on the window link and not in Chromium's network`,
      );
    await until(
      "the files/watch response",
      READ_BOUND,
      () =>
        Promise.resolve(
          net.tracked.filter(
            (entry) =>
              entry.path.startsWith(watchPath) && entry.tResponse !== null && entry.tEnd === null,
          ).length,
        ),
      (open) => open > 0,
    );
    await sleep(800);
  });
  if (!watching) return;
  const name = `watch_${ws.label.replace(/ /g, "_")}.txt`;
  await steps.step(at(ws, "a file written on disk shows in the tree"), WATCH_BOUND, async () => {
    writeFileSync(join(ws.root, name), "written by the gate\n");
    await until(
      `the tree row ${name}`,
      WATCH_BOUND,
      () => treeRows(win),
      (rows) => rows.includes(name),
    );
  });
}

async function exerciseSearch(win: Page): Promise<void> {
  await win.keyboard.press("Meta+Shift+f");
  const box = win.locator('[data-search-input="query"]').first();
  await box.waitFor({ state: "visible", timeout: READ_BOUND });
  await box.fill("save me");
  await until(
    "a search row",
    READ_BOUND,
    () => searchRows(win),
    (rows) => rows > 0,
  );
}

/** Opens the editor in `ws.pane` and does there what a person does; leaves the editor again. */
export async function exercise(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  if (!(await steps.step(at(ws, "focus the pane"), READ_BOUND, () => focusPane(win, ws.pane))))
    return;
  if (
    !(await steps.step(at(ws, "open the editor"), READ_BOUND, () =>
      setEditor(win, true, READ_BOUND),
    ))
  )
    return;
  const listed = await steps.step(at(ws, "tree lists the workspace"), READ_BOUND, async () => {
    await until(
      "a tree row",
      READ_BOUND,
      () => treeRows(win),
      (rows) => rows.length > 0,
    );
  });
  if (listed) await exerciseFiles(ctx, ws);
  await exerciseSliceReads(ctx, ws);
  if (listed) await exerciseWatch(ctx, ws);
  await steps.step(at(ws, "search settles"), READ_BOUND, () => exerciseSearch(win));
  await ctx.shot?.();
  await ctx.after?.(ws);
  await steps.step(at(ws, "leave the editor"), READ_BOUND, () => setEditor(win, false, READ_BOUND));
}

// ── the editor families no round-1 step drives (card 657 round 2) ────────────────────────────────

/** Files the families open, written into the workspace beside `editorWorkspace`'s. */
export function addFamilyFiles(root: string): void {
  writeFileSync(
    join(root, "app.ts"),
    "export const answer: number = 42;\nexport function twice(n: number): number { return n * 2; }\n",
  );
  writeFileSync(join(root, "big.py"), "def answer():\n    return 42\n");
  writeFileSync(
    join(root, "GUIDE.md"),
    [
      "# Guide",
      "",
      "- [fam-py](big.py)",
      "- [fam-heading](#second-heading)",
      "",
      "## Second heading",
      "",
      "text under the heading",
      "",
    ].join("\n"),
  );
}

/** A request the window sent since `since` that the daemon answered; throws naming what is still
 * pending. */
async function answered(
  ctx: Ctx,
  since: number,
  what: string,
  bound: number,
  match: (entry: Tracked) => boolean,
): Promise<Tracked> {
  const no = ctx.no ?? 1;
  const found = () =>
    ctx.net.tracked.find(
      (entry) => entry.win === no && entry.t0 >= since && match(entry) && entry.tResponse !== null,
    ) ?? null;
  const sent = () =>
    ctx.net.tracked.filter((entry) => entry.win === no && entry.t0 >= since && match(entry));
  try {
    return (await until(
      `${what} answered`,
      bound,
      () => Promise.resolve(found()),
      (entry) => entry !== null,
    )) as Tracked;
  } catch (err) {
    const mine = sent();
    throw new Error(
      `${(err as Error).message.split("; last read")[0]}: ${mine.length ? mine.map((entry) => `${entry.method} ${entry.path} pending ${Date.now() - entry.t0} ms`).join(", ") : "no such request was sent"}`,
    );
  }
}

const diskText = (root: string, rel: string) =>
  Promise.resolve(readFileSync(join(root, rel), "utf8"));
const leftTab = (win: Page, tab: string) =>
  win.locator(`[data-editor-left-tab="${tab}"]`).first().click();

/** Search ▸ replace on a file on disk and undo; then on an unsaved buffer and undo (rows D09, D10,
 * D11, D12, D04). */
async function familyReplace(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  const query = win.locator('[data-search-input="query"]').first();
  const replace = win.locator('[data-search-input="replace"]').first();
  await steps.step(at(ws, "replace on a file on disk, then undo"), READ_BOUND * 2, async () => {
    // Round 1 left big.txt shown; the replace works on save_me.txt, which is shown while its buffer
    // is typed in.
    await leftTab(win, "files");
    await openTabNamed(win, "save_me.txt", "second line");
    await leftTab(win, "search");
    await query.fill("second line");
    await until(
      "a search row",
      READ_BOUND,
      () => searchRows(win),
      (rows) => rows > 0,
    );
    await replace.fill("2nd line");
    await win.locator('[data-search-replace="all"]').first().click();
    await until(
      "the disk after the replace",
      READ_BOUND,
      () => diskText(ws.root, "save_me.txt"),
      (text) => text.includes("2nd line") && !text.includes("second line"),
    );
    await win.locator("[data-search-undo]").first().click();
    await until(
      "the disk after the undo",
      READ_BOUND,
      () => diskText(ws.root, "save_me.txt"),
      (text) => text.includes("second line") && !text.includes("2nd line"),
    );
    // The undo's write lands on the record and the centre reads the file again; typing before that
    // read lands races it.
    await until(
      "the code after the undo's re-read",
      READ_BOUND,
      () => codeText(win),
      (text) => text.includes("second line") && !text.includes("2nd line"),
    );
    await sleep(300);
  });
  await steps.step(at(ws, "replace on an unsaved buffer, then undo"), READ_BOUND * 3, async () => {
    await win.locator("[data-editor-code]").filter({ visible: true }).first().click();
    await win.keyboard.press("Meta+ArrowDown");
    await win.keyboard.type("\nbuffer-only third line");
    await query.fill("buffer-only");
    await until(
      "a search row for the buffer",
      READ_BOUND,
      () => searchRows(win),
      (rows) => rows > 0,
    );
    await replace.fill("buffered");
    await win.locator('[data-search-replace="all"]').first().click();
    await until(
      "the disk after the buffer replace",
      READ_BOUND,
      () => diskText(ws.root, "save_me.txt"),
      (text) => text.includes("buffered third line"),
    );
    await win.locator("[data-search-undo]").first().click();
    await until(
      "the buffer after the undo",
      READ_BOUND,
      () => codeText(win),
      (text) => text.includes("buffer-only third line"),
    );
    await ctx.save();
    await until(
      "the disk after the save",
      READ_BOUND,
      () => diskText(ws.root, "save_me.txt"),
      (text) => text.includes("buffer-only third line"),
    );
  });
  // The next steps start with no replacement typed; a pane that never drew the field is already a
  // miss above.
  await replace.fill("", { timeout: 1_000 }).catch(() => undefined);
}

/** ⌥⌘F in the tree, and ⌘P (rows D03, D15, D16). */
async function familyFindAndOpen(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  await steps.step(at(ws, "tree find (⌥⌘F)"), READ_BOUND, async () => {
    await leftTab(win, "files");
    await win.locator('[data-tree-row="save_me.txt"]').first().click();
    const since = Date.now();
    await win.keyboard.press("Meta+Alt+f");
    const box = win.locator('[data-tree-find-input="1"]').first();
    await box.waitFor({ state: "visible", timeout: READ_BOUND });
    await box.fill("big");
    await answered(
      ctx,
      since,
      "the tree find",
      READ_BOUND,
      (entry) =>
        entry.method === "GET" &&
        entry.path.includes(`${encodeURIComponent(ws.session)}/files/find?q=big`),
    );
    await win.keyboard.press("Escape");
  });
  await steps.step(at(ws, "quick open (⌘P)"), READ_BOUND, async () => {
    const since = Date.now();
    await win.keyboard.press("Meta+p");
    const box = win.locator('[data-quick-input="1"]').first();
    await box.waitFor({ state: "visible", timeout: READ_BOUND });
    await answered(ctx, since, "the quick-open file list", READ_BOUND, (entry) =>
      entry.path.includes("/files/list"),
    );
    await answered(ctx, since, "the quick-open diff", READ_BOUND, (entry) =>
      entry.path.endsWith("/diff"),
    );
    await box.fill("save_me");
    await until(
      "the quick-open row save_me.txt",
      READ_BOUND,
      () =>
        win.evaluate<string[]>(
          "Array.from(document.querySelectorAll('[data-quick-row=\"match\"]')).map(function (e) { return e.getAttribute('data-path'); })",
        ),
      (rows) => rows.includes("save_me.txt"),
    );
    await win.keyboard.press("Escape");
  });
}

const languageName = (win: Page) =>
  win.evaluate<string | null>(
    "(function () { var e = document.querySelector('[data-status-language]'); return e ? e.textContent : null; })()",
  );

/** A file in a language the editor loads a grammar for (row P02): the chunk comes from the daemon's
 * origin. */
async function familyGrammar(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, net, steps } = ctx;
  const no = ctx.no ?? 1;
  await steps.step(at(ws, "a grammar chunk loads (app.ts)"), READ_BOUND, async () => {
    const since = Date.now();
    await leftTab(win, "files");
    await win.locator('[data-tree-row="app.ts"]').first().click();
    await until(
      "the status line names the language",
      READ_BOUND,
      () => languageName(win),
      (name) => !!name,
    );
    // The chunk's request starts with the placement; give it a moment to be sent, then it must not
    // be waiting.
    await sleep(500);
    const chunks = () =>
      net.tracked.filter(
        (entry) => entry.win === no && entry.t0 >= since && entry.path.startsWith("/assets/"),
      );
    await until(
      "no chunk request pending",
      READ_BOUND,
      () =>
        Promise.resolve(
          chunks().filter((entry) => entry.tResponse === null && entry.tEnd === null),
        ),
      (waiting) => waiting.length === 0,
    ).catch((err: unknown) => {
      throw new Error(
        `${(err as Error).message.split("; last read")[0]}: ${chunks()
          .filter((entry) => entry.tResponse === null)
          .map((entry) => `${entry.method} ${entry.path} pending ${Date.now() - entry.t0} ms`)
          .join(", ")}`,
      );
    });
    console.log(
      `  ${at(ws, "grammar")}: language ${JSON.stringify(await languageName(win))}; ${chunks().length} chunk request(s) from /assets/`,
    );
  });
}

/** The code position of `label` in the shown code, for a click. */
const labelInCode = (win: Page, label: string) =>
  win.evaluate<{ x: number; y: number } | null>(`(function () {
  var root = (Array.from(document.querySelectorAll("[data-editor-code]")).filter(function (e) { return e.offsetParent !== null; })[0] || document.querySelector("[data-editor-code]")).shadowRoot;
  var walker = document.createTreeWalker(root.querySelector(".cm-content"), NodeFilter.SHOW_TEXT), n;
  while ((n = walker.nextNode())) {
    var i = n.textContent.indexOf(${JSON.stringify(label)});
    if (i >= 0) { var r = document.createRange(); r.setStart(n, i + 1); r.setEnd(n, i + 2); var b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }
  }
  return null;
})()`);

/** A link followed from code (⌘-click) and from rendered Markdown (a click), row D17. */
async function familyLinks(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  const opened = (rel: string) =>
    until(
      `${rel} active`,
      READ_BOUND,
      () => activeTab(win),
      (tab) => tab === rel,
    );
  const showGuide = async () => {
    await leftTab(win, "files");
    await win.locator('[data-tree-row="GUIDE.md"]').first().click();
    await opened("GUIDE.md");
  };
  await steps.step(at(ws, "a link followed from code (⌘-click)"), READ_BOUND, async () => {
    await showGuide();
    const since = Date.now();
    const point = (await until(
      "fam-py drawn in the code",
      READ_BOUND,
      () => labelInCode(win, "fam-py"),
      (found) => found !== null,
    )) as { x: number; y: number };
    await win.keyboard.down("Meta");
    await win.mouse.click(point.x, point.y);
    await win.keyboard.up("Meta");
    await answered(
      ctx,
      since,
      "the link's file read",
      READ_BOUND,
      (entry) => entry.method === "GET" && entry.path.includes("/file?path=big.py"),
    );
    await opened("big.py");
  });
  await steps.step(at(ws, "a link followed from rendered Markdown"), READ_BOUND, async () => {
    await showGuide();
    await win.locator('[data-editor-tab="GUIDE.md"]').first().click({ button: "right" });
    await win
      .locator("[data-context-menu]")
      .first()
      .waitFor({ state: "visible", timeout: READ_BOUND });
    await win.locator('[data-context-item="show rendered"]').first().click();
    await win.locator("[data-md-view]").first().waitFor({ state: "visible", timeout: READ_BOUND });
    const since = Date.now();
    await win.locator("[data-md-link]").first().click();
    await answered(
      ctx,
      since,
      "the link's file read",
      READ_BOUND,
      (entry) => entry.method === "GET" && entry.path.includes("/file?path=big.py"),
    );
    await opened("big.py");
  });
}

/** The two views the card names, reached through the window. The server reads every file whole
 *  (`workspace_read`: no size bound, no `too_large`), and the centre asks for Latin-1 text
 *  (`Centre.tsx:861`), so `text` is null only for no file: `LinesView` never mounts, and
 *  `BytesView` is handed the centre's buffer and issues no `/bytes` request. What the window does
 *  for a 3 MiB file the centre shows by its bytes is the whole-file read, which this step loads. */
async function familyBytes(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, net, steps } = ctx;
  const no = ctx.no ?? 1;
  await steps.step(
    at(ws, "big.bin shown by its bytes, scrolled to its end"),
    READ_BOUND * 2,
    async () => {
      const since = Date.now();
      await leftTab(win, "files");
      await win.locator('[data-tree-row="big.bin"]').first().click();
      await until(
        "big.bin active with its bytes view",
        READ_BOUND,
        () =>
          win.evaluate<{ tab: string | null; view: boolean }>(
            "({ tab: (function () { var t = document.querySelector('[data-editor-tab][data-active=\"1\"]'); return t ? t.getAttribute('data-editor-tab') : null; })(), view: !!document.querySelector('[data-bytes-view=\"big.bin\"]') })",
          ),
        (read) => read.tab === "big.bin" && read.view,
      );
      await win.evaluate(
        "(function () { var e = document.querySelector('[data-bytes-view]'); e.scrollTop = e.scrollHeight; })()",
      );
      await until(
        "the last rows of big.bin drawn with bytes",
        READ_BOUND,
        () =>
          win.evaluate<boolean>(
            "(function () { var v = document.querySelector('[data-bytes-view]'); var rows = Number(v.getAttribute('data-bytes-rows')); return Array.from(v.querySelectorAll('[data-bytes-row]')).some(function (e) { return Number(e.getAttribute('data-bytes-row')) >= rows - 3 && e.textContent !== '…'; }); })()",
          ),
        (drawn) => drawn,
      );
      const reads = (part: string) =>
        net.tracked.filter(
          (entry) => entry.win === no && entry.t0 >= since && entry.path.includes(part),
        ).length;
      const mounted = await win.evaluate<number>(
        "document.querySelectorAll('[data-lines-view]').length",
      );
      console.log(
        `  ${at(ws, "bytes view")}: requests from the window: /file ${reads("/file?path=big.bin")}, /bytes ${reads("/bytes")}, /lines ${reads("/lines")}; LinesView mounted ${mounted}`,
      );
    },
  );
}

/** Everything the card names that no round-1 step drives, in one editor, with the editor open. */
export async function exerciseFamilies(ctx: Ctx, ws: Workspace): Promise<void> {
  await familyReplace(ctx, ws);
  await familyFindAndOpen(ctx, ws);
  await familyGrammar(ctx, ws);
  await familyLinks(ctx, ws);
  await familyBytes(ctx, ws);
}

/** Edit a file in the editor, send a message from the pane, and the file is on disk before the
 *  turn's first envelope (`saveForSend`, row D05). `ws.session` must not be running a turn, so the
 *  message's POST answers when its turn parks. */
export async function saveBeforeSend(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  const no = ctx.no ?? 1;
  if (!(await steps.step(at(ws, "focus the pane"), READ_BOUND, () => focusPane(win, ws.pane))))
    return;
  if (
    !(await steps.step(at(ws, "open the editor"), READ_BOUND, () =>
      setEditor(win, true, READ_BOUND),
    ))
  )
    return;
  const shown = await steps.step(at(ws, "open note.txt"), READ_BOUND, () =>
    openTabNamed(win, "note.txt", "a workspace").catch((err: unknown) => {
      const state = `${ctx.net.streamsOpen(no).length} streams open, pending ${
        ctx.net
          .pendingNow(no)
          .map((entry) => `${entry.method} ${entry.path} ${Date.now() - entry.t0} ms`)
          .join(", ") || "none"
      }; the file on disk: ${readFileSync(join(ws.root, "note.txt"), "utf8").slice(0, 40)}`;
      throw new Error(`${(err as Error).message}; ${state}`);
    }),
  );
  if (shown) {
    await steps.step(
      at(ws, "an edit is on disk before the sent turn's first envelope"),
      REPLY_BOUND,
      async () => {
        const typed = `budget-${ws.label.replace(/ /g, "-")}-sent `;
        const before = (await paneState(win, ws.pane))?.envelopes ?? 0;
        const since = Date.now();
        await win.locator("[data-editor-code]").filter({ visible: true }).first().click();
        await win.keyboard.press("Meta+ArrowUp");
        await win.keyboard.type(typed);
        const bar = win.locator('[data-editor-area="bottom"] textarea[data-input-bar]').first();
        await bar.fill("hello again");
        await win.keyboard.press("Enter");
        await until(
          "the first envelope of the sent turn",
          REPLY_BOUND,
          () => paneState(win, ws.pane),
          (state) => (state?.envelopes ?? 0) > before,
        );
        const text = readFileSync(join(ws.root, "note.txt"), "utf8");
        if (!text.startsWith(typed))
          throw new Error(
            `the turn's first envelope arrived and note.txt on disk reads ${JSON.stringify(text.slice(0, 80))}`,
          );
        const mine = (entry: Tracked) =>
          entry.win === no &&
          entry.t0 >= since &&
          entry.path.includes(encodeURIComponent(ws.session));
        const put = ctx.net.tracked.find(
          (entry) =>
            mine(entry) && entry.method === "PUT" && entry.path.includes("/file?path=note.txt"),
        );
        const post = ctx.net.tracked.find((entry) => mine(entry) && isTurnPost(entry));
        if (!put || !post)
          throw new Error(
            `the sent turn's requests: PUT ${put ? "seen" : "missing"}, POST ${post ? "seen" : "missing"}`,
          );
        if (put.tEnd === null || put.tEnd > post.t0)
          throw new Error(
            `the turn's POST left at ${post.t0} before the save's PUT ended at ${String(put.tEnd)}`,
          );
      },
    );
  }
  await steps.step(at(ws, "leave the editor"), READ_BOUND, () => setEditor(win, false, READ_BOUND));
}

// ── workspaces, sessions, streaming panes
// ─────────────────────────────────────────────────────────

/** A workspace with the files `exercise` reads: a 100,000-line text file, a 3 MiB binary and a file
 * to save. */
export function editorWorkspace(tag: string): string {
  const { root } = bigWorkspace(tag);
  writeFileSync(join(root, "save_me.txt"), "save me, first line\nsecond line\n");
  writeFileSync(
    join(root, "big.txt"),
    Array.from(
      { length: BIG_TEXT_LINES },
      (_, index) =>
        `line ${String(index + 1).padStart(7, "0")} of the budget gate's large file, padded to a useful width\n`,
    ).join(""),
  );
  const bin = Buffer.alloc(BIG_BIN_BYTES);
  for (let index = 1; index < bin.length; index++) bin[index] = index % 251;
  writeFileSync(join(root, "big.bin"), bin);
  return root;
}

export function smallWorkspace(tag: string): string {
  const root = scratchDir(`budget-${tag}-`);
  writeFileSync(join(root, "note.txt"), "a workspace for a streaming pane\n");
  return root;
}

export interface Session {
  origin: string;
  post(path: string, body: unknown): Promise<Record<string, unknown>>;
  /** A GET from this process, outside the window: the answer's JSON (sprint 704: a gate that read
   * the daemon through the page's `fetch` reads it here). */
  get(path: string): Promise<Record<string, unknown>>;
}

/** The daemon at `origin` for a gate's own reads and writes: `library/daemon_client.ts` (sprint
 * 706), under the name sprint 704 gave it. */
export function sessionApi(origin: string): Session {
  return daemonAt(origin);
}

export async function createSession(
  api: Session,
  name: string,
  workspace: string,
  streaming: boolean,
): Promise<string> {
  const made = await api.post("/api/session", {
    driver: "deterministic",
    name,
    workspace,
    make_repository: false,
    ...(streaming ? { driver_params: { script: [["bash", [STREAM_COMMAND]]] } } : {}),
  });
  return made.session_id as string;
}

/** Who starts the streaming turns: `node` the gate's own process (a request outside the window's
 *  pool), `window` the pane's input bar, as a person does. */
export type TurnStart = "node" | "window";

/** Types `text` in pane `pane`'s input bar and sends it. */
export async function sendFromPane(win: Page, pane: number, text: string): Promise<void> {
  const bar = win.locator(`[data-pane="${pane}"] textarea[data-input-bar]`).first();
  try {
    await bar.waitFor({ state: "visible", timeout: READ_BOUND });
  } catch (err) {
    throw new Error(`${(err as Error).message.split("\n")[0]}; ${await barGeometry(win, pane)}`);
  }
  await bar.fill(text);
  await win.keyboard.press("Enter");
}

/** Where pane `pane` and its input bar are, as the page measures them: what a missed `sendFromPane`
 * names. */
const barGeometry = (win: Page, pane: number) =>
  win
    .evaluate<string>(
      `(function () {
  var box = function (e) { if (!e) return "absent"; var r = e.getBoundingClientRect(); return Math.round(r.left) + "," + Math.round(r.top) + " " + Math.round(r.width) + "x" + Math.round(r.height); };
  var p = document.querySelector('[data-pane="${pane}"]');
  var t = p && p.querySelector('textarea[data-input-bar]');
  var wrap = t && t.closest('[data-view]');
  return "window " + innerWidth + "x" + innerHeight + "; pane " + box(p) + "; input wrap " + box(wrap) + "; textarea " + box(t) + "; panes drawn " + document.querySelectorAll('[data-pane]').length;
})()`,
    )
    .catch((err: unknown) => `geometry unread: ${(err as Error).message.split("\n")[0]}`);

/** The session panes of one window, one stream each, then every session's turn running. `prefix`
 *  names the window in the steps ("w2 "); empty for a gate with one window. */
export async function startStreams(
  win: Page,
  api: Session,
  steps: Steps,
  sessions: string[],
  prefix: string,
  turns: TurnStart = "node",
): Promise<void> {
  for (let pane = 1; pane <= sessions.length; pane++) {
    if (pane > 1) await splitPane(win, pane);
    await startAttach(win, pane, sessions[pane - 1]);
    await steps.step(`${prefix}pane ${pane} stream attached`, ATTACH_BOUND, async () => {
      await until(
        `pane ${pane} connected`,
        ATTACH_BOUND,
        () => paneState(win, pane),
        (state) =>
          state?.sessionId === sessions[pane - 1] &&
          state.connection === String(PaneDrawnConnection.CONNECTED),
      );
    });
  }
  const before = await Promise.all(sessions.map((_, index) => paneState(win, index + 1)));
  if (turns === "node") {
    // POST /turn answers when the turn parks, which is after the five minutes the script runs: not
    // awaited.
    for (const id of sessions)
      void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  } else {
    // From the window, as a person sends it: the input bar of the pane, so RunController.sendTurn
    // posts the turn and the request stays open until the turn parks.
    for (let pane = 1; pane <= sessions.length; pane++)
      await steps.step(`${prefix}pane ${pane} sends its message`, READ_BOUND, () =>
        sendFromPane(win, pane, "run the script"),
      );
  }
  for (let pane = 1; pane <= sessions.length; pane++) {
    await steps.step(
      `${prefix}pane ${pane} receives its streaming turn`,
      ATTACH_BOUND,
      async () => {
        await until(
          `pane ${pane} envelopes grow`,
          ATTACH_BOUND,
          () => paneState(win, pane),
          (state) => (state?.envelopes ?? 0) >= (before[pane - 1]?.envelopes ?? 0) + 5,
        );
      },
    );
  }
}

/** One more session in a new pane, `pane` of the window, takes a turn; its reply must stream in. */
export async function extraSession(
  win: Page,
  steps: Steps,
  session: string,
  pane: number,
  prefix: string,
): Promise<void> {
  await steps.step(`${prefix}the extra session's pane opens`, READ_BOUND, async () => {
    await splitPane(win, pane);
    await startAttach(win, pane, session);
    await until(
      "the extra pane bound",
      READ_BOUND,
      () => paneState(win, pane),
      (state) => state?.sessionId === session,
    );
  });
  await steps.step(`${prefix}the extra session's reply streams in`, REPLY_BOUND, async () => {
    const bar = win.locator(`[data-pane="${pane}"] textarea[data-input-bar]`).first();
    await bar.waitFor({ state: "visible", timeout: REPLY_BOUND });
    await bar.fill("hello");
    await win.keyboard.press("Enter");
    await until(
      "the reply parked",
      REPLY_BOUND,
      () => paneState(win, pane),
      (state) => !!state?.parkReason,
    );
  });
}

/** ⌘Q as the app's own quit, timed to its process's exit and its backend's. */
export async function quit(
  app: ElectronApplication,
  launch: Launch,
  steps: Steps,
  bound: number,
  who: string,
): Promise<void> {
  const gone = new Promise<void>((resolve) => app.process().once("exit", () => resolve()));
  const started = Date.now();
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await gone;
  for (let tick = 0; tick < 100 && backendPids(launch.state).length > 0; tick++) await sleep(100);
  const ms = Date.now() - started;
  console.log(`${who}: quit took ${ms} ms (bound ${bound} ms)`);
  steps.verdicts.push({
    name: "quit",
    bound,
    ms,
    ok: ms <= bound,
    why: `the quit took ${ms} ms`,
    streams: "",
  });
}

// ── a request planted to hang in the host (sprint 695) ───────────────────────────────────────────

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

export function plantHang(launch: Launch): HangPlant | null {
  const spec = process.env.LOAD_PLANT_HANG;
  // Sprint 675: with SUBSTRATE_POOL_STATS_DIR set the hosts write their pool measurements there and
  // every gate that calls this gets the daemon relay, which counts the sockets and the requests
  // open at the daemon and writes them there on `stop`.
  if (!spec) return process.env[POOL_STATS_DIR_ENV] ? watchDaemon(launch) : null;
  const route = spec === "1" ? "GET /api/session" : spec;
  const requestLine = `${route} HTTP/1.`;
  const sock = join(launch.state, "daemon.sock");
  const real = `${sock}.real`;
  const held: { at: number; closedAt: number | null }[] = [];
  const sockets = new Set<net.Socket>();
  let relay: net.Server | null = null;
  let failed = "";
  const serve = (client: net.Socket) => {
    const up = net.connect(real);
    sockets.add(client);
    sockets.add(up);
    let holding: { at: number; closedAt: number | null } | null = null;
    client.on("data", (chunk) => {
      if (holding) return;
      if (chunk.toString("latin1", 0, requestLine.length) === requestLine) {
        holding = { at: Date.now(), closedAt: null };
        held.push(holding);
        return;
      }
      up.write(chunk);
    });
    up.on("data", (chunk) => {
      client.write(chunk);
    });
    const end = () => {
      if (holding && holding.closedAt === null) holding.closedAt = Date.now();
      client.destroy();
      up.destroy();
      sockets.delete(client);
      sockets.delete(up);
    };
    client.on("close", end);
    up.on("close", end);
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
  return {
    describe: () =>
      failed ||
      `planted hang: ${route} held by a relay at ${sock}; ${held.length} request(s) held${held.length ? ` (${held.map((entry) => (entry.closedAt === null ? `open ${Date.now() - entry.at} ms` : `ended after ${entry.closedAt - entry.at} ms`)).join(", ")})` : ""}`,
    stop: () => {
      clearInterval(timer);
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

// ── the daemon's side of every connection (sprint 697), and what a gate does there (sprint 704) ──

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

const REQUEST_HEAD = /^(GET|POST|PUT|PATCH|DELETE) (\S+) HTTP\/1\.[01]\r\n/;
/** A request head with no end this far in is not one the relay frames; the connection's bytes pass
 * through. */
const MAX_HEAD_BYTES = 1 << 20;

/** The header lines of a request or answer head (everything after its first line), names in lower
 * case. */
function parseHeaders(head: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of head.split("\r\n").slice(1)) {
    const colon = line.indexOf(":");
    if (colon > 0) out[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
  }
  return out;
}

const isChunked = (headers: Record<string, string>): boolean =>
  /chunked/i.test(headers["transfer-encoding"] ?? "");
const contentLength = (headers: Record<string, string>): number =>
  Number(headers["content-length"] ?? 0) || 0;

const pathMatches = (pattern: string | RegExp, path: string): boolean =>
  typeof pattern === "string" ? path === pattern : pattern.test(path);
const noQuery = (target: string): string => target.split("?")[0];
const describeMatch = (match: RequestMatch): string =>
  `${match.method ?? "ANY"} ${String(match.path)}`;

/** What a stub's answer is written as: the head and body bytes, and whether the connection ends
 * after them. */
function encodeReply(reply: StubReply): { bytes: Buffer; stream: boolean } {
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
function askDaemon(real: string, call: RelayCall, bound = 60_000): Promise<DaemonAnswer> {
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

/** What the tracker read at the client boundary, and the planted hang if there is one, printed at
 *  the end of a run; and the steps that fail a gate whose observer was not in place (a gate that
 *  reads nothing of the panes, or of the window link's queue, is not a gate: Addendum A4, the
 *  observer is held to the bar of the observed) or that holds a request (sprint 707).
 *
 *  A held request is one with no answer at the gate's end, or one the deadline ended: a hung
 *  request issued early in a long run is a `timeout` by the end, and a gate that only looked for
 *  the pending would pass it. Call it before the quit, while the windows are up: a request open at
 *  the quit has no answer by the quit's own doing. It waits up to READ_BOUND for every request
 *  without an answer to answer, so a poll sent a moment before the last step is not a held request,
 *  and fails on what is held then, naming each request with its age and sender.
 *
 *  `expected` names, in the gate's code and with its reason there, the requests a gate holds or
 *  times out on purpose and so does not count (close_and_cancel.ts sets a deadline on a `/language`
 *  request to see it fire). A turn's POST is never counted (`Network.unanswered`). */
export async function reportTracker(
  label: string,
  net: Network,
  steps: Steps,
  wins: number[],
  plant: HangPlant | null,
  expected: (entry: Tracked) => boolean = () => false,
): Promise<void> {
  for (const win of wins) {
    console.log(`${label}: tracker — ${net.describeBoundary(win)}`);
    const wrapped = net.clientWrapped(win);
    steps.verdicts.push({
      name: `w${win}: the tracker reads the pane clients`,
      bound: 0,
      ms: 0,
      ok: wrapped,
      why: "the pane clients' methods were not wrapped, so the controller's requests and streams were not read",
      streams: "",
    });
    const hooked = net.queueHooked(win);
    steps.verdicts.push({
      name: `w${win}: the tracker reads the window link's queue`,
      bound: 0,
      ms: 0,
      ok: hooked,
      why: "window.__windowLinkObserver was not wrapped, so a request waiting for the window's port was not read",
      streams: "",
    });
  }
  const began = Date.now();
  const held = (): Tracked[] =>
    [...net.unanswered(), ...net.timedOut()].filter((entry) => !expected(entry));
  let waiting = held();
  while (waiting.some((entry) => entry.tEnd === null) && Date.now() - began < READ_BOUND) {
    await sleep(POLL_MS);
    waiting = held();
  }
  const lines = waiting.map((entry) => pendingLine(entry));
  console.log(
    `${label}: tracker — ${waiting.length} held request(s) (no answer ${Date.now() - began} ms after the last step, or ended by their deadline)${waiting.length ? `: ${lines.join("; ")}` : ""}`,
  );
  steps.verdicts.push({
    name: "no request is held",
    bound: READ_BOUND,
    ms: Date.now() - began,
    ok: waiting.length === 0,
    streams: "",
    pending: waiting.filter((entry) => entry.tEnd === null).map((entry) => pendingLine(entry)),
    why: `${waiting.length} request(s) held, with no answer ${READ_BOUND} ms after the last step or ended by their deadline: ${lines.join("; ")}`,
  });
  if (plant) console.log(`${label}: ${plant.describe()}`);
}

/** `reportTracker` for a gate with no step list of its own: what it found failing, one line each,
 *  empty when no request is held and the observer was in place. The gate fails on a non-empty list
 *  (sprint 707). */
export async function heldRequests(
  label: string,
  net: Network,
  wins: number[],
  plant: HangPlant | null,
  expected?: (entry: Tracked) => boolean,
): Promise<string[]> {
  const steps = new Steps();
  await reportTracker(label, net, steps, wins, plant, expected);
  const missed = steps.verdicts.filter((verdict) => !verdict.ok);
  for (const verdict of missed) console.error(`${label}: FAIL — ${verdict.name}: ${verdict.why}`);
  return missed.map((verdict) => `${verdict.name}: ${verdict.why}`);
}

/** Sprints 713 to 716: the read group (`/file`, `/lines`, `/bytes`), the listing group (`/files`,
 *  `/files/list`, `/files/find`), the diff group (`/diff`, a whole read or one file's hunks) and
 *  the search group (GET and POST `/search`, POST `/search/replace`) are the service host's, not
 *  the daemon's. What the relay in front of the daemon's socket saw of them: the requests (none,
 *  when the editor's reads, listings and diffs went to the service host) and the session manifests
 *  the window host reads each workspace from (the control: the relay does see the daemon's
 *  requests). Returns the failures, one line each; empty when those routes stayed off the daemon.
 *  `expectedAtDaemon` names, in the gate's code and with its reason there, the requests a gate
 *  sends that the daemon is meant to answer (a path outside the workspace, which the service host
 *  refuses and the daemon answers with its 400). The writes are `writesNotAtDaemon`'s (sprint 717).
 */
export function readsNotAtDaemon(
  relay: DaemonWatch,
  expectedAtDaemon: (request: RelayRequest) => boolean = () => false,
): string[] {
  const moved = [
    ...relay.seen({
      method: "GET",
      path: /^\/api\/session\/[^/]+\/(file|lines|bytes|files|files\/list|files\/find|diff|search)$/,
    }),
    ...relay.seen({ method: "POST", path: /^\/api\/session\/[^/]+\/search(\/replace)?$/ }),
  ].filter((request) => !expectedAtDaemon(request));
  const manifests = relay.seen({ method: "GET", path: /^\/api\/session\/[^/]+$/ });
  const failed: string[] = [];
  if (moved.length > 0)
    failed.push(
      `the daemon was asked for ${moved.length} request(s) of the moved routes: ${moved
        .slice(0, 3)
        .map((request) => request.path)
        .join("; ")}`,
    );
  if (manifests.length === 0)
    failed.push(
      `control: the relay saw no session manifest, so it saw nothing of the daemon's requests (${relay.describe()})`,
    );
  return failed;
}

/** Sprint 717: a save (`PUT /api/session/<id>/file`) is the service host's, not the daemon's: it
 *  writes the file and asks the daemon, which owns the record, to put the edit on it (`POST
 *  /api/session/<id>/file/written`). What the relay in front of the daemon's socket saw: no PUT the
 *  daemon answered 200 (it wrote no file; a save it refused, with a 409 or a 400, reaches it and is
 *  not one), and, when the gate saves (`expectSaves`), the asks for the record (the control: the
 *  relay does see the daemon's requests, and the service host does ask it). `expectedAtDaemon`
 *  names, in the gate's code and with its reason there, a PUT the daemon is meant to write. Returns
 *  the failures, one line each. */
export function writesNotAtDaemon(
  relay: DaemonWatch,
  expectSaves = true,
  expectedAtDaemon: (request: RelayRequest) => boolean = () => false,
): string[] {
  const wrote = relay
    .seen({ method: "PUT", path: /^\/api\/session\/[^/]+\/file$/ })
    .filter((request) => request.status === 200 && !expectedAtDaemon(request));
  const asked = relay.seen({ method: "POST", path: /^\/api\/session\/[^/]+\/file\/written$/ });
  const failed: string[] = [];
  if (wrote.length > 0)
    failed.push(
      `the daemon wrote ${wrote.length} file(s) itself (PUT answered 200): ${wrote
        .slice(0, 3)
        .map((request) => request.path)
        .join("; ")}`,
    );
  if (expectSaves && asked.length === 0)
    failed.push(
      `control: the daemon was asked to put no edit on the record, so the service host saved nothing or the relay saw nothing (${relay.describe()})`,
    );
  return failed;
}

/** A record of a launch's trace, as a gate reads it from `main.jsonl` or `server.jsonl`. */
export interface TraceRecord {
  name: string;
  wall: string;
  payload: Record<string, unknown>;
}

/** Sprints 713 to 717: the records of the last launch's trace named `names`. The service host
 *  reports the file service's tags (the watch's, the read group's, the listing group's, the diff
 *  group's, the search group's) and main writes them, so they are in `main.jsonl`; the daemon
 *  writes the same tags for a request it answers itself, in `server.jsonl`. A gate that reads one
 *  of them reads both files, in the order written (wall time; a file's own records keep their
 *  order). */
export function fileServiceRecords(launch: Launch, names: readonly Signal[]): TraceRecord[] {
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  const wanted = new Set<string>(names.map(String));
  return ["server.jsonl", "main.jsonl"]
    .flatMap((file) =>
      readFileSync(join(traces, boot, file), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as TraceRecord),
    )
    .filter((record) => wanted.has(record.name))
    .sort((left, right) => Date.parse(left.wall) - Date.parse(right.wall));
}
