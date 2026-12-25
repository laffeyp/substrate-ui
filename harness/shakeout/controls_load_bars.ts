// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { basename } from "node:path";
import type { Locator } from "playwright";
import { focusPane, sendFromPane, clickInPage } from "../library/pane_driving";
import type { Tracked } from "../library/request_tracker";
import {
  BOUND,
  begin,
  countRows,
  hasRow,
  idOf,
  record,
  row,
  rowLines,
  shownWithin,
  steps,
  typeLine,
  unreached,
  waitingLines,
  type Rig,
  type RowSpec,
} from "./request_rows";

const CONTROL_PANE = 3;
const OPEN_PANE = 1;

const C07: RowSpec = {
  id: "C07",
  request: "POST /api/workspaces",
  trigger: "the picker's tone pick, with a typed folder",
  bound: BOUND,
  shown: true,
  match: (e) => e.method === "POST" && e.path === "/api/workspaces",
};
const C10: RowSpec = {
  id: "C10",
  request: "POST /api/session",
  trigger: "the first message in an unbound pane",
  bound: BOUND,
  shown: true,
  match: (e) => e.method === "POST" && e.path === "/api/session",
};

export async function armFolder(rig: Rig): Promise<void> {
  const { win, workspace } = rig;
  const inPane = (selector: string) => win.locator(`[data-pane="${OPEN_PANE}"] ${selector}`);
  const name = basename(workspace);
  const pickTone = await (async (): Promise<Locator | null> => {
    try {
      await focusPane(win, OPEN_PANE);
      const path = inPane(`[data-ws-input="${OPEN_PANE}"]`);
      await path.click();
      await path.fill(workspace);
      await win.keyboard.press("Enter");
      await inPane('[data-model-half][data-armed="1"]').first().waitFor({ state: "visible" });
      await clickInPage(inPane('[data-model-row="deterministic"] > span:last-child').first());
      await inPane('[data-guidance-half] [data-guidance-row="auto"][data-lit="1"]')
        .first()
        .waitFor({ state: "visible" });
      await clickInPage(inPane('[data-guidance-row="auto"]').first());
      await inPane('[data-length-half] [data-length-row="normal"][data-lit="1"]')
        .first()
        .waitFor({ state: "visible" });
      await clickInPage(inPane('[data-length-row="normal"]').first());
      await inPane('[data-tone-half] [data-tone-row="neutral"][data-lit="1"]')
        .first()
        .waitFor({ state: "visible" });
      return inPane('[data-tone-row="neutral"]').first();
    } catch (err) {
      steps.verdicts.push({
        name: "pane 1's picker reached the tone line",
        bound: BOUND,
        ms: BOUND,
        ok: false,
        why: (err as Error).message.split("\n")[0],
        streams: "",
        pending: waitingLines(),
      });
      return null;
    }
  })();
  const recentPaths = () =>
    win.evaluate<string[]>(
      `window.__vm.get(${OPEN_PANE}).snapshot().recentWorkspaces.map(function (r) { return String(r.path); })`,
    );
  const recents = async () => (await recentPaths()).some((path) => path.includes(name));
  if (!pickTone) {
    unreached(C07, begin(), "the picker did not reach the tone line");
    return;
  }
  await row(C07, async (probe) => {
    await clickInPage(pickTone);
    const shown = await shownWithin(C07.bound, probe.t0, recents);
    if (shown === null)
      probe.note = `pane ${OPEN_PANE}'s recents then: ${JSON.stringify(await recentPaths())}`;
    return shown;
  });
}

export async function firstMessage(rig: Rig): Promise<void> {
  const { win } = rig;
  await row(C10, async (probe) => {
    await sendFromPane(win, OPEN_PANE, "hello");
    return shownWithin(C10.bound, probe.t0, async () => (await idOf(win, OPEN_PANE)) !== "");
  });
}

