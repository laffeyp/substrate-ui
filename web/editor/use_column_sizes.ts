// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The sizes of the editor's columns: read when the view opens, changed by dragging a column's edge,
// and kept when the drag ends.

import * as React from "react";
import { clampSize, loadSizes, saveSizes, type EditorSizes } from "./column_sizes";
import type { EditorState } from "./editor_pane_state";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import {
  EditorColumnResizedColumn,
  EditorColumnResizedEnded,
  Signal,
} from "../vocabulary/signals.gen";

type SizedColumn = keyof EditorSizes;

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

function growth(column: SizedColumn, right: number, down: number, swapped: boolean): number {
  if (column === "bottom") return -down;
  if (column === "side") return -right;
  const atStart = column === "left" ? !swapped : swapped;
  return atStart ? right : -right;
}

function dragEnd(released: boolean, cancelled: boolean): EditorColumnResizedEnded {
  if (released) return EditorColumnResizedEnded.POINTERUP;
  if (cancelled) return EditorColumnResizedEnded.CANCELLED;
  return document.hasFocus()
    ? EditorColumnResizedEnded.CAPTURE_LOST
    : EditorColumnResizedEnded.BLURRED;
}

export function useColumnSizes(
  paneId: number,
  dock: EditorState["dock"],
  swapped: boolean,
): {
  sizes: EditorSizes;
  view: React.RefObject<HTMLDivElement>;
  grab: (column: SizedColumn, event: React.PointerEvent) => void;
} {
  const [sizes, setSizes] = React.useState<EditorSizes>(() => loadSizes("code", storage()));
  const view = React.useRef<HTMLDivElement>(null);
  const grab = (column: SizedColumn, event: React.PointerEvent) => {
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    const start = { right: event.clientX, down: event.clientY, size: sizes[column] };
    let now = sizes;
    let released = false;
    let cancelled = false;
    const move = (moved: PointerEvent) => {
      const bounds = view.current!.getBoundingClientRect();
      const grown = growth(
        column,
        moved.clientX - start.right,
        moved.clientY - start.down,
        swapped,
      );
      now = {
        ...now,
        [column]: clampSize(column, start.size + grown, now, bounds, dock === "right"),
      };
      setSizes(now);
    };
    const release = () => {
      released = true;
    };
    const cancel = () => {
      cancelled = true;
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", release);
      handle.removeEventListener("pointercancel", cancel);
      handle.removeEventListener("lostpointercapture", end);
      const ended = dragEnd(released, cancelled);
      saveSizes("code", now, storage());
      emitSignal(
        Signal.EDITOR_COLUMN_RESIZED,
        {
          column: (column === "side" ? "bottom" : column) as EditorColumnResizedColumn,
          size: now[column],
          ended,
        },
        { pane_id: paneId },
      );
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", release);
    handle.addEventListener("pointercancel", cancel);
    handle.addEventListener("lostpointercapture", end);
  };
  return { sizes, view, grab };
}
