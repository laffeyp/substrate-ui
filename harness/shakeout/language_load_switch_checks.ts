// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Language route timing and lens switch assertions.

import type { Page } from "playwright";
import { languageRequests } from "../gates/hosts/language_request_reading";
import type { Launch } from "../library/launch";
import {
  call,
  grow,
  languagePath,
  parseView,
  recordBytes,
} from "../library/language_record_sizing";
import { READ_BOUND, pollUntil, type Steps } from "../library/step_verdicts";
import { clickPane, sendFromPane } from "../library/pane_driving";
import type { Network } from "../library/request_tracker";
import type { Session } from "../library/streaming_sessions";

export const FLOOR_MS = 10_000;
export const EMPTY_MS = 100;
const CACHED_MS = 1_000;
const SHARED_FACTOR = 1.5;

export async function routeSwitchOn(
  api: Session,
  origin: string,
  launch: Launch,
  session: string,
  steps: Steps,
): Promise<void> {
  let firstMs = 0;
  await steps.step(
    "switch on: the first /language answer takes at least 10 s",
    600_000,
    async () => {
      const answer = await call(origin, "GET", languagePath(session));
      firstMs = answer.ms;
      console.log(
        `language_load: route, switch on — first answer ${answer.ms} ms, ${parseView(answer).lines.length} lines, ${answer.body.length} bytes (record ${recordBytes(launch, session)} bytes)`,
      );
      if (answer.status !== 200) throw new Error(`GET /language answered ${answer.status}`);
      if (answer.ms < FLOOR_MS)
        throw new Error(
          `the first answer took ${answer.ms} ms, under the ${FLOOR_MS} ms floor: the record is too small for this machine`,
        );
    },
  );
  if (firstMs < FLOOR_MS)
    throw new Error(
      `the record does not make /language take ${FLOOR_MS} ms (${firstMs} ms); no verdict`,
    );
  await steps.step(
    "switch on: a second request for the same record size is answered from the cache",
    CACHED_MS,
    async () => {
      const answer = await call(origin, "GET", languagePath(session));
      console.log(`language_load: route, switch on — same record size again ${answer.ms} ms`);
      if (answer.ms > CACHED_MS)
        throw new Error(`the second answer took ${answer.ms} ms, over ${CACHED_MS} ms`);
    },
  );
  const size = await grow(api, session, launch);
  await steps.step("switch on: requests sent together share one computation", 600_000, async () => {
    const started = Date.now();
    const pair = await Promise.all([
      call(origin, "GET", languagePath(session)),
      call(origin, "GET", languagePath(session)),
    ]);
    const wall = Date.now() - started;
    console.log(
      `language_load: route, switch on — record grown to ${size} bytes; two requests sent together answered in ${pair[0].ms} ms and ${pair[1].ms} ms (${wall} ms wall; one answer took ${firstMs} ms)`,
    );
    if (wall > SHARED_FACTOR * firstMs)
      throw new Error(
        `the pair took ${wall} ms, over ${SHARED_FACTOR} times one answer (${firstMs} ms): the computation was not shared`,
      );
  });
  console.log(
    `language_load: the record grown to ${await grow(api, session, launch)} bytes; no cached view holds this size`,
  );
}

async function expectEmpty(origin: string, session: string, what: string): Promise<void> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const answer = await call(origin, "GET", languagePath(session));
    const view = parseView(answer);
    console.log(
      `language_load: route, ${what} — answer ${attempt}: ${answer.ms} ms, ${view.lines.length} lines, last_seq ${view.last_seq}`,
    );
    if (answer.status !== 200 || view.lines.length !== 0 || view.last_seq !== -1)
      throw new Error(
        `answer ${attempt} was not the empty view: ${answer.status} ${answer.body.slice(0, 120)}`,
      );
    if (answer.ms > EMPTY_MS)
      throw new Error(`answer ${attempt} took ${answer.ms} ms, over ${EMPTY_MS} ms`);
  }
}

export async function routeSwitchOff(origin: string, session: string, steps: Steps): Promise<void> {
  const patched = await call(origin, "PATCH", `/api/session/${encodeURIComponent(session)}`, {
    language: false,
  });
  if (patched.status !== 200)
    throw new Error(
      `PATCH language=false answered ${patched.status} ${patched.body.slice(0, 120)}`,
    );
  await steps.step("switch off: the route answers the empty view in under 100 ms", EMPTY_MS, () =>
    expectEmpty(origin, session, "switch off"),
  );
}

const lensText = (win: Page) =>
  win
    .locator('[data-lang="1"]')
    .first()
    .textContent({ timeout: 2_000 })
    .then((text) => text ?? "");

export async function lensDrawsOff(win: Page): Promise<void> {
  await pollUntil(
    "the lens header reads language off",
    READ_BOUND,
    () => lensText(win).catch(() => ""),
    (text) => text.includes("language off"),
  );
}

async function languageQuiet(session: string, net: Network): Promise<void> {
  const lastTouch = () =>
    Math.max(
      0,
      ...languageRequests(net, session).flatMap((entry) => [entry.t0, entry.tEnd ?? Date.now()]),
    );
  await pollUntil(
    "no /language request outstanding or recent",
    240_000,
    () =>
      Promise.resolve({
        open: languageRequests(net, session).filter((entry) => entry.tEnd === null).length,
        quiet: Date.now() - lastTouch(),
      }),
    (state) => state.open === 0 && state.quiet >= 600,
  );
}

const switchEnabled = (win: Page) =>
  win.evaluate<boolean | null>(
    "(function () { var c = window.__vm.get(1); return c ? c.snapshot().languageEnabled : null; })()",
  );

export async function toggleOffFromLens(
  win: Page,
  origin: string,
  session: string,
  steps: Steps,
  net: Network,
): Promise<void> {
  await steps.step(
    "the switch turned off from the lens header: the pane's switch reads off",
    READ_BOUND,
    async () => {
      await clickPane(win, 1);
      if (
        !(await win
          .locator('[data-lang="1"]')
          .first()
          .isVisible()
          .catch(() => false))
      )
        await sendFromPane(win, 1, "/language open");
      const lens = win.locator('[data-lang="1"]').first();
      await lens.waitFor({ state: "visible", timeout: READ_BOUND });
      await languageQuiet(session, net);
      await lens.getByText("language on", { exact: true }).first().click();
      await pollUntil(
        "the pane's switch reads off",
        READ_BOUND,
        () => switchEnabled(win),
        (enabled) => enabled === false,
      );
    },
  );
  await steps.step(
    "the switch turned off from the lens header: the lens draws its off state",
    READ_BOUND,
    async () => {
      try {
        await lensDrawsOff(win);
      } catch (err) {
        const now = await switchEnabled(win);
        throw new Error(
          `${(err as Error).message.split("; last read")[0]}; the pane's switch is ${now === false ? "off" : "not off"} and the header is still on: the lens did not re-render when the switch flipped`,
        );
      }
    },
  );
  await steps.step(
    "the switch turned off from the lens header: the route answers the empty view in under 100 ms",
    EMPTY_MS,
    () => expectEmpty(origin, session, "after the lens toggle"),
  );
}
