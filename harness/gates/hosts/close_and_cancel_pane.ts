// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { ElectronApplication, Page } from "playwright";
import { Signal } from "../../../web/vocabulary/signals.gen";
import { grow, languagePath } from "../../library/language_record_sizing";
import type { Launch } from "../../library/launch";
import { clickMenuItem } from "../../library/main_process_driving";
import { writtenRecords } from "../../library/trace_reading";
import { setLanguageDeadline } from "../../library/window_reading";
import type { RelayRequest } from "../../library/daemon_relay_contract";
import { clickPane, paneCount, paneState } from "../../library/pane_driving";
import type { Tracked } from "../../library/request_tracker";
import { pollUntil, sleep } from "../../library/step_verdicts";
import type { Session } from "../../library/streaming_sessions";
import {
  DEADLINE_MS,
  RELEASE_BOUND,
  attachAndHold,
  daemonOpen,
  daemonSawCut,
  ended,
  holding,
  net,
  occupancy,
  occupancyText,
  requestLine,
  requestName,
  rig,
  steps,
  tableRow,
  type Occupancy,
} from "./held_request_rig";

// ── the window's trace
// ────────────────────────────────────────────────────────────────────────────

interface TraceRecord {
  name: string;
  wall: string;
  pane_id: number | null;
  payload: Record<string, unknown>;
}

/** A window's trace file as written so far; empty before it exists. */
const traceOf = (launch: Launch, windowId: number) =>
  writtenRecords<TraceRecord>(launch, `window-${windowId}.jsonl`);

const tagged = (records: TraceRecord[], tag: Signal, pane: number) =>
  records.filter((record) => record.name === String(tag) && record.pane_id === pane);

// ── part 1: closing a pane
// ────────────────────────────────────────────────────────────────────────

/** `languageHeld`: the pane's /language requests the tracker read unanswered at the close (the
 *  attach's, and with turns sent from the window the `Returned` that follows each turn asks again:
 *  the daemon shares one computation, so each stays held). */
export interface Closed {
  pane: number;
  session: string;
  entry: Tracked | undefined;
  held: boolean;
  languageHeld: number;
}

