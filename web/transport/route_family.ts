// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/transport/route_family.ts — what a request to the daemon is called, how long it may take, and
// whether it outlives its pane (sprint 692, connection refactor stage 4).
//
// Every request the window sends in Electron runs in its window host
// (web/transport/pane_port_client.ts for a pane's, web/transport/window_link.ts for the window's
// own). Each now has a deadline, and a pane's close cancels the ones that only read. Three facts
// about a request decide both, and this module is the one place that states them:
//   - its route family, the vocabulary's closed set (REQUEST_TIMED_OUT and REQUEST_CANCELLED name
//     it), read off the path;
//   - its deadline in milliseconds, or none, per family (`ROUTE_DEADLINES_MS`);
//   - whether it completes when its pane closes (`completesOnClose`).
//
// The deadline of a family and what it rests on (all measured on this machine, Apple M5 Max, from
// source, BLACKBOARD 2026-12-05; "inventory" is
// process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md):
//
//   family     deadline  grounds
//   session    30 s      GET/PATCH/POST of a session's manifest, end, interrupt, create, rename.
//              Card 688: all 16 control rows answered
//                        under 5 s with six streaming panes, `/end` in 173 ms. 30 s is six times
//                        that ceiling and is the default `FetchOpts.timeoutMs` documents
//                        (web/transport/substrate_client.ts: "default 30 s").
//   workspace  30 s      GET/POST /api/workspaces, /api/sessions/by-workspace: the recents list and
//              a folder's classification, inside
//                        card 688's 5 s ceiling.
//   models     30 s      GET /api/models: the roster (Ollama tags, CLIs on PATH); inside card 688's
//              5 s ceiling.
//   bundles    30 s      GET /api/bundles: inside card 688's 5 s ceiling.
//   assays     30 s      GET /api/assays, /api/assay/<name>: inside card 688's 5 s ceiling.
//   topology   30 s      GET topology_graph (0.42 s on the dev record after card 649),
//              /api/validate, /api/applications.
//   mcp        30 s      the session's MCP calls; no measurement of its own, the same ceiling as
//              the short routes (the
//                        daemon answers 117 to 350 requests a second, card 666).
//   runs       30 s      GET /runs, POST /runs/<id>/stop: stop 510 ms on an ended run (card 670);
//              /runs polls every 2 s.
//   tasks      30 s      GET /tasks, POST /tasks/<id>/stop: 45 to 59 ms (card 670); /tasks polls
//              every 3 s.
//   children   30 s      GET /children, polled every 500 ms while a delegate call is open; inside
//              the 5 s ceiling.
//   cli        30 s      the sign-in card's status probe, pty start, stdin and close. The server
//              bounds the probe itself at 5 s
//                        (`cli_status`, server.py: `timeout: float = 5.0`); the stand-in CLI
//                        answered in 70 to 363 ms (card 671).
//   files      120 s     the editor's list, read, lines, bytes, search, replace, find and write.
//              These grow with the file or the
//                        workspace: whole-file reads have no size bound (`workspace_read`), so a
//                        large file is the one place a short route is slow. Measured with a 3 MiB
//                        file and a 100,000-line file: tree 458 ms, file 300 ms, search 458 ms
//                        (card 690, `gate:write-rate`). 120 s is four times the other families'
//                        bound, chosen not derived: no file larger than those was timed. Revisit
//                        when one is.
//   diff       120 s     GET /diff, a git diff of the workspace: the same size dependence as files.
//   records    120 s     GET /api/records, /api/records/<name>/...: a projection reads the record's
//              frames; 0.42 s for topology_graph
//                        on the dev record, more on a long one. The same bound as files, for the
//                        same reason.
//   turn       none      POST .../turn answers when the turn parks (server.py `turn_sync`), so a
//              five-minute turn holds it five
//                        minutes by design. What bounds it instead: the turn itself (it parks or
//                        ends), /interrupt and /end (the daemon answers the POST when the turn
//                        stops), the pane's close (see `completesOnClose`: it is not cancelled,
//                        because /end then ends it), and the window host's stop with the window.
//   language   none      GET .../language over a long record takes 128.5 s on 370 MB and 234.8 s on
//              559 MB (cards 648 and 663), so
//                        no value short of the answer is right. What bounds it instead: the daemon
//                        shares one computation per (session, record size) (card 648), the pane's
//                        close cancels the request (the host aborts the socket), and the host's
//                        stop with the window.
//   other      30 s      a path the closed set has no name for (not under /api/session and matching
//              no rule below): the daemon routes
//                        none today, so a request with this family is a call to a route that does
//                        not exist or is not yet named. It had the `session` family's 30 s when it
//                        was filed there; a route the app starts to use gets its own family.
//   stream     30 s      the deadline of a stream's open (the connect, its retries and the response
//              head), the host's
//                        `STREAM_OPEN_DEADLINE_MS`. An open stream has none: it is long by design
//                        and ends with its pane, its window, or the record's `end` event.
//
// A caller that names its own `timeoutMs` (`FetchOpts`) has that instead of the family's.
//
// The table is a plain object, and it is on `window.__routeDeadlines` so a gate can set one
// family's value (close_and_cancel.ts `DEADLINE_MS`, which holds a /language request to a deadline
// the table gives it none of), as `window.__vm` is the gates' door to the controllers.

