// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as React from "react";

// Frame 24a's values, from the sheet of record (Substrate Shell Directions v11).
export const CARD = "#212327";
export const SELECT = "#2e3138";
export const FAINT = "#4a4e55";
export const DIM = "#62676f";
export const MID = "#9aa0a8";
export const TEXT = "#b9bec5";
export const BRIGHT = "#e2e5e9";
const RULE = "1px solid rgba(255,255,255,.055)";
const HEAD: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  fontSize: 9.5,
  letterSpacing: ".12em",
  color: DIM,
  whiteSpace: "nowrap",
};
const META: React.CSSProperties = {
  marginLeft: "auto",
  letterSpacing: 0,
  fontSize: 10,
  color: DIM,
};

/** OUTLINE and CHANGES: plain headers (24a draws them without a fold glyph; D85 names the ▸
 * sections). */
export function Plain({
  name,
  meta,
  children,
}: {
  name: string;
  meta?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div data-inspector-section={name}>
      <div style={{ ...HEAD, padding: "10px 14px 5px" }}>
        {name.toUpperCase()}
        {meta && <span style={META}>{meta}</span>}
      </div>
      {children}
    </div>
  );
}

/** ACTIVITY, HISTORY, INFO: ruled above, drawn open, folding on ▾/▸ (D85). */
export function Folding({
  name,
  meta,
  children,
  openOn,
}: {
  name: string;
  meta?: string;
  children: React.ReactNode;
  openOn?: number;
}): React.ReactElement {
  const [open, setOpen] = React.useState(true);
  // A key that goes to the section (⌘F for FIND / REPLACE) opens it.
  React.useEffect(() => {
    if (openOn) setOpen(true);
  }, [openOn]);
  return (
    <div data-inspector-section={name} data-open={open ? "1" : "0"} style={{ borderTop: RULE }}>
      <div
        onClick={() => setOpen(!open)}
        style={{ ...HEAD, padding: "9px 14px 4px", cursor: "pointer" }}
      >
        <span style={{ color: FAINT }}>{open ? "▾" : "▸"}</span>
        {name.toUpperCase()}
        {meta && <span style={META}>{meta}</span>}
      </div>
      {open && children}
    </div>
  );
}
