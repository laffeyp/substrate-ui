// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 073 — model-reply block renderer.
//
// Consumes `mdBlocks` + `renderBlock` from `web/views/markdown.ts`
// and emits the block markup the dc-runtime page drew for a reply, byte for byte.
// Wrapped in `React.memo` so a re-render only happens when the raw
// text changes.

import * as React from "react";
import { mdBlocks, renderBlock } from "../../views/markdown";
import type { RenderedBlock, RenderedInline } from "../../views/markdown";
import { ReplyCode } from "./ToolText";

interface Props {
  text: string;
}

function inlineSpan(inline: RenderedInline, key: number, plain: boolean): React.ReactElement {
  // `plain` (the thinking row): every inline segment reads as the row's own grey — no inline-code
  // box, no brighter emphasis colour — so the reasoning is one flat grey text, formatted but not
  // highlighted. Bold and italic keep their weight and slant; only the colour and the code box go.
  const style: React.CSSProperties = {
    fontFamily: plain ? "inherit" : inline.font,
    background: plain ? "transparent" : inline.bg,
    color: plain ? "inherit" : inline.color,
    fontWeight: inline.fw,
    fontStyle: inline.fs,
    padding: plain ? "0" : inline.pad,
    borderRadius: plain ? "0" : inline.br,
  };
  return (
    <span key={key} style={style}>
      {inline.t}
    </span>
  );
}

function blockElement(
  block: RenderedBlock,
  key: number,
  plain: boolean,
): React.ReactElement | null {
  if (block.isP) {
    // Sprint 539: the gap between blocks is the `paragraph` control (`--term-paragraph`); unset,
    // 10px.
    return (
      <div key={key} style={{ margin: "0 0 var(--term-paragraph, 10px)" }}>
        {block.inlines.map((inline, i) => inlineSpan(inline, i, plain))}
      </div>
    );
  }
  if (block.isCode) {
    // `plain` (the thinking row): a fenced block reads as plain grey monospace — no box, no
    // language label, no syntax highlighting — so reasoning that contains code stays one flat grey.
    if (plain) {
      return (
        <div
          key={key}
          style={{
            margin: "0 0 12px",
            fontFamily: "ui-monospace,'SF Mono',Menlo,monospace",
            fontSize: 12,
            color: "inherit",
            whiteSpace: "pre-wrap",
            overflowWrap: "anywhere",
          }}
        >
          {block.text}
        </div>
      );
    }
    return (
      <div
        key={key}
        style={{
          margin: "0 0 12px",
          background: "#1a1c20",
          borderRadius: 6,
          padding: "10px 14px",
          fontFamily: "ui-monospace,'SF Mono',Menlo,monospace",
          fontSize: 12,
          color: "#b9bec5",
          overflowX: "auto",
        }}
      >
        {block.hasLang ? (
          <div
            style={{ color: "#62676f", fontSize: 10, textTransform: "lowercase", marginBottom: 6 }}
          >
            {block.lang}
          </div>
        ) : null}
        <ReplyCode text={block.text} lang={block.lang} closed={block.closed} />
      </div>
    );
  }
  if (block.isUl) {
    return (
      <ul key={key} style={{ margin: "0 0 10px", paddingLeft: 20 }}>
        {block.items.map((item, itemKey) => (
          <li key={itemKey} style={{ margin: "0 0 4px" }}>
            {item.inlines.map((inline, i) => inlineSpan(inline, i, plain))}
          </li>
        ))}
      </ul>
    );
  }
  if (block.isOl) {
    return (
      <ol key={key} style={{ margin: "0 0 10px", paddingLeft: 22 }}>
        {block.items.map((item, itemKey) => (
          <li key={itemKey} style={{ margin: "0 0 4px" }}>
            {item.inlines.map((inline, i) => inlineSpan(inline, i, plain))}
          </li>
        ))}
      </ol>
    );
  }
  if (block.isH) {
    return (
      <div
        key={key}
        style={{
          fontSize: block.hSize,
          fontWeight: 600,
          color: plain ? "inherit" : "var(--term-emphasis-value, #cdd1d7)",
          margin: "16px 0 6px",
        }}
      >
        {block.inlines.map((inline, i) => inlineSpan(inline, i, plain))}
      </div>
    );
  }
  if (block.isTable) {
    return (
      <table
        key={key}
        style={{ margin: "0 0 12px", borderCollapse: "collapse", fontSize: 12, color: "inherit" }}
      >
        <thead>
          <tr>
            {block.tableHeaders.map((cell, ci) => (
              <th
                key={ci}
                style={{
                  borderBottom: "1px solid #2e3138",
                  padding: "4px 10px",
                  textAlign: "left",
                  fontWeight: 600,
                  color: plain ? "inherit" : "var(--term-emphasis-value, #cdd1d7)",
                }}
              >
                {cell.map((inline, i) => inlineSpan(inline, i, plain))}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.tableRows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td key={ci} style={{ borderBottom: "1px solid #1a1c20", padding: "4px 10px" }}>
                  {cell.map((inline, i) => inlineSpan(inline, i, plain))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return null;
}

// The markdown-block renderer, shared by the model reply and the thinking row (sprint 555): the
// same block markup for both. `plain` (the thinking row) keeps the structure — paragraphs, lists,
// fenced blocks — but renders every segment and block in the row's own grey: no syntax
// highlighting, no inline-code box, no emphasis colour, so the reasoning reads as one flat grey
// text.
export const ReplyBlocks = React.memo(function ReplyBlocksInner({
  text,
  plain = false,
}: {
  text: string;
  plain?: boolean;
}) {
  const blocks = mdBlocks(text).map(renderBlock);
  return <>{blocks.map((block, key) => blockElement(block, key, plain))}</>;
});

const ModelReplyInner: React.FC<Props> = ({ text }) => {
  return (
    // Sprint 512: a set width, not shrink-to-fit. A reply's box took its widest content, so a code
    // box grew with the reply's text (570.8 px with a block cut off, 715.2 px whole) and its long
    // lines rewrapped; card 506 set tool cards the same way.
    <span style={{ display: "inline-block", verticalAlign: "top", width: "calc(100% - 24px)" }}>
      <ReplyBlocks text={text} />
    </span>
  );
};

export const ModelReply = React.memo(ModelReplyInner);
