// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 073 — markdown parser and renderer, extracted verbatim from reveal_component.ts's
// `_mdInlines`, `_mdBlocks`, `_mdRenderInline` and `_mdRenderBlock`: every branch carried over,
// every regex copied character for character. Unit tests at `web/reveal/__tests__/markdown.spec.ts`
// exercise every block kind and inline segment shape.
//
// The parser turns chat-markdown text into a block sequence. The renderer attaches per-kind boolean
// gates, so `<ModelReply>` reads one flat prop bag per block.

export type InlineSegment = {
  t: string;
  code?: true;
  bold?: true;
  italic?: true;
  href?: string;
  image?: string;
};

/** Sprint 503: what the parser reads beyond chat Markdown. `links` reads `[text](target)` as a link
 *  segment, for the editor's rendered view; the transcript passes none, so a reply renders as it
 *  did before. */
export interface MdOptions {
  links?: boolean;
}

export type ParsedBlock =
  | { kind: "p"; inlines: InlineSegment[] }
  // Sprint 512: `closed` is false while a streaming reply has not yet written the closing fence.
  | { kind: "code_block"; lang: string; text: string; closed: boolean }
  | { kind: "ul"; items: { inlines: InlineSegment[] }[] }
  | { kind: "ol"; items: { inlines: InlineSegment[] }[] }
  | { kind: "heading"; level: number; inlines: InlineSegment[] }
  | { kind: "table"; headers: InlineSegment[][]; rows: InlineSegment[][][] };

export interface RenderedInline {
  t: string;
  font: string;
  bg: string;
  color: string;
  fw: string;
  fs: string;
  pad: string;
  br: string;
}

export interface RenderedBlock {
  isP: boolean;
  isCode: boolean;
  isUl: boolean;
  isOl: boolean;
  isH: boolean;
  isTable: boolean;
  hasLang: boolean;
  lang: string;
  /** Sprint 512: a code block's closing fence has landed. */
  closed: boolean;
  text: string;
  inlines: RenderedInline[];
  items: { inlines: RenderedInline[] }[];
  hSize: string;
  tableHeaders: RenderedInline[][];
  tableRows: RenderedInline[][][];
}

export function mdInlines(text: string, opts: MdOptions = {}): InlineSegment[] {
  // Tokenize a single line of prose into inline segments so downstream
  // renderers can flow `code`, **bold**, and *italic* at their own
  // weights and fonts. No HTML injection — every segment renders as a
  // plain `<span>` with styling.
  const out: InlineSegment[] = [];
  const re = opts.links
    ? /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(!?)\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g
    : /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) out.push({ t: text.slice(last, match.index) });
    if (match[1]) out.push({ t: match[1].slice(1, -1), code: true });
    else if (match[2]) out.push({ t: match[2].slice(2, -2), bold: true });
    else if (match[3]) out.push({ t: match[3].slice(1, -1), italic: true });
    else if (match[6] !== undefined)
      out.push(match[4] ? { t: match[5], image: match[6] } : { t: match[5], href: match[6] });
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push({ t: text.slice(last) });
  return out.length ? out : [{ t: text }];
}

