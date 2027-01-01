// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Window discovery, boot measurements and the streaming session rig.

import { join } from "node:path";
import type { ElectronApplication, JSHandle, Page } from "playwright";
import type { Launch } from "../library/launch";
import { openedWindows } from "../library/trace_reading";
import { waitForApp } from "../library/window_reading";
import { editorWorkspace, type Ctx } from "../library/editor_load_exercise";
import { Network } from "../library/request_tracker";
import { Steps, pollUntil } from "../library/step_verdicts";
import {
  createSession,
  smallWorkspace,
  type Session,
  type TurnStart,
} from "../library/streaming_sessions";
import { FourWindowsReport } from "./four_windows_report";
import { BOOT_BOUND, measureBoot, type BootProbe, type BootWindow } from "./window_boot_measure";

export const WINDOWS = Number(process.env.WINDOWS ?? 4);
export const PANES = Number(process.env.PANES ?? 3);
export const TURNS = (process.env.WINDOW_TURNS ?? "node") as TurnStart;

export interface Win extends BootWindow {
  bw: JSHandle | null;
  ctx: Ctx | null;
  sessions: string[];
  extra: string | null;
  booted: boolean;
}

export type Drawn = Win & { page: Page; bw: JSHandle; ctx: Ctx };
export const isDrawn = (host: Win): host is Drawn =>
  host.booted && host.page !== null && host.bw !== null && host.ctx !== null;

export const net = new Network();
export const wins: Win[] = [];
const owner = new Map<string, { win: number; pane: number }>();
export let port = "";
export let origin = "";
export const report = new FourWindowsReport(net, wins, owner, {
  windows: WINDOWS,
  panes: PANES,
  turns: TURNS,
});
export const steps = new Steps(
  () => report.streamLine(),
  () => report.pendingNames(),
);
export const verdicts = steps.verdicts;
export const probe: BootProbe = { net, port: () => port, streamLine: () => report.streamLine() };

function watchWindow(page: Page, no: number): void {
  net.watch(page, origin, no);
  void net.watchClient(page, no).catch(() => undefined);
}

const awaitingPage: Win[] = [];

function onWindow(page: Page): void {
  const host = awaitingPage.shift();
  if (!host) return;
  host.page = page;
  watchWindow(page, host.no);
}

export async function ready(app: ElectronApplication, host: Win, shots: string): Promise<Drawn> {
  const page = host.page as Page;
  await waitForApp(page);
  const bw = await app.browserWindow(page);
  const id = await bw.evaluate((handle) => (handle as unknown as { id: number }).id);
  if (id !== host.id)
    throw new Error(
      `w${host.no} is BrowserWindow ${host.id} in main's trace and ${id} in Playwright: the windows' pages did not come in the order the windows were made`,
    );
  await bw.evaluate((handle) =>
    (handle as unknown as { setContentSize(width: number, height: number): void }).setContentSize(
      1512,
      945,
    ),
  );
  const save = () =>
    bw.evaluate((handle) => {
      (
        handle as unknown as { webContents: { send(channel: string, payload: unknown): void } }
      ).webContents.send("menu:command", "save");
    });
  const shot = async () => {
    await page.screenshot({ path: join(shots, `window-${host.no}-measured.png`) });
  };
  host.bw = bw;
  host.ctx = { win: page, net, steps, save, shot };
  return host as Drawn;
}

async function openWindow(
  app: ElectronApplication,
  launch: Launch,
  no: number,
): Promise<{ host: Win; openedAt: number }> {
  if (no === 1) {
    const first = await app.firstWindow({ timeout: 30_000 });
    await net.watchClient(first, 1);
    await waitForApp(first);
    origin = new URL(first.url()).origin;
    port = new URL(origin).port;
    watchWindow(first, 1);
    app.on("window", onWindow);
    const opened = await pollUntil(
      "window 1's WINDOW_OPENED in main.jsonl",
      5_000,
      () => Promise.resolve(openedWindows(launch)),
      (records) => records.length >= 1,
    );
    return {
      host: {
        no,
        id: opened[0].id,
        page: first,
        bw: null,
        ctx: null,
        sessions: [],
        extra: null,
        booted: false,
        note: "",
      },
      openedAt: opened[0].wall,
    };
  }
  const host: Win = {
    no,
    id: -1,
    page: null,
    bw: null,
    ctx: null,
    sessions: [],
    extra: null,
    booted: false,
    note: "",
  };
  awaitingPage.push(host);
  await app.evaluate(({ Menu }) => {
    Menu.getApplicationMenu()?.getMenuItemById("menu-new-window")?.click();
  });
  const opened = await pollUntil(
    `w${no}'s WINDOW_OPENED in main.jsonl`,
    5_000,
    () => Promise.resolve(openedWindows(launch)),
    (records) => records.length >= no,
  );
  host.id = opened[no - 1].id;
  return { host, openedAt: opened[no - 1].wall };
}

export async function bootNew(
  app: ElectronApplication,
  launch: Launch,
  shots: string,
  no: number,
): Promise<Win> {
  const { host, openedAt } = await openWindow(app, launch, no);
  wins.push(host);
  host.booted = await steps.step(
    `w${no} first paint and boot loaders within ${BOOT_BOUND} ms of WINDOW_OPENED`,
    BOOT_BOUND,
    () =>
      measureBoot(
        probe,
        app,
        launch,
        host,
        `w${no} open`,
        openedAt,
        0,
        join(shots, `window-${no}-boot.png`),
      ),
  );
  return host;
}
export async function createSessions(api: Session, host: Win): Promise<void> {
  const roots = [
    editorWorkspace(`w${host.no}`),
    ...Array.from({ length: PANES - 1 }, (_, index) => smallWorkspace(`w${host.no}p${index + 2}`)),
  ];
  host.sessions = await Promise.all(
    roots.map((root, index) => createSession(api, `windows-w${host.no}-p${index + 1}`, root, true)),
  );
  host.sessions.forEach((id, index) => owner.set(id, { win: host.no, pane: index + 1 }));
  host.extra = await createSession(
    api,
    `windows-w${host.no}-extra`,
    smallWorkspace(`w${host.no}extra`),
    false,
  );
  owner.set(host.extra, { win: host.no, pane: PANES + 1 });
}
