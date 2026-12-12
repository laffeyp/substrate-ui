// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The page's Content-Security-Policy holds (sprint 333; plan PLAN-2026-11-04-shell-to-react-r5.md,
// E6, F320, F344).
//
// Before: no policy, so Electron warned of an insecure one on every load, and none could be set
// while dc-runtime evaluated the shell from a string (F344). Then reveal.html set default-src,
// script-src, style-src and connect-src to 'self' and img-src to 'self' and data:.
//
// Sprint 693 (connection refactor stage 4): connect-src is 'none'. The window opens no connection;
// its requests and streams go to its window host over a MessagePort, which the directive does not
// govern. The last steps plant the five calls the directive governs (fetch, EventSource,
// XMLHttpRequest, WebSocket, sendBeacon), each to the page's own origin and the page's own origin,
// and assert each is refused with a `connect-src` violation and that no response to any of them
// reaches the page (Chromium's network events, read over CDP). The same window shows a data: image
// and a script and a stylesheet of its own origin loaded: `connect-src 'none'` leaves them alone.
//
// Steps: the page carries the policy; every violation is counted from the first script on (a
// listener for `securitypolicyviolation`, installed before the page loads and kept across a reload,
// and every console line that starts "Refused to"); the window is driven
// through a bound turn, meta's five lenses, the side graph, find, the records page, the settings
// dialog and back. No violation, and no "Insecure Content-Security-Policy" warning, appears.

import { _electron as electron, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp } from "../library/window_reading";

const POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'";

/** What the planted calls return in the page: each kind refused, and the violation the page's
 * listener recorded. */
interface Planted {
  kind: string;
  outcome: string;
}

/** Each call the `connect-src` directive governs, aimed at the page's own origin. A refused call
 * never leaves the page. */
function plantConnections(
  win: Page,
  path: string,
): Promise<{
  planted: Planted[];
  violations: string[];
  dataImage: string;
  assets: { scripts: number; styles: number };
}> {
  return win.evaluate(async (path) => {
    const violations: string[] = [];
    document.addEventListener("securitypolicyviolation", (ev) =>
      violations.push(`${ev.violatedDirective.split(" ")[0]} ${ev.blockedURI}`),
    );
    const own = `${location.origin}${path}`;
    const planted: { kind: string; outcome: string }[] = [];
    planted.push({
      kind: "fetch",
      outcome: await fetch(own).then(
        (res) => `resolved ${res.status}`,
        (err: Error) => err.name,
      ),
    });
    planted.push({
      kind: "EventSource",
      outcome: await new Promise<string>((resolve) => {
        const source = new EventSource(own);
        source.onopen = () => {
          source.close();
          resolve("open");
        };
        source.onerror = () => {
          source.close();
          resolve("error");
        };
      }),
    });
    planted.push({
      kind: "XMLHttpRequest",
      outcome: await new Promise<string>((resolve) => {
        const request = new XMLHttpRequest();
        request.onload = () => resolve(`loaded ${request.status}`);
        request.onerror = () => resolve("error");
        request.open("GET", own);
        request.send();
      }),
    });
    planted.push({
      kind: "WebSocket",
      outcome: await new Promise<string>((resolve) => {
        const socket = new WebSocket(`ws://${location.host}${path}`);
        socket.onopen = () => {
          socket.close();
          resolve("open");
        };
        socket.onerror = () => resolve("error");
      }),
    });
    planted.push({
      kind: "sendBeacon",
      outcome: navigator.sendBeacon(own, "x") ? "queued" : "refused",
    });
    const dataImage = await new Promise<string>((resolve) => {
      const image = new Image();
      image.onload = () => resolve("loaded");
      image.onerror = () => resolve("error");
      image.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 200));
    const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const sameOrigin = resources.filter(
      (r) => r.name.startsWith(location.origin) && r.responseStatus === 200,
    );
    return {
      planted,
      violations,
      dataImage,
      assets: {
        scripts: sameOrigin.filter((r) => r.initiatorType === "script" || r.name.endsWith(".js"))
          .length,
        styles: sameOrigin.filter((r) => r.name.endsWith(".css")).length,
      },
    };
  }, path);
}

/** The window opens no connection. The page's own requests reached the daemon through the host
 *  while the steps above ran (the bound turn, the lenses, the records page), so the window is live;
 *  now the five governed calls are planted and each is refused. Returns the line for the gate's
 *  report; throws naming what was not refused. */
