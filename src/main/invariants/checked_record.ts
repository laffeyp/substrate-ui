// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { Signal } from "../../shared/signals.gen";

export interface CheckedRecord {
  process: string;
  window_id: number | null;
  pane_id?: number | null;
  name: string;
  payload?: Record<string, unknown>;
}

export interface Broken {
  rule: string;
  context: Record<string, unknown>;
  window_id: number | null;
}

const SIGNALS: ReadonlySet<string> = new Set(Object.values(Signal));

export const tagOf = (record: CheckedRecord): Signal | null =>
  SIGNALS.has(record.name) ? (record.name as Signal) : null;

export const paneOf = (record: CheckedRecord): number | null =>
  record.pane_id ?? (typeof record.payload?.pane_id === "number" ? record.payload.pane_id : null);

export const isWindow = (record: CheckedRecord, windowId: number | null): boolean =>
  record.process === "window" && record.window_id === windowId;

export const broken = (
  rule: string,
  windowId: number | null,
  state: Record<string, unknown>,
  recent: readonly CheckedRecord[],
): Broken => ({ rule, window_id: windowId, context: { state, recent: recent.slice() } });
