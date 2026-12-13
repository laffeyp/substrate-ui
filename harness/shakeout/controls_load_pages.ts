// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { basename } from "node:path";
import type { Page } from "playwright";
import { focusPane } from "../library/pane_driving";
import { sleep } from "../library/step_verdicts";
import {
  BOUND,
  BUILD_BOUND,
  LINK_PANE,
  PANES,
  allTracked,
  begin,
  clickText,
  idOf,
  notExercised,
  record,
  row,
  rowIds,
  sentSince,
  shownWithin,
  unreached,
  type Rig,
  type RowSpec,
} from "./request_rows";

/** A `substrate://session/` link, as the OS sends it (main's `open-url`), into pane 2 (unbound,
 *  focused by a click): GET /api/session/<id>, then the attach binds the pane. The clock starts at
 *  the link; the click that chooses where it lands comes first. */
export async function deepLink(rig: Rig): Promise<void> {
  const { app, win, target } = rig;
  const spec: RowSpec = {
    id: "D19",
    request: "GET /api/session/<id>",
    trigger: "a substrate://session/ link",
    bound: BOUND,
    shown: true,
    match: (e) => e.method === "GET" && e.path === `/api/session/${encodeURIComponent(target)}`,
  };
  await focusPane(win, LINK_PANE).catch(() => undefined);
  await row(spec, async (probe) => {
    await app.evaluate(
      (m, url) => m.app.emit("open-url", { preventDefault: Boolean }, url),
      `substrate://session/${target}`,
    );
    return shownWithin(spec.bound, probe.t0, async () => (await idOf(win, LINK_PANE)) === target);
  });
}

/** The Records page: opening it reads the catalog (C02) and the recents (C06); a workspace row
 * expanded reads its sessions (C08). */
export async function recordsPage(rig: Rig): Promise<void> {
  const { win, workspace } = rig;
  const name = basename(workspace);
  const rowHas = () =>
    win.evaluate<boolean>(
      `Array.prototype.slice.call(document.querySelectorAll('[data-records-workspaces] [data-records-lit]')).some(function (e) { return e.textContent.indexOf(${JSON.stringify(name)}) >= 0; })`,
    );
  const live = () => win.evaluate<number>("window.__vm.snapshot().liveSessions.length");
  const catalog: RowSpec = {
    id: "C02",
    request: "GET /api/session",
    trigger: "the Records page opening",
    bound: BOUND,
    shown: true,
    match: (e) => e.method === "GET" && e.path === "/api/session",
  };
  const probe = begin();
  let opened: number | null = null;
  let sessionsShown: number | null = null;
  let note = "";
  try {
    const before = await live();
    await clickText(win, "[data-top-bar]", "records");
    opened = await shownWithin(BOUND, probe.t0, () =>
      win.evaluate<boolean>("!!document.querySelector('[data-records-column]')"),
    );
    // The catalog holds PANES + 1 sessions the gate made (the streaming ones and the link's
    // target); the boot read, before any, held none.
    sessionsShown = await shownWithin(
      catalog.bound,
      probe.t0,
      async () => (await live()) >= Math.max(before + 1, PANES + 1),
    );
  } catch (err) {
    note = (err as Error).message.split("\n")[0];
  }
  record(
    catalog,
    probe,
    sessionsShown,
    `the page drew ${opened === null ? "never" : `in ${opened} ms`}${note ? `; ${note}` : ""}`,
  );
  const byWorkspace: RowSpec = {
    id: "C08",
    request: "GET /api/sessions/by-workspace",
    trigger: "a workspace row expanded on the Records page",
    bound: BOUND,
    shown: true,
    match: (e) => e.method === "GET" && e.path.startsWith("/api/sessions/by-workspace"),
  };
  const rowAt = await shownWithin(BOUND, probe.t0, rowHas);
  if (rowAt === null) {
    unreached(
      byWorkspace,
      begin(),
      `the Records page never drew the workspace ${name}: its recents read (GET /api/workspaces, C06) had no answer, so there was no row to expand`,
    );
  } else {
    await row(byWorkspace, async (p) => {
      await win.evaluate(
        `(function () { var hit = Array.prototype.slice.call(document.querySelectorAll('[data-records-workspaces] [data-records-lit]')).filter(function (e) { return e.textContent.indexOf(${JSON.stringify(name)}) >= 0; })[0]; hit.click(); })()`,
      );
      return shownWithin(byWorkspace.bound, p.t0, () =>
        win.evaluate<boolean>("document.querySelectorAll('[data-records-session]').length > 0"),
      );
    });
  }
  await clickText(win, "[data-top-bar]", "records").catch(() => undefined);
  await shownWithin(BOUND, Date.now(), () =>
    win.evaluate<boolean>("!document.querySelector('[data-records-column]')"),
  );
}

/** The Assay page, which sends nothing, and the controller's two calls, which nothing in web/
 * makes. */