export async function closeReleases(
  app: ElectronApplication,
  win: Page,
  session: string,
  held: boolean,
): Promise<Closed> {
  const pane = (await paneCount(win)) + 1;
  const entry = await attachAndHold(win, 1, pane, session, held);
  await clickPane(win, pane);
  const before = occupancy(1);
  const sender = `pane ${pane}`;
  const languageHeld = net.tracked.filter(
    (item) =>
      item.win === 1 &&
      item.path === languagePath(session) &&
      item.sender === sender &&
      item.tEnd === null,
  ).length;
  const ageAtClose = entry ? Date.now() - entry.t0 : 0;
  const daemonOpenAtClose = daemonOpen(session, rig.attachedAt);
  const closedAt = Date.now();
  await clickMenuItem(app, "menu-close-pane");
  const gone = await steps.step(`premise: ⌘W closes pane ${pane}`, RELEASE_BOUND, async () => {
    await pollUntil(
      `${pane - 1} panes drawn`,
      RELEASE_BOUND,
      () => paneCount(win),
      (shown) => shown === pane - 1,
    );
  });
  const left = () => Math.max(0, closedAt + RELEASE_BOUND - Date.now());
  const detail = (now: Occupancy) =>
    `${requestLine(entry)}, age at the close ${ageAtClose} ms, ${entry && entry.tEnd === null ? `still pending ${Date.now() - entry.t0} ms after the send` : "ended"}; occupancy before the close: ${occupancyText(before)}; after: ${occupancyText(now)}`;
  if (gone) {
    await steps.step(
      `part 1: closing pane ${pane} ends its ${held ? "held " : ""}/language request within ${RELEASE_BOUND} ms`,
      RELEASE_BOUND,
      async () => {
        await pollUntil(
          "the request ended",
          left(),
          () => Promise.resolve(ended(entry)),
          (done) => done,
        ).catch(() => {
          throw new Error(
            `the request did not end in ${RELEASE_BOUND} ms: ${detail(occupancy(1))}`,
          );
        });
      },
    );
    // The pane's stream goes with it; a held request goes too.
    const fall = held ? 2 : 1;
    await steps.step(
      `part 1: closing pane ${pane} frees its stream${held ? " and its request" : ""} within ${RELEASE_BOUND} ms`,
      RELEASE_BOUND,
      async () => {
        let now = before;
        await pollUntil(
          "what the window holds fell",
          left(),
          () => {
            now = occupancy(1);
            return Promise.resolve(holding(before) - holding(now));
          },
          (dropped) => dropped >= fall,
        ).catch(() => {
          throw new Error(
            `what the window holds fell by ${holding(before) - holding(now)}, not by ${fall}: ${detail(now)}`,
          );
        });
      },
    );
    if (held) await daemonSawCut("part 1", "pane close", daemonOpenAtClose, closedAt);
    // The daemon's side of the /end the close sent: answered with 200, not cut.
    await steps.step(
      `part 1: the daemon answered the /end of pane ${pane} (status 200) and its connection was not cut`,
      RELEASE_BOUND + 2_000,
      async () => {
        const base = `/api/session/${encodeURIComponent(session)}/end`;
        const end = () =>
          rig.relay.requests.find(
            (request) =>
              request.method === "POST" && request.path === base && request.seenAt >= closedAt - 50,
          );
        await pollUntil(
          "the daemon's answer to /end",
          closedAt + RELEASE_BOUND + 2_000 - Date.now(),
          () => Promise.resolve(end()),
          (found) => found !== undefined && found.answeredAt !== null,
        ).catch(() => {
          const found = end();
          throw new Error(
            found
              ? `the daemon has not answered ${requestName(found)} (connection ${found.connection}) ${Date.now() - found.seenAt} ms after it was sent${found.cutAt === null ? "" : `; the host cut its connection ${found.cutAt - found.seenAt} ms after it was sent`}`
              : "the daemon saw no POST /end after the pane's close",
          );
        });
        const found = end() as RelayRequest;
        console.log(tableRow("part 1", "pane close", found, closedAt));
        if (found.status !== 200 || found.cutAt !== null)
          throw new Error(
            `${requestName(found)}: status ${String(found.status)}, ${found.cutAt === null ? "not cut" : "cut by the host"}; the /end completes on its pane's close`,
          );
      },
    );
    // ⌘W posts `/end` and drops the pane in one tick: the end is a request that can change the
    // session, so the close does not cancel it.
    const sender = `pane ${pane}`;
    await steps.step(
      `part 1: the /end sent as pane ${pane} closed is answered, not cancelled`,
      RELEASE_BOUND + 2_000,
      async () => {
        const end = () =>
          net.tracked.find(
            (item) =>
              item.win === 1 &&
              item.method === "POST" &&
              item.path === `/api/session/${session}/end` &&
              item.sender === sender,
          );
        await pollUntil(
          "the /end settled",
          RELEASE_BOUND + 2_000,
          () => Promise.resolve(end()),
          (found) => found !== undefined && found.tEnd !== null,
        ).catch(() => {
          throw new Error(`no /end from ${sender} settled: ${JSON.stringify(end() ?? null)}`);
        });
        if (end()?.outcome !== "ok") throw new Error(`the /end ended ${String(end()?.outcome)}`);
      },
    );
  }
  console.log(
    `close_and_cancel: part 1 — ${requestLine(entry)}: age at the close ${ageAtClose} ms; occupancy before the close: ${occupancyText(before)}; ${RELEASE_BOUND} ms after: ${occupancyText(occupancy(1))}`,
  );
  return { pane, session, entry, held, languageHeld };
}

// ── part 2: the deadline
// ──────────────────────────────────────────────────────────────────────────

