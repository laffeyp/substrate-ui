// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Text that differs from one run of the app to the next, and the fixed stand-in the pixel capture
// writes in its place before each screenshot (sprints 192, 198, 199; plan
// PLAN-2026-11-04-shell-to-react-r4.md).
//
// Sprints 192-199 masked these values with boxes drawn over them. Each fix to the boxes (clip to
// scroll areas, cover only the characters, skip text under an opaque layer, keep text under a
// dialog's backdrop, fix the box's width) left a case where the box still moved with the value: a
// value that changes length changes its box, and a `t+` time overflows its 50px column. The capture
// now replaces each value in the page's text with a stand-in of fixed text, so the screen draws the
// same characters in the same place on every run, and the layout around them is compared as drawn.
// React leaves a text node alone while its computed value is unchanged, so a redraw keeps the
// stand-in until the value itself changes.

export interface VolatileText {
  name: string;
  source: string;
  stand: string;
}

export const VOLATILE_TEXT: readonly VolatileText[] = [
  {
    name: "elapsed",
    source: String.raw`\bt\+\d+(\.\d+)?(ms|s|m\d{2}s|h\d{2}m|d\d{2}h|mo\d{2}d)?`,
    stand: "t+··",
  },
  { name: "relative time", source: String.raw`\b\d+(\.\d+)?(s|m|h|d|w) ago\b`, stand: "·· ago" },
  {
    name: "reply digest",
    source: String.raw`(?<=stub\[\d+\]:)[0-9a-f]{12}\b`,
    stand: "············",
  },
  { name: "session id", source: String.raw`\bs_[0-9a-f]{4,}`, stand: "s_····" },
  { name: "ulid", source: String.raw`\b[0-9A-HJKMNP-TV-Z]{26}\b`, stand: "ULID" },
  {
    name: "temp path",
    source: String.raw`(/private)?/var/folders/\S+|/tmp/\S+|electron-shakeout-[A-Za-z0-9]+`,
    stand: "/tmp/·",
  },
  { name: "duration", source: String.raw`\b\d+(\.\d+)?(ms|s)\b|\b\d+m\d{2}s\b`, stand: "·s" },
];

export function normalizeVolatileText(
  patterns: readonly { source: string; stand: string }[],
): number {
  let replaced = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  for (const node of nodes) {
    let text = node.data;
    for (const p of patterns) {
      text = text.replace(new RegExp(p.source, "g"), () => {
        replaced += 1;
        return p.stand;
      });
    }
    if (text !== node.data) node.data = text;
  }
  return replaced;
}
