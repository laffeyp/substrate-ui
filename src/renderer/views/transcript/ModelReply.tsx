// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 073 — model-reply block renderer.
//
// Consumes `mdBlocks` + `renderBlock` from `src/renderer/views/markdown.ts`
// and emits the block markup the dc-runtime page drew for a reply, byte for byte.
// Wrapped in `React.memo` so a re-render only happens when the raw
// text changes.

import * as React from "react";
import { mdBlocks, renderBlock } from "../markdown";
import type { RenderedBlock, RenderedInline } from "../markdown";
import { ReplyCode } from "./ToolText";

interface Props {
  text: string;
}

function inlineSpan(inline: RenderedInline, key: number, plain: boolean): React.ReactElement {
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
    return (
      <div key={key} style={{ margin: "0 0 var(--term-paragraph, 10px)" }}>
        {block.inlines.map((inline, i) => inlineSpan(inline, i, plain))}
      </div>
    );
  }
  if (block.isCode) {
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
    <span style={{ display: "inline-block", verticalAlign: "top", width: "calc(100% - 24px)" }}>
      <ReplyBlocks text={text} />
    </span>
  );
};

export const ModelReply = React.memo(ModelReplyInner);