export async function assayPage(rig: Rig): Promise<void> {
  const { win } = rig;
  const probe = begin();
  await win.keyboard.press("Meta+3");
  const drew = await shownWithin(BOUND, probe.t0, () =>
    win.evaluate<boolean>("!!document.querySelector('[data-assays-empty]')"),
  );
  await sleep(500);
  const sent = allTracked().filter(
    (entry) => entry.t0 >= probe.t0 && entry.path.startsWith("/api/assay"),
  );
  console.log(
    `controls_load: the Assay page drew ${drew === null ? "never" : `in ${drew} ms`} and sent ${sent.length} /api/assay request(s) (web/app/AssayPage.tsx draws a constant; loadAssays and loadAssayReport have no caller under web/)`,
  );
  const listing: RowSpec = {
    id: "C04",
    request: "GET /api/assays",
    trigger: "window.__vm.loadAssays() (the Assay page sends nothing)",
    bound: BOUND,
    shown: true,
    match: (e) => e.method === "GET" && e.path === "/api/assays",
  };
  const report: RowSpec = {
    id: "C05",
    request: "GET /api/assay/<name>",
    trigger: "window.__vm.loadAssayReport(name) (the Assay page sends nothing)",
    bound: BOUND,
    shown: true,
    match: (e) => e.method === "GET" && e.path.startsWith("/api/assay/"),
  };
  for (const [spec, call, flag] of [
    [listing, "loadAssays()", "assays"],
    [report, 'loadAssayReport("controls_gate_none")', "report"],
  ] as const) {
    await row(spec, async (p) => {
      await win.evaluate(
        `(function () { window.__controls = window.__controls || {}; window.__controls[${JSON.stringify(flag)}] = false; window.__vm.${call}.then(function () { window.__controls[${JSON.stringify(flag)}] = true; }, function () { window.__controls[${JSON.stringify(flag)}] = true; }); return null; })()`,
      );
      return shownWithin(spec.bound, p.t0, () =>
        win.evaluate<boolean>(`window.__controls[${JSON.stringify(flag)}] === true`),
      );
    });
  }
  await win.keyboard.press("Meta+3");
  await shownWithin(BOUND, Date.now(), () =>
    win.evaluate<boolean>("!document.querySelector('[data-assays-empty]')"),
  );
}

const studioOut = (win: Page) =>
  win.evaluate<string>(`(function () {
  var box = Array.prototype.slice.call(document.querySelectorAll('div')).filter(function (d) { return d.firstElementChild && d.firstElementChild.textContent === 'output'; })[0];
  return box ? String(box.textContent).replace(/^output/, '') : '';
})()`);

/** What the Studio's output line says once a request has settled it: not the prompt, and not the
 * "validating…" or "building…" waits. */
const outputPending = (text: string) =>
  text === "" ||
  text.startsWith("author a topology") ||
  text.startsWith("validating") ||
  text.startsWith("building");

/** The Studio page's two buttons. The page's body takes no pointer, so the click is the button's
 *  own, dispatched in the page. The daemon routes neither /api/validate nor /api/build (server.py
 *  answers 404 "no control endpoint"; BLACKBOARD 2026-12-04, the correction: not this refactor's
 *  work), so the output line shows a refusal. The refusal is the answer the row times: the request
 *  left, the daemon answered it, the window showed it. A build the Studio's own check refuses is
 *  never sent, and the C23 row says so. */
export async function studioPage(rig: Rig): Promise<void> {
  const { win } = rig;
  await clickText(win, "[data-top-bar]", "studio");
  await shownWithin(BOUND, Date.now(), () =>
    win.evaluate<boolean>(
      "Array.prototype.slice.call(document.querySelectorAll('span')).some(function (e) { return e.textContent === 'validate'; })",
    ),
  );
  const validate: RowSpec = {
    id: "C21",
    request: "POST /api/validate",
    trigger: "the Studio's validate button",
    bound: BOUND,
    shown: true,
    match: (e) => e.method === "POST" && e.path === "/api/validate",
  };
  await row(validate, async (probe) => {
    await clickText(win, "body", "validate");
    let text = "";
    const shown = await shownWithin(validate.bound, probe.t0, async () => {
      text = await studioOut(win);
      return !outputPending(text);
    });
    probe.note = `the output line reads ${JSON.stringify(text.slice(0, 100))}`;
    return shown;
  });
  const afterValidate = Date.now();
  const check: RowSpec = {
    id: "C22",
    request: "POST /api/validate",
    trigger: "the Studio's build button (the check before the build)",
    bound: BOUND,
    shown: false,
    match: (e) => e.method === "POST" && e.path === "/api/validate" && e.t0 >= afterValidate,
  };
  const build: RowSpec = {
    id: "C23",
    request: "POST /api/build",
    trigger: "the Studio's build button",
    bound: BUILD_BOUND,
    shown: true,
    match: (e) => e.method === "POST" && e.path === "/api/build",
  };
  const probe = begin();
  let text = "";
  let buildShown: number | null = null;
  let note = "";
  try {
    await clickText(win, "body", "build & launch ▸");
    buildShown = await shownWithin(build.bound, probe.t0, async () => {
      text = await studioOut(win);
      return !outputPending(text);
    });
  } catch (err) {
    note = (err as Error).message.split("\n")[0];
  }
  record(check, probe, null, note);
  if (!sentSince(build, probe) && text.startsWith("build rejected — validate:")) {
    const why = `the Studio's own check was refused first (${JSON.stringify(text.slice(0, 100))}), so no build request leaves the window; the daemon has no route for it`;
    notExercised.set("C23", why);
    rowIds.add("C23");
    console.log(`controls_load: C23 | ${build.request} | ${build.trigger} | not exercised: ${why}`);
  } else {
    record(
      build,
      probe,
      buildShown,
      `${note}${note ? "; " : ""}the output line reads ${JSON.stringify(text.slice(0, 100))}`,
    );
  }
  await clickText(win, "[data-top-bar]", "studio").catch(() => undefined);
}
