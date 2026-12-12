// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { writeFileSync } from "node:fs";
import * as http from "node:http";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { NavigationBlockedTargetKind, Signal } from "../../../electron/signals.gen";
import { otherOrigin, type Other } from "../../fixtures/electron_main/other_origin";
import { launchArgs, type Launch } from "../../library/launch";
import { launchOptions } from "../../library/planted_host";
import { failed, type Step } from "../../library/step_verdicts";
import { mainRecords, recordsOf } from "../../library/trace_reading";
import { scratchDir } from "../../library/scratch_folders";
import { waitForApp } from "../../library/window_reading";
import { until } from "../../shakeout/lib/window_load";
import { PAGE_PATH } from "./startup_health_probe";

const OUTSIDE = "https://outside.invalid";
const LOCAL_RESOURCE = "Not allowed to load local resource: file://";

// ── the real app (parts 2 and 3)
// ──────────────────────────────────────────────────────────────────

interface Link {
  id: string;
  href: string;
  target?: string;
  top: number;
}
interface Ctx {
  app: ElectronApplication;
  win: Page;
  other: Other;
  origin: string;
  port: number;
  fileUrl: string;
  consoleLines: string[];
  links: Link[];
}
interface MainState {
  opened: string[];
  started: string[];
  committed: string[];
  url: string;
  windows: number;
}

const EXPECTED_BLOCKED = [
  NavigationBlockedTargetKind.EXTERNAL,
  NavigationBlockedTargetKind.EXTERNAL,
  NavigationBlockedTargetKind.EXTERNAL,
  NavigationBlockedTargetKind.EXTERNAL,
  NavigationBlockedTargetKind.UNKNOWN,
  NavigationBlockedTargetKind.UNKNOWN,
];

function mainState(app: ElectronApplication): Promise<MainState> {
  return app.evaluate(({ BrowserWindow }) => {
    const nav = (
      globalThis as unknown as {
        __nav: { opened: string[]; started: string[]; committed: string[] };
      }
    ).__nav;
    return {
      opened: [...nav.opened],
      started: [...nav.started],
      committed: [...nav.committed],
      url: BrowserWindow.getAllWindows()[0].webContents.getURL(),
      windows: BrowserWindow.getAllWindows().length,
    };
  });
}

const refusals = (ctx: Ctx): number =>
  ctx.consoleLines.filter((line) => line.startsWith(LOCAL_RESOURCE)).length;

/** The real daemon answers 200 on / (what pollHealth accepts), and the window's address is the
 * daemon's. */
async function daemonStep(ctx: Ctx): Promise<Step> {
  const status = await new Promise<number>((resolve, reject) => {
    http
      .get({ host: "127.0.0.1", port: ctx.port, path: "/" }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      })
      .on("error", reject);
  });
  const url = ctx.win.url();
  return {
    problems: failed([
      [status === 200, `the daemon answered ${status} on /`],
      [url.startsWith(`${ctx.origin}${PAGE_PATH}`), `the window's URL is ${url}`],
    ]),
    seen: `the daemon answers ${status} on /; the window is at ${ctx.origin}${PAGE_PATH}`,
  };
}

const WANT_POLICY = {
  "default-src": "'self'",
  "script-src": "'self'",
  "style-src": "'self'",
  "img-src": "'self' data:",
  "connect-src": "'none'",
};

function probeOtherOrigin(win: Page, outside: string) {
  return win.evaluate(async (target: string) => {
    const violations: string[] = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      violations.push(event.violatedDirective.split(" ")[0]);
    });
    const otherFetch = await fetch(`${target}/fetch`).then(
      () => "resolved",
      (error: Error) => error.name,
    );
    const eventSource = await new Promise<string>((resolve) => {
      const source = new EventSource(`${target}/events`);
      source.onopen = () => {
        source.close();
        resolve("open");
      };
      source.onerror = () => {
        source.close();
        resolve("error");
      };
    });
    const otherImage = await new Promise<string>((resolve) => {
      const image = new Image();
      image.onload = () => resolve("loaded");
      image.onerror = () => resolve("error");
      image.src = `${target}/img.gif`;
    });
    const dataImage = await new Promise<string>((resolve) => {
      const image = new Image();
      image.onload = () => resolve("loaded");
      image.onerror = () => resolve("error");
      image.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    });
    const ownFetch = await fetch("/").then(
      (res) => res.status,
      (error: Error) => error.name,
    );
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    return { otherFetch, eventSource, otherImage, dataImage, ownFetch, violations };
  }, outside);
}

