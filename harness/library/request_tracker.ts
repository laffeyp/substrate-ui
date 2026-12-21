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
// src/renderer/transport/window_link.ts, whose only exit is `port.postMessage` and whose only entry
// is the port's messages). Each lands in the same `Tracked` list, with its sender (`page`, `pane
// N`, `window`), method, path, send time, first answer and settle time.
//
// The window link's queue (sprint 707). A request the page makes before the window's port arrives
// waits in src/renderer/transport/window_link.ts's queue, and the port's `postMessage`, where the
// tracker reads the others, has not run for it. The page's module puts its observer on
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
  sender: string;
  via: "network" | "client" | "window-link";
  outcome?: string;
  doc?: string;
  queued?: boolean;
}

export const timedOut = (entry: Tracked): boolean =>
  entry.tEnd !== null && /^(timeout|failed:timeout)/.test(entry.outcome ?? "");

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

  pendingNow(win?: number): Tracked[] {
    return this.tracked.filter(
      (entry) =>
        entry.tResponse === null &&
        entry.tEnd === null &&
        !this.closed.has(entry.win) &&
        (win === undefined || entry.win === win),
    );
  }

  heldTurns(win?: number): Tracked[] {
    return this.pendingNow(win).filter(isTurnPost);
  }

  unanswered(): Tracked[] {
    return this.pendingNow().filter((entry) => !isTurnPost(entry));
  }

  timedOut(): Tracked[] {
    return this.tracked.filter(timedOut);
  }

  markClosed(win: number): void {
    this.closed.add(win);
  }

  watch(page: Page, origin: string, win: number): void {
    const byRequest = new Map<Request, Tracked>();
    page.on("request", (request) => {
      const url = request.url();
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
  private readonly boundary = new Map<
    number,
    { wrapped: boolean; hooked: boolean; windowPortAt: number | null; records: number }
  >();

  async watchClient(page: Page, win: number): Promise<void> {
    if (this.clientPages.has(page)) return;
    this.clientPages.add(page);
    this.boundary.set(win, { wrapped: false, hooked: false, windowPortAt: null, records: 0 });
    await page.exposeFunction("__trackNote", (rec: TrackRec) => {
      this.take(win, rec);
    });
    await page.addInitScript(TRACKER_SCRIPT);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await page.evaluate(TRACKER_SCRIPT);
        break;
      } catch {
        await sleep(100);
      }
    }
  }

  describeBoundary(win: number): string {
    const seen = this.boundary.get(win);
    if (!seen) return `w${win}: the client boundary is not watched`;
    return `w${win}: pane clients ${seen.wrapped ? "wrapped" : "NOT wrapped"}; window link queue ${seen.hooked ? "hooked" : "NOT hooked"}; window link ${seen.windowPortAt === null ? "no request seen yet" : `first request +${seen.windowPortAt - this.firstSeen(win)} ms`}; ${seen.records} records, ${this.tracked.filter((entry) => entry.win === win && entry.via !== "network").length} requests read at the boundary`;
  }

  clientWrapped(win: number): boolean {
    return this.boundary.get(win)?.wrapped === true;
  }

  queueHooked(win: number): boolean {
    return this.boundary.get(win)?.hooked === true;
  }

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

  private update(win: number, rec: TrackRec): void {
    const entry = this.byKey.get(`${win}|${rec.doc}|${rec.id}`);
    if (!entry) return;
    if (rec.ev !== "ended") this.answered(win, entry, rec);
    if (rec.ev !== "answered" && entry.tEnd === null) {
      entry.tEnd = rec.t;
      entry.outcome = rec.how ?? entry.outcome;
    }
  }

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
