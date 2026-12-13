// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/window/boot.ts — the window's one module (sprint 329; plan
// PLAN-2026-11-04-shell-to-react-r5.md, E4).
//
// Builds the pane registry, exposes it as `window.__vm`, hands each pane controller's snapshot to
// the window through web/app/state/shell.ts and the menu's commands through
// web/surface/menu_commands.ts, and renders the window (web/app/App.tsx) into #root. Before sprint
// 329 dc-runtime (support.js) drew the page from a template, evaluated the shell's class from a
// string, and this script attached React roots to the template's divs.

import * as React from "react";
import * as ReactDOMClient from "react-dom/client";
import { PaneRegistry } from "../controller";
import { ElectronSubstrateClient, releasePaneClient } from "../transport/pane_port_client";
import { mirrorSnapshot } from "../app/state/shell";
import { sendCommand } from "../surface/menu_commands";
import { openSession } from "./pages/records_page";
import { App } from "../app/App";
import { installSaveBeforeSend } from "../app/editor/save_for_send";
import { emit as emitSignal, VOCAB_VERSION } from "../instrumentation/signal_emitter";
import {
  PaneOpenedCause,
  RecordOpenedHow,
  Signal,
  WindowFaultedSource,
} from "../vocabulary/signals.gen";
import { daemonFetch } from "../transport/daemon_requests";

function errorClass(err: unknown): string {
  return err instanceof Error ? err.name || "Error" : "non-error";
}

function boot(): void {
  emitSignal(Signal.WINDOW_BOOTED, { vocab_version: VOCAB_VERSION });
  window.addEventListener("error", (ev) => {
    const file = ev.filename ? ev.filename.split("?")[0].split("/").pop() : "";
    emitSignal(Signal.WINDOW_FAULTED, {
      error_type: errorClass(ev.error),
      source: WindowFaultedSource.ERROR,
      where: file ? file + ":" + ev.lineno : "unknown",
    });
  });
  window.addEventListener("unhandledrejection", (ev) => {
    emitSignal(Signal.WINDOW_FAULTED, {
      error_type: errorClass(ev.reason),
      source: WindowFaultedSource.REJECTION,
      where: "unknown",
    });
  });
  const registry = new PaneRegistry({
    makeClient: (paneId) => new ElectronSubstrateClient(paneId),
    releaseClient: releasePaneClient,
  });
  const controller = registry.spawn(1);
  emitSignal(Signal.PANE_OPENED, { pane_id: 1, cause: PaneOpenedCause.START }, { pane_id: 1 });
  (window as unknown as { __vm: PaneRegistry }).__vm = registry;

  interface TapeEntry {
    paneId: number;
    tag: string;
    payload: Record<string, unknown>;
    at: number;
  }
  const tape: TapeEntry[] = [];
  (window as unknown as { __vmTape: TapeEntry[] }).__vmTape = tape;
  registry.onEvent((ev) => {
    tape.push(ev);
    if (tape.length > 500) tape.splice(0, tape.length - 500);
  });

  controller.loadDriverRoster().catch(() => undefined);
  controller.loadLiveSessions().catch(() => undefined);
  controller.loadRecentWorkspaces().catch(() => undefined);
  controller.loadBundleRoster().catch(() => undefined);

  const params = new URLSearchParams(window.location.search);
  const attachId = params.get("session");
  if (attachId) {
    controller.attachExisting(attachId).catch(() => undefined);
  }

  if (params.get("electron") === "1") document.body.setAttribute("data-electron", "1");

  registry.subscribe((paneId, snap) => mirrorSnapshot(paneId, snap));

  const host = document.getElementById("root");
  if (!host) throw new Error("reveal.html has no #root");
  installSaveBeforeSend();
  ReactDOMClient.createRoot(host).render(React.createElement(App));

  interface NativeBridge {
    isElectron?: boolean;
    onMenuCommand?: (cb: (command: string, payload: unknown) => void) => () => void;
    onDeepLink?: (cb: (url: string) => void) => () => void;
  }
  const nativeBridge = (window as unknown as { native?: NativeBridge }).native;
  if (nativeBridge?.onMenuCommand) {
    nativeBridge.onMenuCommand((command, payload) => {
      if (
        command === "toggle-meta" ||
        command === "toggle-assays" ||
        command === "toggle-editor" ||
        command === "editor-dock" ||
        command === "editor-swap" ||
        command === "editor-focus" ||
        command === "quick-open" ||
        command === "settings" ||
        command === "close-pane" ||
        command === "open" ||
        command === "save" ||
        command === "undo" ||
        command === "redo"
      ) {
        sendCommand(command);
      } else if (command === "open-record") {
        const rec = payload as { path?: string } | null;
        if (rec?.path)
          controller.attachRecordRoot(rec.path, RecordOpenedHow.OPEN_RECORD).catch(() => undefined);
      } else if (command === "close-window") {
      }
    });
  }

  if (nativeBridge?.onDeepLink) {
    nativeBridge.onDeepLink((url) => {
      const session = url.match(/^substrate:\/\/session\/(.+)$/);
      if (session) {
        const id = decodeURIComponent(session[1]);
        daemonFetch(`/api/session/${encodeURIComponent(id)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then(
            (
              m: {
                name?: string | null;
                driver?: string | null;
                workspace?: string | null;
                workspace_shape?: string | null;
                created_at?: number;
              } | null,
            ) => {
              if (!m) return;
              openSession({
                sessionId: id,
                name: m.name ?? id,
                driver: m.driver ?? "",
                status: "live",
                workspacePath: m.workspace ?? null,
                workspaceShape: m.workspace_shape ?? null,
                createdAt: m.created_at ?? 0,
              });
            },
          )
          .catch(() => undefined);
        return;
      }
      const match = url.match(/^substrate:\/\/record\/(.+)$/);
      if (!match) return;
      const recordRoot = decodeURIComponent(match[1]);
      controller.attachRecordRoot(recordRoot, RecordOpenedHow.DEEP_LINK).catch(() => undefined);
    });
  }

  console.info("[reveal] window rendered. Read window.__vm.snapshot() in DevTools.");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
