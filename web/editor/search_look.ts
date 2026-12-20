// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The colours the parts of the workspace search share, and the style of its small controls.

import type { CSSProperties } from "react";

export const FAINT = "#4a4e55";
export const DIM = "#62676f";
export const TEXT = "#b9bec5";
export const BRIGHT = "#e2e5e9";

export const glyph = (dim = false): CSSProperties => ({
  cursor: "pointer",
  color: dim ? FAINT : DIM,
  userSelect: "none",
  fontSize: 10.5,
  flex: "none",
});
