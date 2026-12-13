// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { ElectronApplication, Page } from "playwright";
import { routeFamily } from "../../../web/transport/route_family";
import {
  RequestCancelledReason,
  RequestTimedOutRouteFamily,
  Signal,
} from "../../../web/vocabulary/signals.gen";
import { grow, languagePath } from "../../library/language_record_sizing";
import type { Launch } from "../../library/launch";
import { clickMenuItem, setHandleContentSize } from "../../library/main_process_driving";
import { writtenRecords } from "../../library/trace_reading";
import { waitForApp } from "../../library/window_reading";
import { chromiumConnections } from "../../library/process_lookup";
import { READ_BOUND, pollUntil, sleep } from "../../library/step_verdicts";
import { ATTACH_BOUND, type Session } from "../../library/streaming_sessions";
import {
  HOLD_MS,
  RELEASE_BOUND,
  attachAndHold,
  daemonOpen,
  daemonSawCut,
  net,
  occupancy,
  occupancyText,
  requestLine,
  rig,
  steps,
} from "./held_request_rig";

// ── part 3: a window reload
// ───────────────────────────────────────────────────────────────────────

async function openSecondWindow(app: ElectronApplication): Promise<{ page: Page; id: number }> {
  const arrived = new Promise<Page>((resolve) => app.once("window", resolve));
  await clickMenuItem(app, "menu-new-window");
  const page = await arrived;
  net.watch(page, rig.origin, 2);
  await net.watchClient(page, 2);
  await waitForApp(page);
  const handle = await app.browserWindow(page);
  const id = await handle.evaluate((window) => (window as unknown as { id: number }).id);
  await setHandleContentSize(handle);
  return { page, id };
}

export async function reloadReleases(
  app: ElectronApplication,
  launch: Launch,
  api: Session,
  large: string,
): Promise<void> {
  const second = await openSecondWindow(app);
  await grow(api, large, launch);
  const base = occupancy(1).chromium;
  const entry = await attachAndHold(second.page, 2, 1, large, true);
  const before = occupancy(2);
  // What the page had in flight when it was reloaded: its record stream and its held request. The
  // reloaded page restores its pane and asks again, so the pool is full again afterwards; what the
  // reload must release is the old page's own connections.
  const old = net.tracked.filter(
    (item) =>
      item.win === 2 &&
      item.tEnd === null &&
      (item.type === "eventsource" || item.path === languagePath(large)),
  );
  // Closing the old page's ports ends what the host holds for it (the pane link's close cancels a
  // read, as the window link's cancels all); the tracker marks the old document's entries ended at
  // the reload, so this step reads the page's own end, not the host's.
  const daemonOpenAtReload = daemonOpen(large, rig.attachedAt);
  const startedAt = Date.now();
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.fromId(id)?.webContents.reload();
  }, second.id);
  await steps.step(
    `part 3: reloading the window that holds ${requestLine(entry)} ends the old page's ${old.length} connection(s) within ${RELEASE_BOUND} ms`,
    RELEASE_BOUND,
    async () => {
      const open = () => old.filter((item) => item.tEnd === null);
      await pollUntil(
        "the old page's requests ended",
        RELEASE_BOUND,
        () => Promise.resolve(open()),
        (still) => still.length === 0,
      ).catch(() => {
        throw new Error(
          `${open()
            .map((item) => `${item.method} ${item.path} pending ${Date.now() - item.t0} ms`)
            .join(
              ", ",
            )} still open ${RELEASE_BOUND} ms after the reload; Chromium held ${base} before the window attached, ${before.chromium} with it holding ${old.length}, ${chromiumConnections(rig.port)} after (${occupancyText(occupancy(2))})`,
        );
      });
      console.log(
        `close_and_cancel: part 3 — ${requestLine(entry)} held ${startedAt - (entry?.t0 ?? startedAt)} ms at the reload; the old page's ${old.length} connection(s) ended ${Math.max(...old.map((item) => (item.tEnd ?? startedAt) - startedAt))} ms after it; Chromium connections: ${base} before the window attached, ${before.chromium} holding them, ${chromiumConnections(rig.port)} after (the reloaded page restores its pane and asks again)`,
      );
    },
  );
  await daemonSawCut("part 3", "reload", daemonOpenAtReload, startedAt);
  await windowCloseReleases(app, launch, second, large, startedAt);
  net.markClosed(2);
  await pollUntil(
    "window 2's connections released",
    READ_BOUND,
    () => Promise.resolve(chromiumConnections(rig.port)),
    (count) => count <= base,
  ).catch(() => undefined);
}

// ── part 4: closing the window (sprint 697)
// ───────────────────────────────────────────────────────

