// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor view's last EDITOR_DRAWN record, painted as rows of cells at the view's bottom-left
// corner, where a gate reads it back from a screenshot.

import * as React from "react";
import { editor } from "./editor_pane_state";
import {
  ANCHOR_CELL,
  ANCHOR_ONE,
  ANCHOR_ZERO,
  encodeAnchor,
  encodeAnchor2,
  encodeAnchor3,
} from "./instrumentation/pixel_anchor";

const ROW: React.CSSProperties = { display: "flex", height: ANCHOR_CELL };

function Cells({ bits }: { bits: readonly number[] }): React.ReactElement {
  return (
    <>
      {bits.map((bit, index) => (
        <div
          key={index}
          style={{
            width: ANCHOR_CELL,
            height: ANCHOR_CELL,
            background: bit ? ANCHOR_ONE : ANCHOR_ZERO,
          }}
        />
      ))}
    </>
  );
}

export function AnchorStrip(): React.ReactElement | null {
  const { anchor, anchor2, anchor3 } = React.useSyncExternalStore(
    editor.subscribe,
    editor.getSnapshot,
    editor.getSnapshot,
  );
  if (!anchor) return null;
  return (
    <div
      data-editor-anchor={String(anchor.seq)}
      aria-hidden="true"
      style={{
        position: "absolute",
        left: 0,
        bottom: 0,
        display: "flex",
        flexDirection: "column",
        pointerEvents: "none",
        zIndex: 1,
      }}
    >
      {anchor3 && (
        <div data-editor-anchor3={String(anchor3.seq)} style={ROW}>
          <Cells bits={encodeAnchor3(anchor3)} />
        </div>
      )}
      {anchor2 && (
        <div data-editor-anchor2={String(anchor2.seq)} style={ROW}>
          <Cells bits={encodeAnchor2(anchor2)} />
        </div>
      )}
      <div style={ROW}>
        <Cells bits={encodeAnchor(anchor)} />
      </div>
    </div>
  );
}
