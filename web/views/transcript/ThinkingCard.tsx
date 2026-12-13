// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 555 — the thinking row: dimmed, collapsible, formatted like output text.
//
// The thinking text renders through the same markdown path as a model reply (`ReplyBlocks`).
// Collapsed, it is clamped to one line with an ellipsis; click to expand the whole text, click
// again to collapse. The content is rendered once and only the clamp changes, so there is no
// separate summary line to duplicate the first line and no gap between a summary and its body.

import * as React from "react";
import { settings } from "../../surface/viewer_settings";
import { ReplyBlocks } from "./ModelReply";

interface RowOverride {
  gen: number;
  open: boolean;
}

export function rowOpen(override: boolean | undefined, globalOpen: boolean): boolean {
  return override ?? globalOpen;
}

export function liveOverride(entry: RowOverride | undefined, gen: number): boolean | undefined {
  return entry !== undefined && entry.gen === gen ? entry.open : undefined;
}

interface Props {
  text: string;
  seq: number | null;
}

// Open state per seq, outliving a remount, as ToolCard's `openByCallId` does: the panes view and
// meta's transcript column each draw their own <TranscriptView>, so a per-instance useState would
// lose the flag on a view switch.
const openBySeq: Map<number, RowOverride> = new Map();

const subscribeSettings = (listener: () => void): (() => void) => settings.subscribe(listener);

const ThinkingCardInner: React.FC<Props> = ({ text, seq }) => {
  const key = typeof seq === "number" ? seq : -1;
  const globalOpen = React.useSyncExternalStore(
    subscribeSettings,
    () => settings.getSnapshot().thinkingOpen,
  );
  const gen = React.useSyncExternalStore(
    subscribeSettings,
    () => settings.getSnapshot().thinkingGen,
  );
  const [entry, setEntry] = React.useState<RowOverride | undefined>(openBySeq.get(key));
  const isOpen = rowOpen(liveOverride(entry, gen), globalOpen);
  const onToggle = React.useCallback(
    (event: React.SyntheticEvent<HTMLDetailsElement>) => {
      const next = event.currentTarget.open;
      if (next === isOpen) return;
      const made = { gen, open: next };
      setEntry(made);
      openBySeq.set(key, made);
    },
    [key, gen, isOpen],
  );
  return (
    <details
      open={isOpen}
      onToggle={onToggle}
      style={{ display: "inline-block", verticalAlign: "top", width: "calc(100% - 24px)" }}
    >
      <summary
        style={{
          cursor: "pointer",
          listStyle: "none",
          ...(isOpen
            ? {}
            : {
                // Collapsed: one line of the rendered text, ellipsised. No separate summary text,
                // so the first line is not duplicated when the row expands.
                display: "-webkit-box",
                WebkitBoxOrient: "vertical",
                WebkitLineClamp: 1,
                overflow: "hidden",
              }),
        }}
      >
        <ReplyBlocks text={text} plain />
      </summary>
    </details>
  );
};

export const ThinkingCard = React.memo(ThinkingCardInner);
