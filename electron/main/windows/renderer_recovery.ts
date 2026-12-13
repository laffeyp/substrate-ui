// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { dialog, type BrowserWindow } from "electron";
import {
  RendererGoneReason,
  RendererRecoveryChosenAction,
  RendererRecoveryOfferedReason,
  Signal,
} from "../../signals.gen";
import { appPageUrlWithoutRestore } from "../daemon_process";
import { traceEmit } from "../trace/trace";
import { asEnum } from "../trace/vocabulary_spellings";

const RAPID_CRASH_GUARD_MS = 60_000;
const lastReopenAt = new Map<number, number>();
const unresponsiveDialogShown = new Set<number>();

export function watchRendererRecovery(win: BrowserWindow) {
  const windowId = win.id;
  // A window's renderer that dies or hangs, and a preload that throws (v0.24, P-0.24-FAULTS): the
  // window cannot write these itself. Listening changes nothing; Electron does what it did before.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises -- Electron ignores a listener's return value, so the dialog flow runs as it always has; a rejection stays unhandled, as before
  win.webContents.on("render-process-gone", async (_e, details) => {
    const reason = asEnum(RendererGoneReason, details.reason, RendererGoneReason.ABNORMAL_EXIT);
    traceEmit(Signal.RENDERER_GONE, { reason, exit_code: details.exitCode }, windowId);
    const lastReopen = lastReopenAt.get(windowId);
    const rapid = lastReopen != null && Date.now() - lastReopen < RAPID_CRASH_GUARD_MS;
    traceEmit(
      Signal.RENDERER_RECOVERY_OFFERED,
      {
        reason: asEnum(
          RendererRecoveryOfferedReason,
          details.reason,
          RendererRecoveryOfferedReason.ABNORMAL_EXIT,
        ),
        exit_code: details.exitCode,
        rapid,
      },
      windowId,
    );
    const { response } = rapid
      ? await dialog.showMessageBox({
          type: "error",
          title: "This window crashed again",
          message: "This window crashed again",
          detail:
            "The window terminated unexpectedly (reason: '" +
            reason +
            "', code: '" +
            details.exitCode +
            "') within " +
            Math.round(RAPID_CRASH_GUARD_MS / 1000) +
            " seconds of the last reopen.\n\nReopen without loading the previous sessions?",
          buttons: ["Reopen Empty", "Close"],
          defaultId: 0,
          cancelId: 1,
        })
      : await dialog.showMessageBox({
          type: "error",
          title: "This window terminated unexpectedly",
          message: "This window terminated unexpectedly",
          detail:
            "The window terminated unexpectedly (reason: '" +
            reason +
            "', code: '" +
            details.exitCode +
            "').",
          buttons: ["Reopen", "Close"],
          defaultId: 0,
          cancelId: 1,
        });
    if (response === 0) {
      const action = rapid
        ? RendererRecoveryChosenAction.REOPEN_EMPTY
        : RendererRecoveryChosenAction.REOPEN;
      traceEmit(Signal.RENDERER_RECOVERY_CHOSEN, { action }, windowId);
      lastReopenAt.set(windowId, Date.now());
      if (rapid) {
        const url = appPageUrlWithoutRestore();
        setTimeout(() => {
          if (!win.isDestroyed()) void win.loadURL(url);
        }, 0);
      } else {
        setTimeout(() => {
          if (!win.isDestroyed()) win.webContents.reload();
        }, 0);
      }
      win.webContents.once("did-finish-load", () => {
        traceEmit(Signal.WINDOW_REOPENED, {}, windowId);
      });
    } else {
      traceEmit(
        Signal.RENDERER_RECOVERY_CHOSEN,
        { action: RendererRecoveryChosenAction.CLOSE },
        windowId,
      );
      if (!win.isDestroyed()) win.close();
    }
  });
  let unresponsiveAt: number | null = null;
  // Electron repeats unresponsive about every 16 s while a renderer stays hung (measured on
  // Electron 44, 2026-11-08): one record per hang, timed from its first report.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises -- Electron ignores a listener's return value, so the dialog flow runs as it always has; a rejection stays unhandled, as before
  win.on("unresponsive", async () => {
    if (unresponsiveAt !== null) return;
    unresponsiveAt = performance.now();
    traceEmit(Signal.WINDOW_UNRESPONSIVE, {}, windowId);
    if (unresponsiveDialogShown.has(windowId)) return;
    unresponsiveDialogShown.add(windowId);
    const { response } = await dialog.showMessageBox({
      type: "warning",
      title: "This window is not responding",
      message: "This window is not responding",
      detail: "The window stopped responding. It may recover on its own, or it can be reloaded.",
      buttons: ["Reopen", "Keep Waiting", "Close"],
      defaultId: 1,
      cancelId: 1,
    });
    unresponsiveDialogShown.delete(windowId);
    if (response === 0) {
      traceEmit(
        Signal.RENDERER_RECOVERY_OFFERED,
        {
          reason: RendererRecoveryOfferedReason.ABNORMAL_EXIT,
          exit_code: 0,
          rapid: false,
        },
        windowId,
      );
      traceEmit(
        Signal.RENDERER_RECOVERY_CHOSEN,
        { action: RendererRecoveryChosenAction.REOPEN },
        windowId,
      );
      lastReopenAt.set(windowId, Date.now());
      setTimeout(() => {
        if (!win.isDestroyed()) win.webContents.reload();
      }, 0);
      win.webContents.once("did-finish-load", () => {
        traceEmit(Signal.WINDOW_REOPENED, {}, windowId);
      });
    } else if (response === 2) {
      traceEmit(
        Signal.RENDERER_RECOVERY_OFFERED,
        {
          reason: RendererRecoveryOfferedReason.ABNORMAL_EXIT,
          exit_code: 0,
          rapid: false,
        },
        windowId,
      );
      traceEmit(
        Signal.RENDERER_RECOVERY_CHOSEN,
        { action: RendererRecoveryChosenAction.CLOSE },
        windowId,
      );
      if (!win.isDestroyed()) win.close();
    }
  });
  win.on("responsive", () => {
    if (unresponsiveAt === null) return;
    traceEmit(
      Signal.WINDOW_RESPONSIVE,
      { unresponsive_ms: Math.round(performance.now() - unresponsiveAt) },
      windowId,
    );
    unresponsiveAt = null;
  });
}