import { RequestCancelledRouteFamily, RequestTimedOutRouteFamily } from "../vocabulary/signals.gen";

export type RouteFamily = RequestTimedOutRouteFamily;

const SHORT_MS = 30_000;
const SIZED_MS = 120_000;

/** Milliseconds a request of the family may take from the call, or null for none. */
export const ROUTE_DEADLINES_MS: Record<RouteFamily, number | null> = {
  [RequestTimedOutRouteFamily.SESSION]: SHORT_MS,
  [RequestTimedOutRouteFamily.WORKSPACE]: SHORT_MS,
  [RequestTimedOutRouteFamily.MODELS]: SHORT_MS,
  [RequestTimedOutRouteFamily.BUNDLES]: SHORT_MS,
  [RequestTimedOutRouteFamily.ASSAYS]: SHORT_MS,
  [RequestTimedOutRouteFamily.TOPOLOGY]: SHORT_MS,
  [RequestTimedOutRouteFamily.MCP]: SHORT_MS,
  [RequestTimedOutRouteFamily.RUNS]: SHORT_MS,
  [RequestTimedOutRouteFamily.TASKS]: SHORT_MS,
  [RequestTimedOutRouteFamily.CHILDREN]: SHORT_MS,
  [RequestTimedOutRouteFamily.CLI]: SHORT_MS,
  [RequestTimedOutRouteFamily.FILES]: SIZED_MS,
  [RequestTimedOutRouteFamily.DIFF]: SIZED_MS,
  [RequestTimedOutRouteFamily.RECORDS]: SIZED_MS,
  [RequestTimedOutRouteFamily.TURN]: null,
  [RequestTimedOutRouteFamily.LANGUAGE]: null,
  [RequestTimedOutRouteFamily.STREAM]: SHORT_MS,
  [RequestTimedOutRouteFamily.OTHER]: SHORT_MS,
};

if (typeof window !== "undefined")
  (window as unknown as { __routeDeadlines: typeof ROUTE_DEADLINES_MS }).__routeDeadlines =
    ROUTE_DEADLINES_MS;

/** The vocabulary's cancelled-family value for a family: the two enums hold the same names. */
export const cancelledFamily = (family: RouteFamily): RequestCancelledRouteFamily =>
  family as string as RequestCancelledRouteFamily;

const Fam = RequestTimedOutRouteFamily;

/** What follows `/api/session/<id>` decides the family, first matching rule. `rest` is "" for the
 * session itself. */
