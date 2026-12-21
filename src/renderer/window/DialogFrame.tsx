// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The frame every dialog stands in: the dimmed window behind it, its panel, the look of its cancel
// button, and the two ways it closes.

import * as React from "react";
import { closeDialog } from "./dialog_state";
import { DialogClosedOutcome } from "../vocabulary/signals.gen";

const backdrop: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 50,
  background: "rgba(13,16,19,.55)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};
const panel: React.CSSProperties = {
  width: 560,
  background: "#26292e",
  border: "1px solid rgba(255,255,255,.09)",
  borderRadius: 10,
  boxShadow: "0 18px 48px rgba(0,0,0,.5)",
  padding: "18px 22px 20px",
  display: "flex",
  flexDirection: "column",
};

export const cancelButton: React.CSSProperties = {
  color: "#9aa0a8",
  border: "1px solid rgba(255,255,255,.09)",
  borderRadius: 5,
  padding: "4px 14px",
  cursor: "pointer",
};

export const cancelDialog = () => closeDialog(DialogClosedOutcome.CANCELLED);
export const confirmDialog = () => closeDialog(DialogClosedOutcome.CONFIRMED);

export function DialogFrame({
  style,
  children,
}: {
  style: React.CSSProperties;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div onClick={cancelDialog} style={backdrop}>
      <div onClick={(event) => event.stopPropagation()} style={{ ...panel, ...style }}>
        {children}
      </div>
    </div>
  );
}