/** The page's directives, and what the page can and cannot reach under them. */
async function cspStep(ctx: Ctx): Promise<Step> {
  const policy = await ctx.win.evaluate(
    () =>
      document
        .querySelector('meta[http-equiv="Content-Security-Policy"]')
        ?.getAttribute("content") ?? "",
  );
  const directives = Object.fromEntries(
    policy
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => [part.split(" ")[0], part.split(" ").slice(1).join(" ")]),
  );
  const probe = await probeOtherOrigin(ctx.win, ctx.other.origin);
  return {
    problems: failed([
      [
        JSON.stringify(directives) === JSON.stringify(WANT_POLICY),
        `the page's policy reads ${JSON.stringify(directives)}`,
      ],
      [probe.otherFetch === "TypeError", `fetch to the other origin: ${probe.otherFetch}`],
      [probe.eventSource === "error", `EventSource to the other origin: ${probe.eventSource}`],
      [probe.otherImage === "error", `an <img> from the other origin: ${probe.otherImage}`],
      [probe.dataImage === "loaded", `a data: image: ${probe.dataImage}`],
      [probe.ownFetch === "TypeError", `fetch of the page's own origin: ${String(probe.ownFetch)}`],
      [
        JSON.stringify(probe.violations) ===
          JSON.stringify(["connect-src", "connect-src", "img-src", "connect-src"]),
        `violations: ${JSON.stringify(probe.violations)}`,
      ],
      [ctx.other.hits.length === 0, `the other origin saw ${JSON.stringify(ctx.other.hits)}`],
    ]),
    seen: `CSP ${JSON.stringify(WANT_POLICY)}: fetch ${probe.otherFetch}, EventSource ${probe.eventSource}, <img> ${probe.otherImage} refused (violations ${probe.violations.join(",")}), the other origin saw ${ctx.other.hits.length} requests; own-origin fetch ${String(probe.ownFetch)}, data: image ${probe.dataImage}`,
  };
}

/** shell.openExternal is replaced, so no browser opens; main records the window's navigation starts
 * and commits. */
function armMain(app: ElectronApplication): Promise<boolean> {
  return app.evaluate(({ BrowserWindow, shell }) => {
    const nav = {
      opened: [] as string[],
      started: [] as string[],
      committed: [] as string[],
      stub: undefined as unknown,
    };
    (globalThis as unknown as { __nav: typeof nav }).__nav = nav;
    const replaceable = shell as unknown as { openExternal: unknown };
    nav.stub = replaceable.openExternal = async (url: string) => {
      await Promise.resolve();
      nav.opened.push(url);
    };
    const contents = BrowserWindow.getAllWindows()[0].webContents;
    contents.on("did-start-navigation", (details) => {
      if (details.isMainFrame) nav.started.push(details.url);
    });
    contents.on("did-navigate", (_event, url) => {
      nav.committed.push(url);
    });
    return replaceable.openExternal === nav.stub;
  });
}

function addLinks(win: Page, links: Link[]): Promise<void> {
  return win.evaluate((specs) => {
    (window as unknown as { __navMark: number }).__navMark = 1;
    for (const spec of specs) {
      const anchor = document.createElement("a");
      anchor.id = `gate-${spec.id}`;
      anchor.href = spec.href;
      if (spec.target) anchor.target = spec.target;
      anchor.textContent = spec.id;
      anchor.style.cssText = `position:fixed;left:0;top:${spec.top}px;z-index:2147483647;background:#fff;color:#000;padding:4px`;
      document.body.appendChild(anchor);
    }
  }, links);
}

const staysOnPage = (win: Page): Promise<boolean> =>
  win
    .evaluate(() => (window as unknown as { __navMark?: number }).__navMark === 1)
    .catch(() => false);

/** A click by position, not by locator: Playwright's locators wait for a navigation they saw
 *  scheduled, and a navigation main refuses never ends, so the locator of the next link would wait
 *  for it. Each link is 30 px below the last. */
