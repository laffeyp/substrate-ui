// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Keeps a click on a picker row's arrow from reaching what is behind the arrow. A key opens the
// same row with no event.

export function stopClick(event: unknown): void {
  const click = event as { stopPropagation?: () => void } | undefined;
  click?.stopPropagation?.();
}