export function mdBlocks(text: string, opts: MdOptions = {}): ParsedBlock[] {
  // Standard chat-markdown blocks: paragraph, fenced code block,
  // unordered list, ordered list, heading. Anything unmatched falls
  // to a paragraph so no user input is ever dropped.
  if (!text || typeof text !== "string") return [];
  const lines = text.split("\n");
  const blocks: ParsedBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    // The fence's language is any run of characters but spaces and backticks: `c++`, `objective-c`,
    // `shell-session` (sprint 343, plan row F8, F358). Before, `\w*` refused them and the block
    // rendered as a paragraph with its backticks.
    const fence = trimmed.match(/^```([^\s`]*)\s*$/);
    if (fence) {
      const lang = fence[1] || "";
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        body.push(lines[i]);
        i++;
      }
      const closed = i < lines.length;
      if (closed) i++;
      blocks.push({ kind: "code_block", lang, text: body.join("\n"), closed });
      continue;
    }
    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      blocks.push({
        kind: "heading",
        level: heading[1].length,
        inlines: mdInlines(heading[2], opts),
      });
      i++;
      continue;
    }
    const bullet = trimmed.match(/^[-*+]\s+(.*)$/);
    const ordered = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (bullet || ordered) {
      const kind: "ul" | "ol" = bullet ? "ul" : "ol";
      const items: { inlines: InlineSegment[] }[] = [];
      while (i < lines.length) {
        const rowTrim = lines[i].trim();
        const bulletRow = rowTrim.match(/^[-*+]\s+(.*)$/);
        const orderedRow = rowTrim.match(/^(\d+)\.\s+(.*)$/);
        if (kind === "ul" && bulletRow) items.push({ inlines: mdInlines(bulletRow[1], opts) });
        else if (kind === "ol" && orderedRow)
          items.push({ inlines: mdInlines(orderedRow[2], opts) });
        else break;
        i++;
      }
      blocks.push({ kind, items });
      continue;
    }
    if (trimmed === "") {
      i++;
      continue;
    }
    if (trimmed.includes("|") && i + 1 < lines.length) {
      const sepLine = lines[i + 1].trim();
      if (/^\|?[\s-:]+(\|[\s-:]+)+\|?\s*$/.test(sepLine)) {
        const parseCells = (row: string): InlineSegment[][] => {
          let s = row.trim();
          if (s.startsWith("|")) s = s.slice(1);
          if (s.endsWith("|")) s = s.slice(0, -1);
          return s.split("|").map((cell) => mdInlines(cell.trim(), opts));
        };
        const headers = parseCells(lines[i]);
        i += 2;
        const rows: InlineSegment[][][] = [];
        while (i < lines.length && lines[i].trim().includes("|")) {
          rows.push(parseCells(lines[i]));
          i++;
        }
        blocks.push({ kind: "table", headers, rows });
        continue;
      }
    }
    const buf: string[] = [];
    while (i < lines.length) {
      const rowTrim = lines[i].trim();
      if (
        rowTrim === "" ||
        /^```/.test(rowTrim) ||
        /^#{1,4}\s+/.test(rowTrim) ||
        /^[-*+]\s+/.test(rowTrim) ||
        /^\d+\.\s+/.test(rowTrim)
      ) {
        // A line that starts a block but matched no block above (a ``` line the fence rule refuses,
        // such as "```js title=x") is this paragraph's first line. Before (sprint 343, found with
        // plan row F8), the loop stopped on it without taking it, pushed an empty paragraph, and
        // ran again on the same line for ever: the parser hung.
        if (buf.length === 0 && rowTrim !== "") {
          buf.push(lines[i]);
          i++;
          continue;
        }
        break;
      }
      buf.push(lines[i]);
      i++;
    }
    blocks.push({ kind: "p", inlines: mdInlines(buf.join(" "), opts) });
  }
  return blocks;
}

export function renderInline(seg: InlineSegment): RenderedInline {
  // Precompute the CSS variants a renderer flows. Every rendered span
  // reads all six style keys, so the component stays flat.
  const styled: RenderedInline = {
    t: seg.t || "",
    font: "inherit",
    bg: "transparent",
    color: "inherit",
    fw: "400",
    fs: "normal",
    pad: "0",
    br: "0",
  };
  if (seg.code) {
    styled.font = "ui-monospace,'SF Mono',Menlo,monospace";
    styled.bg = "#1a1c20";
    styled.color = "#d7dade";
    styled.pad = "1px 4px";
    styled.br = "3px";
  }
  if (seg.bold) {
    styled.fw = "600";
    // Bold reads by its weight; its brightness is pulled down toward the body text (was #e2e5e9),
    // so it no longer glares against the other text (the Architect, 2026-11-21: "too bright … take
    // it down ~50%"). Sprint 539: this value is the `emphasis` control (`--term-emphasis-value`);
    // unset, #cdd1d7.
    styled.color = "var(--term-emphasis-value, #cdd1d7)";
  }
  if (seg.italic) {
    styled.fs = "italic";
  }
  return styled;
}

export function renderBlock(blk: ParsedBlock): RenderedBlock {
  const rendered: RenderedBlock = {
    isP: false,
    isCode: false,
    isUl: false,
    isOl: false,
    isH: false,
    isTable: false,
    hasLang: false,
    lang: "",
    closed: true,
    text: "",
    inlines: [],
    items: [],
    hSize: "13px",
    tableHeaders: [],
    tableRows: [],
  };
  if (blk.kind === "p") {
    rendered.isP = true;
    rendered.inlines = blk.inlines.map(renderInline);
  } else if (blk.kind === "code_block") {
    rendered.isCode = true;
    rendered.text = blk.text || "";
    rendered.lang = blk.lang || "";
    rendered.hasLang = !!blk.lang;
    rendered.closed = blk.closed;
  } else if (blk.kind === "ul") {
    rendered.isUl = true;
    rendered.items = blk.items.map((item) => ({ inlines: item.inlines.map(renderInline) }));
  } else if (blk.kind === "ol") {
    rendered.isOl = true;
    rendered.items = blk.items.map((item) => ({ inlines: item.inlines.map(renderInline) }));
  } else if (blk.kind === "heading") {
    rendered.isH = true;
    rendered.inlines = blk.inlines.map(renderInline);
    rendered.hSize = blk.level === 1 ? "17px" : blk.level === 2 ? "15px" : "13px";
  } else if (blk.kind === "table") {
    rendered.isTable = true;
    rendered.tableHeaders = blk.headers.map((cell) => cell.map(renderInline));
    rendered.tableRows = blk.rows.map((row) => row.map((cell) => cell.map(renderInline)));
  }
  return rendered;
}