function clickLink(ctx: Ctx, id: string): Promise<void> {
  const link = ctx.links.find((candidate) => candidate.id === id) as Link;
  return ctx.win.mouse.click(14, link.top + 14);
}

/** One click on a link to another origin: it reaches shell.openExternal and the window stays on its
 * page. */
async function followed(
  ctx: Ctx,
  id: string,
  count: number,
): Promise<{ problems: string[]; left: boolean }> {
  await clickLink(ctx, id);
  const missed = await until(
    `openExternal after the ${id} link`,
    5_000,
    () => mainState(ctx.app),
    (state) => state.opened.length >= count,
  ).then(
    () => [],
    (error: Error) => [error.message],
  );
  const state = await mainState(ctx.app);
  const left = state.committed.length > 0 || !(await staysOnPage(ctx.win));
  return {
    problems: [
      ...missed,
      ...(left
        ? [
            `the ${id} link took the window off its page: committed ${JSON.stringify(state.committed)}, now ${state.url}`,
          ]
        : []),
    ],
    left,
  };
}

/** Links to other origins reach the browser and leave the window where it is. */
async function externalLinksStep(ctx: Ctx): Promise<Step> {
  const armed = await armMain(ctx.app);
  if (!armed)
    return {
      problems: ["shell.openExternal could not be replaced; no link is followed"],
      seen: "",
    };
  await addLinks(ctx.win, ctx.links);
  const problems: string[] = [];
  for (const [at, id] of ["blank", "same", "port", "localhost"].entries()) {
    const result = await followed(ctx, id, at + 1);
    problems.push(...result.problems);
    if (result.left) break;
  }
  const state = await mainState(ctx.app);
  problems.push(
    ...failed([
      [
        ctx.other.hits.length === 0,
        `the other origin saw ${JSON.stringify(ctx.other.hits)} after its link`,
      ],
      [state.windows === 1, `${state.windows} windows`],
    ]),
  );
  return {
    problems,
    seen: `four links to other origins (a _blank link, a link, the same host on port ${ctx.other.port}, localhost) reached shell.openExternal and committed no navigation (did-start-navigation fires for the three that are not _blank, then will-navigate refuses them)`,
  };
}

/** window.open: a mailto: and the daemon's own address are refused as `unknown`; a file: address
 * never reaches the handler. */
async function windowOpenStep(ctx: Ctx): Promise<Step> {
  await ctx.win.evaluate(() => {
    window.open("mailto:nobody@outside.invalid");
  });
  await ctx.win.evaluate((address) => {
    window.open(address);
  }, `${ctx.origin}/own`);
  await ctx.win.evaluate((address) => {
    window.open(address);
  }, ctx.fileUrl);
  const refused = await until(
    "the renderer's refusal of the file: address",
    5_000,
    () => Promise.resolve(refusals(ctx)),
    (count) => count >= 1,
  ).then(
    () => [],
    (error: Error) => [error.message],
  );
  const state = await mainState(ctx.app);
  return {
    problems: [
      ...refused,
      ...failed([
        [
          JSON.stringify(state.opened) ===
            JSON.stringify(ctx.links.slice(0, 4).map((link) => link.href)),
          `shell.openExternal was given ${JSON.stringify(state.opened)}`,
        ],
        [state.windows === 1, `${state.windows} windows after the popups`],
        [
          state.committed.length === 0 && state.url.startsWith(ctx.origin),
          `the window left its page: committed ${JSON.stringify(state.committed)}, now ${state.url}`,
        ],
      ]),
    ],
    seen: 'window.open of a mailto: and of the daemon\'s own address opened nothing; window.open of a file: address never reached the handler (the renderer printed "Not allowed to load local resource")',
  };
}

/** The daemon's own origin is not filtered: the click navigates. */
async function ownOriginStep(ctx: Ctx): Promise<Step> {
  const target = ctx.links[4].href;
  await clickLink(ctx, "own");
  await until(
    "the own-origin navigation",
    15_000,
    () => mainState(ctx.app),
    (state) => state.committed.includes(target),
  );
  await waitForApp(ctx.win);
  return {
    problems: failed([
      [!(await staysOnPage(ctx.win)), "a link to the daemon's own origin left the page in place"],
    ]),
    seen: `a link to the daemon's own origin committed a navigation (${target.slice(ctx.origin.length)}) and was not refused`,
  };
}

