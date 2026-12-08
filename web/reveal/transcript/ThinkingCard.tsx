// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 555 — the thinking row: dimmed, collapsible, formatted like output text.
//
// The thinking text renders through the same markdown path as a model reply (`ReplyBlocks`).
// Collapsed, it is clamped to one line with an ellipsis; click to expand the whole text, click
// again to collapse. The content is rendered once and only the clamp changes, so there is no
// separate summary line to duplicate the first line and no gap between a summary and its body.

import * as React from "react";
import { ReplyBlocks } from "./ModelReply";
import { useRevealedText } from "./reveal_text";

interface Props {
  text: string;
  seq: number | null;
  revealKey: string;
}

// Open state per seq, outliving a remount, as ToolCard's `openByCallId` does: the panes view and
// meta's transcript column each draw their own <Transcript>, so a per-instance useState would lose
// the flag on a view switch.
const openBySeq: Map<number, boolean> = new Map();

const ThinkingCardInner: React.FC<Props> = ({ text, seq, revealKey }) => {
  const shown = useRevealedText(text, revealKey);
  const key = typeof seq === "number" ? seq : -1;
  const [isOpen, setIsOpen] = React.useState<boolean>(openBySeq.get(key) ?? false);
  const onToggle = React.useCallback(
    (event: React.SyntheticEvent<HTMLDetailsElement>) => {
      const next = event.currentTarget.open;
      setIsOpen(next);
      openBySeq.set(key, next);
    },
    [key],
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
                // Collapsed: one line of the rendered text, ellipsised. No separate summary text, so
                // the first line is not duplicated when the row expands.
                display: "-webkit-box",
                WebkitBoxOrient: "vertical",
                WebkitLineClamp: 1,
                overflow: "hidden",
              }),
        }}
      >
        <ReplyBlocks text={shown} plain />
      </summary>
    </details>
  );
};

export const ThinkingCard = React.memo(ThinkingCardInner);
