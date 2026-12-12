// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { ElectronApplication, JSHandle, Page } from "playwright";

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

/** Resolves when the app has quit. Register it before the app can quit: a close that came first is
 *  not replayed, and a run waiting on it alone would end silently, since nothing else holds the
 *  process open. */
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
