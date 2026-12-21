// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { ElectronApplication, JSHandle, Page } from "playwright";
import type { Launch } from "./launch";
import { backendPids } from "./process_lookup";
import { sleep, type Steps } from "./step_verdicts";
import { settled } from "./window_reading";

export const QUIT_BOUND = 3_000;
const DEFAULT_WIDTH = 1512;
const DEFAULT_HEIGHT = 945;

export async function clickMenuItem(app: ElectronApplication, id: string): Promise<void> {
  await app.evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
    if (!item) throw new Error("menu item not found: " + itemId);
    (item as unknown as { click(): void }).click();
  }, id);
}

export async function openNewWindow(app: ElectronApplication, timeout = 20_000): Promise<Page> {
  const [page] = await Promise.all([
    app.waitForEvent("window", { timeout }),
    clickMenuItem(app, "menu-new-window"),
  ]);
  return page;
}

export async function setContentSize(
  app: ElectronApplication,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, [contentWidth, contentHeight]) => {
      BrowserWindow.getAllWindows()[0].setContentSize(contentWidth, contentHeight);
    },
    [width, height],
  );
}

export async function setHandleContentSize(
  handle: JSHandle,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
): Promise<void> {
  await handle.evaluate(
    (window, [contentWidth, contentHeight]) =>
      (window as unknown as { setContentSize(width: number, height: number): void }).setContentSize(
        contentWidth,
        contentHeight,
      ),
    [width, height],
  );
}

export async function stubOpenDialog(app: ElectronApplication, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, picked) => {
    (dialog as unknown as { showOpenDialog: unknown }).showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [picked] });
  }, folder);
}

export async function stubOpenExternal(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }) => {
    const holder = globalThis as unknown as { __opened: string[] };
    holder.__opened = [];
    shell.openExternal = (url: string) => {
      holder.__opened.push(url);
      return Promise.resolve();
    };
  });
}

export function openedExternally(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(() => (globalThis as unknown as { __opened?: string[] }).__opened ?? []);
}

export function closing(app: ElectronApplication, bound: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`the app did not quit within ${bound} ms`)),
      bound,
    );
    app.on("close", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export async function closeAndWait(app: ElectronApplication, bound: number): Promise<void> {
  const quit = closing(app, bound);
  await app.close().catch(() => undefined);
  await quit;
}

export async function quit(
  app: ElectronApplication,
  launch: Launch,
  steps: Steps,
  bound: number,
  who: string,
): Promise<void> {
  const gone = new Promise<void>((resolve) => app.process().once("exit", () => resolve()));
  const started = Date.now();
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await gone;
  for (let tick = 0; tick < 100 && backendPids(launch.state).length > 0; tick++) await sleep(100);
  const ms = Date.now() - started;
  console.log(`${who}: quit took ${ms} ms (bound ${bound} ms)`);
  steps.verdicts.push({
    name: "quit",
    bound,
    ms,
    ok: ms <= bound,
    why: `the quit took ${ms} ms`,
    streams: "",
  });
}

export async function clickMenuItemIfThere(app: ElectronApplication, id: string): Promise<void> {
  await app.evaluate(({ Menu }, itemId) => {
    Menu.getApplicationMenu()?.getMenuItemById(itemId)?.click();
  }, id);
}

export async function sizeWindow(
  app: ElectronApplication,
  win: Page,
  width: number,
  height: number,
): Promise<void> {
  await setContentSize(app, width, height);
  await win.waitForFunction((wanted) => window.innerWidth === wanted, width, { timeout: 10_000 });
  await settled(win);
}
