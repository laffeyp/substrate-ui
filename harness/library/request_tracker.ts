// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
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

import type { Page, Request } from "playwright";
import type { HangPlant } from "./daemon_relay_contract";
import { TRACKER_SCRIPT } from "./request_tracker_page_script";
import { POLL_MS, READ_BOUND, sleep, Steps } from "./step_verdicts";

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