export async function controls(rig: Rig): Promise<void> {
  const { win } = rig;
  const sessionId = encodeURIComponent(await idOf(win, CONTROL_PANE));
  const patch = (e: Tracked) => e.method === "PATCH" && e.path === `/api/session/${sessionId}`;
  await focusPane(win, CONTROL_PANE).catch(() => undefined);
  for (const [field, value] of [
    ["length", "terse"],
    ["tone", "blunt"],
    ["guidance", "low"],
    ["handoff", "eager"],
  ] as const) {
    const spec: RowSpec = {
      id: `C24 /${field}`,
      request: "PATCH /api/session/<id>",
      trigger: `/${field} ${value} typed in pane ${CONTROL_PANE}`,
      bound: BOUND,
      shown: true,
      match: patch,
    };
    await row(spec, async (probe) => {
      const before = await countRows(win, CONTROL_PANE, "ControlSet", `${field} set to ${value}`);
      const how = await typeLine(win, CONTROL_PANE, `/${field} ${value}`);
      const shown = await shownWithin(spec.bound, probe.t0, () =>
        hasRow(win, CONTROL_PANE, "ControlSet", `${field} set to ${value}`, before),
      );
      if (how) rowLines.push(`  (${spec.id}: ${how})`);
      return shown;
    });
  }
  const getSpec: RowSpec = {
    id: "C26 /think",
    request: "GET /api/session/<id>",
    trigger: `/think auto typed in pane ${CONTROL_PANE}`,
    bound: BOUND,
    shown: false,
    match: (e) => e.method === "GET" && e.path === `/api/session/${sessionId}`,
  };
  const putSpec: RowSpec = {
    id: "C27 /think",
    request: "PATCH /api/session/<id>",
    trigger: `/think auto typed in pane ${CONTROL_PANE} (after the GET)`,
    bound: BOUND,
    shown: true,
    match: patch,
  };
  const think = begin();
  let thinkShown: number | null = null;
  let thinkNote = "";
  try {
    const before = await countRows(win, CONTROL_PANE, "ControlSet", "think auto");
    await typeLine(win, CONTROL_PANE, "/think auto");
    thinkShown = await shownWithin(putSpec.bound, think.t0, () =>
      hasRow(win, CONTROL_PANE, "ControlSet", "think auto", before),
    );
  } catch (err) {
    thinkNote = (err as Error).message.split("\n")[0];
  }
  record(getSpec, think, null, thinkNote);
  record(putSpec, think, thinkShown, thinkNote);
  const nameSpec: RowSpec = {
    id: "C28",
    request: "PATCH /api/session/<id>",
    trigger: `/name typed in pane ${CONTROL_PANE}`,
    bound: BOUND,
    shown: true,
    match: patch,
  };
  await row(nameSpec, async (probe) => {
    const before = await countRows(win, CONTROL_PANE, "Renamed", "session renamed to");
    await typeLine(win, CONTROL_PANE, "/name controls-gate");
    return shownWithin(nameSpec.bound, probe.t0, () =>
      hasRow(win, CONTROL_PANE, "Renamed", "session renamed to", before),
    );
  });
  const listSpec: RowSpec = {
    id: "C02 /list",
    request: "GET /api/session",
    trigger: `/list typed in pane ${CONTROL_PANE}`,
    bound: BOUND,
    shown: true,
    match: (e) => e.method === "GET" && e.path === "/api/session",
  };
  await row(listSpec, async (probe) => {
    const before = await countRows(win, CONTROL_PANE, "SlashListed", "");
    await typeLine(win, CONTROL_PANE, "/list");
    return shownWithin(listSpec.bound, probe.t0, () =>
      hasRow(win, CONTROL_PANE, "SlashListed", "", before),
    );
  });
}

export async function interrupt(rig: Rig): Promise<void> {
  const { win } = rig;
  const spec: RowSpec = {
    id: "C29",
    request: "POST /api/session/<id>/interrupt",
    trigger: `Escape in pane ${CONTROL_PANE} while its turn runs`,
    bound: BOUND,
    shown: true,
    match: (e) => e.method === "POST" && /\/interrupt(\?|$)/.test(e.path),
  };
  await row(spec, async (probe) => {
    await focusPane(win, CONTROL_PANE);
    const before = await countRows(win, CONTROL_PANE, "Interrupted", "");
    probe.t0 = Date.now();
    await win.keyboard.press("Escape");
    return shownWithin(spec.bound, probe.t0, () =>
      hasRow(win, CONTROL_PANE, "Interrupted", "", before),
    );
  });
}

export async function endSession(rig: Rig): Promise<void> {
  const { win } = rig;
  const spec: RowSpec = {
    id: "C19",
    request: "POST /api/session/<id>/end",
    trigger: `/exit typed in pane ${CONTROL_PANE}`,
    bound: BOUND,
    shown: true,
    match: (e) => e.method === "POST" && /\/end$/.test(e.path),
  };
  await row(spec, async (probe) => {
    await typeLine(win, CONTROL_PANE, "/exit");
    return shownWithin(spec.bound, probe.t0, async () => (await idOf(win, CONTROL_PANE)) === "");
  });
}
