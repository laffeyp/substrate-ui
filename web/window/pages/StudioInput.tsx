// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The text box Studio's form and its run bar are filled in with.

import * as React from "react";

const box: React.CSSProperties = {
  background: "#1a1c20",
  border: "1px solid rgba(255,255,255,.07)",
  borderRadius: 5,
  padding: "5px 11px",
  color: "#e2e5e9",
  fontFamily: "inherit",
  fontSize: 12,
  outline: "none",
};

export function StudioInput({
  value,
  style,
  onChange,
}: {
  value: string;
  style: React.CSSProperties;
  onChange: (value: string) => void;
}): React.ReactElement {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      style={{ ...box, ...style }}
    />
  );
}