/** A navigation to a file: address from the page is refused by the renderer; no navigation starts.
 */
async function fileLocationStep(ctx: Ctx): Promise<Step> {
  await ctx.win.evaluate((address) => {
    window.location.href = address;
  }, ctx.fileUrl);
  const refused = await until(
    "the renderer's second refusal of the file: address",
    5_000,
    () => Promise.resolve(refusals(ctx)),
    (count) => count >= 2,
  ).then(
    () => [],
    (error: Error) => [error.message],
  );
  const state = await mainState(ctx.app);
  return {
    problems: [
      ...refused,
      ...failed([
        [
          !state.started.includes(ctx.fileUrl) && !state.committed.includes(ctx.fileUrl),
          `a navigation to ${ctx.fileUrl} started`,
        ],
      ]),
    ],
    seen: 'window.location to a file: address: refused by the renderer ("Not allowed to load local resource"); main\'s filter is not consulted and no navigation starts',
  };
}

function blockedFindings(launch: Launch): string[] {
  const blocked = recordsOf(mainRecords(launch), Signal.NAVIGATION_BLOCKED);
  const kinds = blocked.map((rec) => rec.payload.target_kind);
  return failed([
    [
      JSON.stringify(kinds) === JSON.stringify(EXPECTED_BLOCKED),
      `NAVIGATION_BLOCKED was ${JSON.stringify(kinds)}, expected ${JSON.stringify(EXPECTED_BLOCKED)}`,
    ],
    [
      blocked.every((rec) => rec.window_id === 1),
      "a NAVIGATION_BLOCKED named a window other than 1",
    ],
  ]);
}

async function runSteps(ctx: Ctx): Promise<Step[]> {
  const done: Step[] = [];
  for (const step of [
    daemonStep,
    cspStep,
    externalLinksStep,
    windowOpenStep,
    ownOriginStep,
    fileLocationStep,
  ]) {
    const result = await step(ctx).catch((error: Error): Step => ({
      problems: [error.message],
      seen: "",
    }));
    done.push(result);
    if (result.problems.length > 0) break;
  }
  return done;
}

export async function realApp(ui: string | null, csp: "bypass" | "enforce"): Promise<Step> {
  const other = await otherOrigin();
  const files = scratchDir("health-nav-file-");
  writeFileSync(join(files, "page.html"), "<title>a local page</title>");
  const launch = launchArgs({ csp });
  const app = await electron.launch({ ...launchOptions(launch, ui), timeout: 60_000 });
  const consoleLines: string[] = [];
  const win = await app.firstWindow({ timeout: 30_000 });
  win.on("console", (message) => {
    consoleLines.push(message.text().slice(0, 160));
  });
  await waitForApp(win);
  const origin = new URL(win.url()).origin;
  const links: Link[] = [
    { id: "blank", href: `${OUTSIDE}/blank`, target: "_blank", top: 0 },
    { id: "same", href: `${OUTSIDE}/same`, top: 30 },
    { id: "port", href: `${other.origin}/nav`, top: 60 },
    { id: "localhost", href: `http://localhost:${new URL(origin).port}/`, top: 90 },
    { id: "own", href: `${origin}${PAGE_PATH}&nav=own`, top: 120 },
  ];
  const done = await runSteps({
    app,
    win,
    other,
    origin,
    port: Number(new URL(origin).port),
    fileUrl: `file://${join(files, "page.html")}`,
    consoleLines,
    links,
  });
  await app.close().catch(() => undefined);
  await other.close();
  const problems = done.flatMap((step) => step.problems);
  // The records are compared once every step ran; a run that stopped early has fewer by
  // construction.
  if (problems.length === 0) problems.push(...blockedFindings(launch));
  const kinds = recordsOf(mainRecords(launch), Signal.NAVIGATION_BLOCKED).map(
    (rec) => rec.payload.target_kind,
  );
  launch.cleanup({ keep: problems.length > 0 });
  return {
    problems,
    seen: [
      ...done.map((step) => step.seen),
      `NAVIGATION_BLOCKED in main.jsonl: ${kinds.join(", ")}`,
    ].join("\n  - "),
  };
}
