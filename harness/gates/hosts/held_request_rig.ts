// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Page } from "playwright";
import { languagePath } from "../../library/language_record_sizing";
import type { DaemonWatch, RelayRequest } from "../../library/daemon_relay_contract";
import { paneState, splitPane, startAttach } from "../../library/pane_driving";
import { chromiumConnections } from "../../library/process_lookup";
import { Network, isTurnPost, pendingLine, type Tracked } from "../../library/request_tracker";
import { Steps, pollUntil, sleep } from "../../library/step_verdicts";
import { ATTACH_BOUND } from "../../library/streaming_sessions";

export const DEADLINE_MS = process.env.DEADLINE_MS ? Number(process.env.DEADLINE_MS) : null;
export const RELEASE_BOUND = 2_000;
export const HOLD_MS = 1_000;
export const TARGET_S = Math.max(
  15,
  DEADLINE_MS === null ? 0 : Math.ceil((DEADLINE_MS * 2) / 1000),
);

export const net = new Network();
export const rig = {
  relay: undefined as unknown as DaemonWatch,
  origin: "",
  port: "",
  attachedAt: 0,
};
export const waiting = () =>
  net
    .pendingNow()
    .filter((entry) => !isTurnPost(entry))
    .map((entry) => pendingLine(entry));
export const steps = new Steps(() => `${net.streamsOpen().length} streams open`, waiting);

export const routeOf = (request: RelayRequest) => request.path.split("?")[0];
export const requestName = (request: RelayRequest) => `${request.method} ${routeOf(request)}`;

export function daemonOpen(session: string, since: number): RelayRequest[] {
  const base = `/api/session/${encodeURIComponent(session)}`;
  return rig.relay
    .open()
    .filter(
      (request) =>
        request.seenAt >= since &&
        (request.path === base ||
          request.path.startsWith(`${base}/`) ||
          request.path.startsWith(`${base}?`)),
    );
}

export function tableRow(part: string, action: string, request: RelayRequest, at: number): string {
  const cut =
    request.cutAt === null ? "NOT cut" : `cut ${request.cutAt - at} ms after the ${action}`;
  const answered =
    request.answeredAt === null
      ? "unanswered"
      : `answered ${request.answeredAt - request.seenAt} ms after it was sent${request.status === null ? "" : `, status ${request.status}`}`;
  return `close_and_cancel: daemon side, ${part} — ${requestName(request)} | connection ${request.connection} | open ${at - request.seenAt} ms at the ${action} | ${cut} | ${answered}`;
}

export async function daemonSawCut(
  part: string,
  action: string,
  open: RelayRequest[],
  at: number,
): Promise<void> {
  await steps.step(
    `${part}: the daemon saw the connection of each of its ${open.length} open request(s) close within ${RELEASE_BOUND} ms of the ${action}`,
    RELEASE_BOUND,
    async () => {
      if (open.length === 0)
        throw new Error(
          `the daemon held no open request of the session when the ${action} came, so nothing was shown cut`,
        );
      const uncut = () => open.filter((request) => request.cutAt === null);
      await pollUntil(
        "the daemon's sockets cut",
        Math.max(0, at + RELEASE_BOUND - Date.now()),
        () => Promise.resolve(uncut()),
        (left) => left.length === 0,
      ).catch(() => {
        throw new Error(
          `${uncut()
            .map(
              (request) =>
                `${requestName(request)} (connection ${request.connection}, open ${at - request.seenAt} ms at the ${action}) is still open ${Date.now() - at} ms after it`,
            )
            .join("; ")}: the host did not cut its socket to the daemon`,
        );
      });
    },
  );
  for (const request of open) console.log(tableRow(part, action, request, at));
}

export interface Occupancy {
  chromium: number;
  streams: number;
  pending: number;
}

export function occupancy(win: number): Occupancy {
  return {
    chromium: chromiumConnections(rig.port),
    streams: net.streamsOpen(win).length,
    pending: net.pendingNow(win).filter((entry) => !isTurnPost(entry)).length,
  };
}

export const holding = (pool: Occupancy) => pool.streams + pool.pending;
export const occupancyText = (pool: Occupancy) =>
  `${pool.streams} stream(s) open in the window, ${pool.pending} other request(s) pending, ${pool.chromium} Chromium connection(s) to the daemon`;

const seen = (win: number, session: string, since: number): Tracked | undefined =>
  net.tracked.find(
    (entry) =>
      entry.win === win &&
      entry.method === "GET" &&
      entry.path === languagePath(session) &&
      entry.t0 >= since,
  );

export const ended = (entry: Tracked | undefined) => entry === undefined || entry.tEnd !== null;

export const requestLine = (entry: Tracked | undefined) =>
  entry ? `${entry.method} ${entry.path}` : "no /language request";

export async function attachAndHold(
  win: Page,
  no: number,
  pane: number,
  session: string,
  held: boolean,
): Promise<Tracked | undefined> {
  const since = Date.now();
  rig.attachedAt = since;
  if (pane > 1) await splitPane(win, pane);
  await startAttach(win, pane, session);
  await steps.step(
    `premise: w${no} pane ${pane} attaches ${held ? "the large" : "the small"} session`,
    ATTACH_BOUND,
    async () => {
      await pollUntil(
        `w${no} pane ${pane} bound`,
        ATTACH_BOUND,
        () => paneState(win, pane),
        (state) => state?.sessionId === session,
      );
    },
  );
  const entry = await pollUntil(
    `w${no} pane ${pane}'s /language request sent`,
    held ? ATTACH_BOUND : 1_500,
    () => Promise.resolve(seen(no, session, since)),
    (found) => found !== undefined,
  ).catch(() => undefined);
  if (held) {
    await steps.step(
      `premise: w${no} pane ${pane}'s /language request is held ${HOLD_MS} ms`,
      ATTACH_BOUND + HOLD_MS,
      async () => {
        if (!entry)
          throw new Error(
            `no GET ${languagePath(session)} was sent from the window within ${ATTACH_BOUND} ms of the attach`,
          );
        await sleep(HOLD_MS);
        if (entry.tResponse !== null)
          throw new Error(
            `the request was answered ${entry.tResponse - entry.t0} ms after it was sent: the record is too small for this machine (the answer was to take about ${TARGET_S} s)`,
          );
      },
    );
  }
  return entry;
}
