// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The pane registry the boot script leaves on `window.__vm`, and a pane's controller in it.

import type { PaneRegistry, RunController } from "../controller";

export const paneRegistry = (): PaneRegistry | undefined =>
  (window as unknown as { __vm?: PaneRegistry }).__vm;

export const controllerOf = (paneId: number): RunController | undefined =>
  paneRegistry()?.get(paneId);
