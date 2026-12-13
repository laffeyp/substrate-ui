// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { DaemonWatch } from "../../library/daemon_relay_contract";
import { isTurnPost, type Network, type Tracked } from "../../library/request_tracker";
import { languagePath } from "../../library/language_record_sizing";

/** A request that took this long to answer while a language request was outstanding "waited behind
 *  it" (sprint 657: every step settles in under 400 ms with a free connection). */
const WAITED_MS = 1_000;

// ── the language requests of the large pane
// ────────────────────────────────────────────────────────

export const languageRequests = (network: Network, session: string): Tracked[] =>
  network.tracked.filter((entry) => entry.method === "GET" && entry.path === languagePath(session));
export const heldMs = (entry: Tracked) => (entry.tEnd ?? Date.now()) - entry.t0;

/** The most /language requests the large pane had outstanding at once. */
export function peakHeld(requests: Tracked[]): number {
  const edges = requests
    .flatMap(
      (entry) =>
        [
          [entry.t0, 1],
          [entry.tEnd ?? Date.now(), -1],
        ] as const,
    )
    .sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  let now = 0;
  let peak = 0;
  for (const [, delta] of edges) {
    now += delta;
    peak = Math.max(peak, now);
  }
  return peak;
}

/** Requests, other than turn POSTs and /language itself, sent while a language request was
 *  outstanding that took a second or more to answer: an editor read or a pane attach waiting behind
 *  it. */
export function waitedBehind(network: Network, requests: Tracked[]): Tracked[] {
  return network.tracked.filter(
    (entry) =>
      !requests.includes(entry) &&
      !isTurnPost(entry) &&
      requests.some((lang) => entry.t0 >= lang.t0 && entry.t0 <= (lang.tEnd ?? Date.now())) &&
      (entry.tResponse ?? Date.now()) - entry.t0 >= WAITED_MS,
  );
}

/** The /language requests as the daemon's socket saw them: the host's own connection to the daemon,
 * which neither Chromium nor the page sees. */
export const daemonLanguage = (relay: DaemonWatch | null, session: string) =>
  (relay?.requests ?? []).filter(
    (entry) => entry.method === "GET" && entry.path.split("?")[0] === languagePath(session),
  );

export function printDaemonSide(relay: DaemonWatch | null, session: string, mark: number): void {
  const seen = daemonLanguage(relay, session);
  console.log(
    `language_load: /language requests at the daemon's socket — ${seen.length} seen${relay ? `; ${relay.describe()}` : ""}`,
  );
  for (const entry of seen) {
    console.log(
      `  GET ${entry.path.split("?")[0]} seen +${entry.seenAt - mark} ms, first byte ${entry.answeredAt === null ? "never" : `+${entry.answeredAt - entry.seenAt} ms`}, status ${entry.status ?? "none"}, ${entry.complete ? "whole" : "not whole"}${entry.cutAt === null ? "" : `, cut by the host +${entry.cutAt - entry.seenAt} ms`}`,
    );
  }
}

export function printLanguage(network: Network, session: string, mark: number): void {
  const requests = languageRequests(network, session);
  console.log(
    `language_load: /language requests of the large pane — ${requests.length} sent, at most ${peakHeld(requests)} outstanding at once`,
  );
  for (const entry of requests) {
    console.log(
      `  GET ${entry.path} sent +${entry.t0 - mark} ms, answered ${entry.tResponse === null ? "never" : `+${entry.tResponse - entry.t0} ms`}, ended ${entry.tEnd === null ? "no" : `+${entry.tEnd - entry.t0} ms`}, held ${heldMs(entry)} ms`,
    );
  }
  const ended = requests
    .filter((entry) => entry.tEnd !== null)
    .sort((left, right) => (left.tEnd as number) - (right.tEnd as number));
  if (requests.length >= 2 && ended.length >= 2)
    console.log(
      `language_load: request ${requests.indexOf(ended[0]) + 1} of ${requests.length} (in the order sent) finished first`,
    );
}

/** The longest a request of the large pane's /language held a connection. */
export const longest = (requests: Tracked[]) => Math.max(0, ...requests.map(heldMs));