const SESSION_RULES: ReadonlyArray<readonly [RegExp, RouteFamily]> = [
  [/^\/turn$/, Fam.TURN],
  [/^\/language$/, Fam.LANGUAGE],
  [/^\/(events|files\/watch)$/, Fam.STREAM],
  [/^\/diff$/, Fam.DIFF],
  [/^\/children$/, Fam.CHILDREN],
  [/^\/mcp$/, Fam.MCP],
  [/^\/tasks(\/|$)/, Fam.TASKS],
  [/^\/runs(\/|$)/, Fam.RUNS],
  [/^\/(files|file|lines|bytes|search)(\/|$)/, Fam.FILES],
];

/** The rest of the daemon's routes, by the whole path (query removed), first matching rule. */
const ROUTE_RULES: ReadonlyArray<readonly [RegExp, RouteFamily]> = [
  [/^\/api\/(sessions\/by-workspace|workspaces)$/, Fam.WORKSPACE],
  [/^\/api\/records\/by-path\/events$/, Fam.STREAM],
  [/^\/api\/records\/[^/]+\/topology_graph$/, Fam.TOPOLOGY],
  [/^\/api\/(records(\/|$)|resolve_child$)/, Fam.RECORDS],
  [/^\/api\/cli\/.*\/pty\/stream\//, Fam.STREAM],
  [/^\/api\/cli\//, Fam.CLI],
  [/^\/api\/(assays$|assay\/)/, Fam.ASSAYS],
  [/^\/api\/models$/, Fam.MODELS],
  [/^\/api\/bundles$/, Fam.BUNDLES],
  [/^\/api\/(diff|worktree_diff)$/, Fam.DIFF],
  [/^\/api\/(topology\/|validate$|build$|applications$|agent$|runs\/clear$)/, Fam.TOPOLOGY],
];

const firstMatch = (
  rules: ReadonlyArray<readonly [RegExp, RouteFamily]>,
  text: string,
): RouteFamily | undefined => rules.find(([rule]) => rule.test(text))?.[1];

/** The route family of `path` (the request line's path and query; the method does not matter to the
 *  family). A session's own routes that no rule names (`/api/session`, a session's manifest, end,
 *  interrupt, rename) are `session`. A path outside the closed set is `other`: the set is the
 *  vocabulary's and a new name is its own change. */
export function routeFamily(path: string): RouteFamily {
  const at = path.indexOf("?");
  const route = at < 0 ? path : path.slice(0, at);
  if (route === "/api/session") return Fam.SESSION;
  const session = /^\/api\/session\/[^/]+(\/.*)?$/.exec(route);
  if (session) return firstMatch(SESSION_RULES, session[1] ?? "") ?? Fam.SESSION;
  return firstMatch(ROUTE_RULES, route) ?? Fam.OTHER;
}

/** The deadline of a request: the caller's `timeoutMs` when it names one, else its family's; null
 * for none. */
export function deadlineOf(family: RouteFamily, callerMs?: number): number | null {
  return callerMs !== undefined ? callerMs : ROUTE_DEADLINES_MS[family];
}

/** POSTs that only read: a search plans and reads, a validate checks. Every other request that is
 *  not a GET can change the daemon's state (a turn, an end, an interrupt, a stop, a rename, a
 *  write, a replace, a created session or workspace, a pty). */
const READING_POSTS = /^\/api\/session\/[^/]+\/search$|^\/api\/validate$/;

/** True when the request completes when its pane closes: it can change a session or the workspace,
 *  so cancelling it would leave the daemon having been asked and the window not knowing. ⌘W posts
 *  `/end` and drops the pane in one tick (App.tsx `closePaneNow`), and the `/end` must reach the
 *  daemon and be answered. Reads and streams are cancelled: a GET, and the POSTs that only read. */
export function completesOnClose(method: string, path: string): boolean {
  if (method === "GET") return false;
  const at = path.indexOf("?");
  return !(method === "POST" && READING_POSTS.test(at < 0 ? path : path.slice(0, at)));
}