async function plantedConnectionsRefused(win: Page): Promise<string> {
  const probePath = "/api/connection-probe-693";
  const cdp = await win.context().newCDPSession(win);
  const reached: string[] = [];
  cdp.on("Network.responseReceived", (ev) => {
    if (ev.response.url.includes(probePath)) reached.push(`${ev.type} ${ev.response.status}`);
  });
  await cdp.send("Network.enable");
  const probe = await plantConnections(win, probePath);
  await settled(win);
  if (reached.length)
    throw new Error(`planted connections: a response reached the page ${JSON.stringify(reached)}`);
  const outcomes = probe.planted.map((p) => `${p.kind} ${p.outcome}`);
  const problems: string[] = [];
  // `sendBeacon` returns true when it queues the request; the policy blocks the queued request
  // afterwards, so its refusal is the violation and the missing response, which are checked below,
  // not its return value.
  const expectedOutcome: Record<string, string> = {
    fetch: "TypeError",
    EventSource: "error",
    XMLHttpRequest: "error",
    WebSocket: "error",
    sendBeacon: "queued",
  };
  for (const p of probe.planted)
    if (p.outcome !== expectedOutcome[p.kind])
      problems.push(
        `${p.kind} ended ${JSON.stringify(p.outcome)}, expected ${expectedOutcome[p.kind]}`,
      );
  const governed = probe.violations.filter((v) => v.startsWith("connect-src ")).length;
  if (probe.violations.length !== probe.planted.length || governed !== probe.planted.length)
    problems.push(
      `violations ${JSON.stringify(probe.violations)}: expected ${probe.planted.length}, all connect-src`,
    );
  if (probe.dataImage !== "loaded") problems.push(`a data: image: ${probe.dataImage}`);
  if (probe.assets.scripts < 1 || probe.assets.styles < 1)
    problems.push(`own-origin assets answered 200: ${JSON.stringify(probe.assets)}`);
  if (problems.length) throw new Error(`planted connections: ${problems.join("; ")}`);
  return `planted ${outcomes.join(", ")} each blocked with a connect-src violation, no response reached the page; a data: image and ${probe.assets.scripts} scripts and ${probe.assets.styles} stylesheets of the page's own origin load`;
}

async function main(): Promise<void> {
  const launch = launchArgs({ csp: "enforce" });
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  const refused: string[] = [];
  const seen: string[] = [];
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    win.on("console", (m) => {
      const t = m.text();
      if (/^Refused to|Insecure Content-Security-Policy/.test(t)) refused.push(t.slice(0, 200));
    });
    // The listener goes in before the page's first script: installed for the next load, then a
    // reload.
    await win.addInitScript(() => {
      const w = window as unknown as { __csp: string[] };
      w.__csp = [];
      document.addEventListener("securitypolicyviolation", (ev) =>
        w.__csp.push(`${ev.violatedDirective} ${ev.blockedURI}`),
      );
    });
    await waitForApp(win);
    await win.reload();
    await waitForApp(win);
    const policy = await win.evaluate(
      () =>
        document
          .querySelector('meta[http-equiv="Content-Security-Policy"]')
          ?.getAttribute("content") ?? null,
    );
    if (policy !== POLICY) throw new Error(`the page's policy reads ${JSON.stringify(policy)}`);
    if (
      !(await win.evaluate(() => Array.isArray((window as unknown as { __csp?: string[] }).__csp)))
    )
      throw new Error("the violation listener did not load before the page");
    seen.push("policy set");

    const click = async (text: string) => {
      await win.getByText(text, { exact: true }).filter({ visible: true }).first().click();
      await settled(win);
    };
    await bindPaneAsUser(win, "deterministic");
    await win.locator("textarea[data-input-bar]").filter({ visible: true }).first().fill("hello");
    await win.keyboard.press("Enter");
    await win.waitForFunction(
      () => !!(window as any).__vm.get(1).snapshot().parkReason,
      undefined,
      { timeout: 30_000 },
    );
    await win.keyboard.press("Meta+m");
    await win.locator("[data-meta-view]").waitFor({ timeout: 10_000 });
    for (const lens of ["i/o", "structure", "language", "scene", "stream+graph"]) await click(lens);
    await click("→ side");
    await click("⇅ down");
    await win.keyboard.press("Meta+f");
    await win.keyboard.type("hello");
    await settled(win);
    await win.keyboard.press("Escape");
    await win.keyboard.press("Meta+m");
    await win
      .locator("[data-top-bar] span")
      .filter({ hasText: /^records$/ })
      .first()
      .click();
    await win.locator('[data-app-mount="records"]').waitFor({ timeout: 5_000 });
    await settled(win);
    await win.keyboard.press("Escape");
    await win.keyboard.press("Meta+,");
    await settled(win);
    await win.keyboard.press("Escape");
    await settled(win);
    seen.push("a turn, five lenses, side and down, find, records, settings");

    const events = await win.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
    if (events.length || refused.length)
      throw new Error(`violations: ${JSON.stringify([...events, ...refused])}`);
    seen.push("no violation, no insecure-policy warning");

    seen.push(await plantedConnectionsRefused(win));
    console.log(`csp_holds: ok — ${seen.join("; ")}`);
    code = 0;
  } catch (e) {
    console.error(
      `csp_holds: FAIL — ${(e as Error).message}; passed: ${seen.join("; ") || "none"}; console: ${JSON.stringify(refused)}`,
    );
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

main();
