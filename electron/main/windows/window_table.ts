// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { BrowserWindow } from "electron";

/** Windows main created, by BrowserWindow id: createWindow adds each, and its `closed` removes it.
 */
const windows = new Map<number, BrowserWindow>();
const loaded = new Set<number>();
let lastFocused: BrowserWindow | null = null;

export const openWindows: ReadonlyMap<number, BrowserWindow> = windows;
export const windowOf = (windowId: number): BrowserWindow | undefined => windows.get(windowId);

export function addWindow(win: BrowserWindow): void {
  windows.set(win.id, win);
}

export function removeWindow(windowId: number): void {
  windows.delete(windowId);
  loaded.delete(windowId);
}

export function noteFocused(win: BrowserWindow): void {
  lastFocused = win;
}

/** A window joins the loaded set on did-finish-load. */
export function noteLoaded(win: BrowserWindow): void {
  loaded.add(win.id);
}

export const hasLoaded = (win: BrowserWindow): boolean => loaded.has(win.id);

// UI sprint 147: any number of windows share the one backend. Commands act on the focused window,
// or the most recently focused one when none is (a menu click with every window minimised).
export function currentWindow(): BrowserWindow | null {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused) return focused;
  if (lastFocused && !lastFocused.isDestroyed()) return lastFocused;
  return BrowserWindow.getAllWindows()[0] || null;
}