interface MainRecord {
  name: string;
  window_id: number | null;
  payload: Record<string, unknown>;
}

/** The launch's main.jsonl as written so far. */
const mainTrace = (launch: Launch) => writtenRecords<MainRecord>(launch, "main.jsonl");

const windowClosedTags = (launch: Launch, windowId: number) =>
  mainTrace(launch).filter(
    (record) =>
      record.name === String(Signal.REQUEST_CANCELLED) &&
      record.window_id === windowId &&
      record.payload.reason === String(RequestCancelledReason.WINDOW_CLOSED),
  );

const families = (names: string[]) => [...names].sort().join(", ") || "none";

/** The reloaded page of window `second` has restored its pane and asks again: the window then
 *  closes. The daemon sees each of its open requests cut, and main's trace holds one
 *  REQUEST_CANCELLED (window_closed) for each, by route family. After the reload and before the
 *  close, main has written none: a page that navigated closes its ports as a closed window's do,
 *  and its window lives. */
async function windowCloseReleases(
  app: ElectronApplication,
  launch: Launch,
  second: { page: Page; id: number },
  session: string,
  reloadedAt: number,
): Promise<void> {
  const mine = () => daemonOpen(session, reloadedAt);
  const restored = await steps.step(
    "part 4: the reloaded page of window 2 asks the daemon again (its stream and its /language request)",
    ATTACH_BOUND,
    async () => {
      await pollUntil(
        "the reloaded page's requests",
        ATTACH_BOUND,
        () => Promise.resolve(mine().map((request) => routeFamily(request.path))),
        (found) =>
          found.includes(RequestTimedOutRouteFamily.STREAM) &&
          found.includes(RequestTimedOutRouteFamily.LANGUAGE),
      );
      await sleep(HOLD_MS);
    },
  );
  if (!restored) {
    await closeWindow(app, second);
    return;
  }
  const before = windowClosedTags(launch, second.id);
  await steps.step(
    "part 4: the reload wrote no REQUEST_CANCELLED (window_closed) for window 2",
    0,
    () => {
      if (before.length > 0)
        return Promise.reject(
          new Error(
            `main.jsonl holds ${before.length} REQUEST_CANCELLED (window_closed) for window ${second.id} before the window closed (${families(before.map((record) => String(record.payload.route_family)))}); the reload cancelled them and the window lives`,
          ),
        );
      return Promise.resolve();
    },
  );
  const open = mine();
  const closedAt = Date.now();
  await closeWindow(app, second);
  await daemonSawCut("part 4", "window close", open, closedAt);
  await steps.step(
    `part 4: main wrote one REQUEST_CANCELLED (window_closed) for each of the ${open.length} request(s) the window held, by route family, within ${RELEASE_BOUND} ms`,
    RELEASE_BOUND,
    async () => {
      const expected = open.map((request) => routeFamily(request.path));
      await pollUntil(
        "the tags in main.jsonl",
        Math.max(0, closedAt + RELEASE_BOUND - Date.now()),
        () => Promise.resolve(windowClosedTags(launch, second.id)),
        (tags) => tags.length >= expected.length,
      ).catch(() => {
        throw new Error(
          `main.jsonl holds ${windowClosedTags(launch, second.id).length} REQUEST_CANCELLED (window_closed) for window ${second.id} ${Date.now() - closedAt} ms after the close; the daemon held ${expected.length} (${families(expected)})`,
        );
      });
      const written = windowClosedTags(launch, second.id).map((record) =>
        String(record.payload.route_family),
      );
      console.log(
        `close_and_cancel: part 4 — the daemon held ${expected.length} request(s) open at the window close (${families(expected)}); main.jsonl holds ${written.length} REQUEST_CANCELLED (window_closed) for window ${second.id} (${families(written)}), each with window_id ${second.id} and no pane_id`,
      );
      if (families(written) !== families(expected))
        throw new Error(
          `the tags name route families ${families(written)}, the daemon held ${families(expected)}`,
        );
      const wrong = windowClosedTags(launch, second.id).filter(
        (record) => record.payload.window_id !== second.id || "pane_id" in record.payload,
      );
      if (wrong.length > 0)
        throw new Error(
          `${wrong.length} tag(s) with a payload other than window_id ${second.id} and no pane_id: ${JSON.stringify(wrong[0].payload)}`,
        );
    },
  );
}

async function closeWindow(
  app: ElectronApplication,
  second: { page: Page; id: number },
): Promise<void> {
  const handle = await app.browserWindow(second.page);
  await handle.evaluate((window) => {
    (window as unknown as { close(): void }).close();
  });
  await pollUntil(
    "window 2 closed",
    READ_BOUND,
    () => Promise.resolve(second.page.isClosed()),
    (closed) => closed,
  );
}
