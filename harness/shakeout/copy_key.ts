// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// ⌘C copies; Ctrl+C in an empty prompt interrupts the focused pane's turn (sprint 325; plan
// PLAN-2026-11-04-shell-to-react-r5.md, E3, F336).
//
// Before: reveal.ts took Ctrl+C and ⌘C alike, so on macOS ⌘C with no selection in the prompt sent
// an interrupt; and it held pane 1's controller, so Ctrl+C in any pane interrupted pane 1's
// session.
//
// An interrupt is a POST to /api/session/<id>/interrupt. Steps: bind pane 1 (deterministic), send a
// turn, wait for it to park. In pane 1's empty prompt ⌘C, then Ctrl+C: once Ctrl+C's interrupt has
// arrived, it is the only one, and it names pane 1's session (the key handler runs ⌘C's first, so
// an interrupt from it would have come before). Typed text selected and ⌘C puts it on the clipboard
// and sends no interrupt. Split; pane 2 opens a session; Ctrl+C in pane 2's empty prompt interrupts
// pane 2's session.
// An interrupt is read where the window host sends it, at the daemon's socket
// (library/daemon_relay.ts `watchDaemon` `waitFor`, sprint 704: since cards 681 to 691 the window
// host makes the request, so the page's `request` event never fired).

import { _electron as electron, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp } from "../library/window_reading";
import { watchDaemon } from "../library/daemon_relay";
import type { RequestMatch } from "../library/daemon_relay_contract";

const sid = (win: Page, pane: number) =>
  win.evaluate((id) => (window as any).__vm.get(id).snapshot().sessionId as string, pane);

const INTERRUPT: RequestMatch = { method: "POST", path: /^\/api\/session\/[^/]+\/interrupt$/ };

async function main(): Promise<void> {
  const launch = launchArgs();
  const relay = watchDaemon(launch, "copy_key");
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  const seen: string[] = [];
  /** The sessions named by the interrupts the daemon's socket has seen, in the order sent. */
  const interrupts = (): string[] =>
    relay
      .seen(INTERRUPT)
      .map((request) =>
        decodeURIComponent(/^\/api\/session\/([^/?]+)\/interrupt/.exec(request.path)?.[1] ?? ""),
      );
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win, "deterministic");
    const bar1 = win.locator('[data-pane="1"] textarea[data-input-bar]');
    await bar1.fill("hello");
    await win.keyboard.press("Enter");
    await win.waitForFunction(
      () => !!(window as any).__vm.get(1).snapshot().parkReason,
      undefined,
      { timeout: 30_000 },
    );
    const one = await sid(win, 1);

    await bar1.click();
    await win.keyboard.press("Meta+c");
    await win.keyboard.press("Control+c");
    const until = async (n: number): Promise<void> => {
      await relay.waitFor(INTERRUPT, "sent", 10_000, { count: n }).catch(() => {
        throw new Error(`waited for interrupt ${n}; ${interrupts().length} arrived`);
      });
    };
    await until(1);
    await settled(win);
    if (interrupts().length !== 1 || interrupts()[0] !== one)
      throw new Error(
        `⌘C then Ctrl+C in pane 1's empty prompt sent ${JSON.stringify(interrupts())}; expected one interrupt, for ${one}`,
      );
    seen.push("⌘C sent no interrupt; Ctrl+C one, for pane 1's session");

    await bar1.fill("copy me");
    await bar1.press("Meta+a");
    await win.keyboard.press("Meta+c");
    const clip = await app.evaluate(({ clipboard }) => clipboard.readText());
    await settled(win);
    if (clip !== "copy me")
      throw new Error(`⌘C on a selection put ${JSON.stringify(clip)} on the clipboard`);
    if (interrupts().length !== 1)
      throw new Error(`⌘C on a selection sent an interrupt: ${JSON.stringify(interrupts())}`);
    seen.push("⌘C on a selection copied it");
    await bar1.fill("");

    await win.keyboard.press("Meta+d");
    await win.waitForFunction(
      () => document.querySelectorAll("[data-pane]").length === 2,
      undefined,
      { timeout: 5_000 },
    );
    await win.evaluate(() => (window as any).__vm.get(2).openSession({ driver: "deterministic" }));
    const bar2 = win.locator('[data-pane="2"] textarea[data-input-bar]');
    await bar2.waitFor({ timeout: 10_000 });
    const two = await sid(win, 2);
    await bar2.click();
    await win.keyboard.press("Control+c");
    await until(2);
    if (interrupts()[1] !== two)
      throw new Error(
        `Ctrl+C in pane 2's prompt interrupted ${interrupts()[1]}; pane 2's session is ${two}, pane 1's ${one}`,
      );
    seen.push("Ctrl+C in pane 2 interrupted pane 2's session");

    console.log(`copy_key: ok — ${seen.join("; ")}`);
    code = 0;
  } catch (e) {
    console.error(`copy_key: FAIL — ${(e as Error).message}; passed: ${seen.join("; ") || "none"}`);
  } finally {
    await app.close().catch(() => undefined);
    relay.stop();
    launch.cleanup();
  }
  process.exit(code);
}

main();