export async function deadlineHolds(
  win: Page,
  api: Session,
  large: string,
  launch: Launch,
  windowId: number,
): Promise<void> {
  if (DEADLINE_MS === null) {
    console.log(
      "close_and_cancel: deadline part skipped (DEADLINE_MS is unset: the value stage 4's deadline card names)",
    );
    return;
  }
  const deadline = DEADLINE_MS;
  await grow(api, large, launch);
  const pane = (await paneCount(win)) + 1;
  // /language has no deadline in the table: this part gives its family one, as the table is the
  // page's own.
  await setLanguageDeadline(win, deadline);
  const entry = await attachAndHold(win, 1, pane, large, true);
  const sentAt = entry?.t0 ?? Date.now();
  const timedOut = () => tagged(traceOf(launch, windowId), Signal.REQUEST_TIMED_OUT, pane);
  await steps.step(
    `part 2: the held /language request ends at the ${deadline} ms deadline with the typed timeout`,
    deadline + RELEASE_BOUND,
    async () => {
      await pollUntil(
        "REQUEST_TIMED_OUT in the window's trace",
        deadline + RELEASE_BOUND - (Date.now() - sentAt),
        () => Promise.resolve(timedOut()),
        (records) => records.length > 0,
      ).catch(() => {
        throw new Error(
          `no REQUEST_TIMED_OUT for pane ${pane} ${Date.now() - sentAt} ms after the send (deadline ${deadline} ms); ${requestLine(entry)} ${entry && entry.tEnd === null ? `still pending ${Date.now() - entry.t0} ms` : "ended"}`,
        );
      });
      const record = timedOut()[0];
      const at = Date.parse(record.wall) - sentAt;
      if (record.payload.route_family !== "language")
        throw new Error(
          `REQUEST_TIMED_OUT names route_family ${String(record.payload.route_family)}, not language`,
        );
      if (record.payload.deadline_ms !== deadline)
        throw new Error(
          `REQUEST_TIMED_OUT names deadline_ms ${String(record.payload.deadline_ms)}, not ${deadline}`,
        );
      if (Math.abs(at - deadline) > RELEASE_BOUND)
        throw new Error(
          `REQUEST_TIMED_OUT was written ${at} ms after the send, not within ${RELEASE_BOUND} ms of the ${deadline} ms deadline`,
        );
      console.log(
        `close_and_cancel: part 2 — REQUEST_TIMED_OUT for pane ${pane} written ${at} ms after the send (deadline ${deadline} ms, route_family ${String(record.payload.route_family)})`,
      );
    },
  );
  await steps.step(
    "part 2: the timed-out request is not sent again in a loop",
    deadline + RELEASE_BOUND,
    async () => {
      await sleep(deadline);
      const sent = net.tracked.filter(
        (item) =>
          item.win === 1 &&
          item.method === "GET" &&
          item.path === languagePath(large) &&
          item.t0 >= sentAt,
      ).length;
      const timeouts = timedOut().length;
      console.log(
        `close_and_cancel: part 2 — pane ${pane}'s state after the timeout: ${JSON.stringify(await paneState(win, pane))}; ${sent} /language request(s) seen from the window, ${timeouts} REQUEST_TIMED_OUT in the trace over ${Date.now() - sentAt} ms`,
      );
      if (sent > 1 || timeouts > 1)
        throw new Error(
          `${sent} /language request(s) and ${timeouts} REQUEST_TIMED_OUT for pane ${pane} in ${Date.now() - sentAt} ms: the request is retried`,
        );
    },
  );
  await setLanguageDeadline(win, null);
}

// ── the trace after the app has closed
// ────────────────────────────────────────────────────────────

export function traceChecks(launch: Launch, windowId: number, closed: Closed | null): void {
  if (!closed) return;
  const records = traceOf(launch, windowId);
  const streamClosed = records.filter(
    (record) =>
      record.name === String(Signal.STREAM_CLOSED) && record.payload.session_id === closed.session,
  );
  const paneClosed = tagged(records, Signal.PANE_CLOSED, closed.pane);
  const cancelled = tagged(records, Signal.REQUEST_CANCELLED, closed.pane);
  const ofFamily = (family: string) =>
    cancelled.filter(
      (record) => record.payload.route_family === family && record.payload.reason === "pane_closed",
    );
  console.log(
    `close_and_cancel: trace — PANE_CLOSED for pane ${closed.pane} ${paneClosed.length}; STREAM_CLOSED for its session ${streamClosed.length} (reported, not judged: closePaneNow drops the controller, whose stream closes without closeStreamOnEnd, so the tag is not written for a closed pane today); REQUEST_CANCELLED for pane ${closed.pane} ${cancelled.length} (${cancelled.map((record) => String(record.payload.route_family)).join(", ") || "none"})`,
  );
  const verdict = (name: string, holds: boolean, why: string) =>
    steps.verdicts.push({ name, bound: 0, ms: 0, ok: holds, why, streams: "" });
  verdict(
    `the trace holds PANE_CLOSED for pane ${closed.pane}`,
    paneClosed.length === 1,
    `window-${windowId}.jsonl holds ${paneClosed.length}`,
  );
  // The host owns the request, so its account of the cancel is the evidence; the /end the close
  // sent is session-family and must not be in it.
  if (closed.held) {
    verdict(
      `the trace holds one REQUEST_CANCELLED (pane_closed, language) for each of pane ${closed.pane}'s ${closed.languageHeld} held /language request(s)`,
      closed.languageHeld >= 1 && ofFamily("language").length === closed.languageHeld,
      `window-${windowId}.jsonl holds ${ofFamily("language").length} of ${cancelled.length}`,
    );
    verdict(
      `the trace holds no REQUEST_CANCELLED for the /end of pane ${closed.pane}`,
      ofFamily("session").length === 0,
      `window-${windowId}.jsonl holds ${ofFamily("session").length}`,
    );
  }
}
