// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A range of a file's lines, read by an index of where they begin.
//
// The answer is the daemon's exact JSON (`backend/workspace/read.py` `workspace_lines`). A file is
// scanned once for each version of it: the scan counts its lines, marks every `LINES_STEP`th and
// finds its encoding, and the last few indexes are kept. A line longer than `LINE_PIECE` is cut at
// a whole character, and the answer says how many bytes are left and where they begin.

import type * as fs from "node:fs";
import { open as openFile, type FileHandle } from "node:fs/promises";
import { Signal, type SignalPayloads } from "../shared/signals.gen";
import { decodeWide, jsonText } from "./daemon_forms";
import { fileIn, readFull } from "./read";

export type LinesReadReport = {
  name: Signal.FILE_LINES_READ;
  payload: SignalPayloads[Signal.FILE_LINES_READ];
};

interface LinesReadSuccess {
  body: string;
  report: LinesReadReport;
}

export const LINES_STEP = 1024;
export const LINES_MAX = 2000;
export const LINE_PIECE = 64 * 1024;
const LINE_BLOCK = 1 << 20;
const LINE_INDEX_KEEP = 8;
const READ_CHUNK = 256 * 1024;

class Reader {
  private chunk: Buffer = Buffer.alloc(0);
  private chunkAt = 0;
  private used = 0;

  constructor(private readonly handle: FileHandle) {}

  tell(): number {
    return this.chunkAt + this.used;
  }

  seek(position: number): void {
    if (position >= this.chunkAt && position <= this.chunkAt + this.chunk.length) {
      this.used = position - this.chunkAt;
      return;
    }
    this.chunk = Buffer.alloc(0);
    this.chunkAt = position;
    this.used = 0;
  }

  private async unread(): Promise<Buffer> {
    if (this.used >= this.chunk.length) {
      const next = this.chunkAt + this.chunk.length;
      this.chunk = await readFull(this.handle, next, READ_CHUNK);
      this.chunkAt = next;
      this.used = 0;
    }
    return this.chunk.subarray(this.used);
  }

  async readline(limit: number): Promise<Buffer> {
    const parts: Buffer[] = [];
    let have = 0;
    while (have < limit) {
      const room = (await this.unread()).subarray(0, limit - have);
      if (room.length === 0) break;
      const feed = room.indexOf(0x0a);
      const take = feed >= 0 ? feed + 1 : room.length;
      parts.push(room.subarray(0, take));
      this.used += take;
      have += take;
      if (feed >= 0) break;
    }
    return Buffer.concat(parts);
  }

  async read(count: number): Promise<Buffer> {
    const parts: Buffer[] = [];
    let have = 0;
    while (have < count) {
      const take = (await this.unread()).subarray(0, count - have);
      if (take.length === 0) break;
      parts.push(take);
      this.used += take.length;
      have += take.length;
    }
    return Buffer.concat(parts);
  }
}

type Codec = "utf-8" | "latin-1" | "utf-16-le" | "utf-16-be";

interface LineIndex {
  encoding: string;
  codec: Codec;
  start: number;
  newline: Buffer;
  lines: number;
  marks: number[];
}

const LF = Buffer.from([0x0a]);

function alignedFind(data: Buffer, newline: Buffer, from: number): number {
  let at = data.indexOf(newline, from);
  while (at >= 0 && at % 2 === 1) at = data.indexOf(newline, at + 1);
  return at;
}

function formOf(head: Buffer): { start: number; newline: Buffer; codec: Codec; name: string } {
  if (head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf)
    return { start: 3, newline: LF, codec: "utf-8", name: "utf-8-bom" };
  if (head[0] === 0xff && head[1] === 0xfe)
    return { start: 2, newline: Buffer.from([0x0a, 0x00]), codec: "utf-16-le", name: "utf-16" };
  if (head[0] === 0xfe && head[1] === 0xff)
    return { start: 2, newline: Buffer.from([0x00, 0x0a]), codec: "utf-16-be", name: "utf-16" };
  return { start: 0, newline: LF, codec: "utf-8", name: "utf-8" };
}

interface Scan {
  breaks: number;
  marks: number[];
}

function scanNarrow(block: Buffer, pos: number, scan: Scan): void {
  for (let at = block.indexOf(0x0a); at >= 0; at = block.indexOf(0x0a, at + 1)) {
    scan.breaks += 1;
    if (scan.breaks % LINES_STEP === 0) scan.marks.push(pos + at + 1);
  }
}

function scanWide(block: Buffer, carry: Buffer, pos: number, newline: Buffer, scan: Scan): Buffer {
  const data = Buffer.concat([carry, block]);
  const base = pos - carry.length;
  const even = data.length - (data.length % 2);
  const head = data.subarray(0, even);
  for (let at = alignedFind(head, newline, 0); at >= 0; at = alignedFind(head, newline, at + 2)) {
    scan.breaks += 1;
    if (scan.breaks % LINES_STEP === 0) scan.marks.push(base + at + 2);
  }
  return data.subarray(even);
}

function stillUtf8(check: TextDecoder, block: Buffer | null): boolean {
  try {
    check.decode(block ?? undefined, { stream: block !== null });
    return true;
  } catch {
    return false;
  }
}

async function scanLines(target: string): Promise<LineIndex> {
  const handle = await openFile(target, "r");
  try {
    const form = formOf(await readFull(handle, 0, 3));
    const check =
      form.name === "utf-8" ? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }) : null;
    let valid = true;
    const scan: Scan = { breaks: 0, marks: [form.start] };
    let pos = form.start;
    let carry: Buffer = Buffer.alloc(0);
    for (
      let block = await readFull(handle, pos, LINE_BLOCK);
      block.length > 0;
      block = await readFull(handle, pos, LINE_BLOCK)
    ) {
      if (check !== null && valid) valid = stillUtf8(check, block);
      if (form.newline.length === 1) scanNarrow(block, pos, scan);
      else carry = scanWide(block, carry, pos, form.newline, scan);
      pos += block.length;
    }
    if (check !== null && valid) valid = stillUtf8(check, null);
    return valid
      ? {
          encoding: form.name,
          codec: form.codec,
          start: form.start,
          newline: form.newline,
          lines: scan.breaks + 1,
          marks: scan.marks,
        }
      : {
          encoding: "latin-1",
          codec: "latin-1",
          start: form.start,
          newline: form.newline,
          lines: scan.breaks + 1,
          marks: scan.marks,
        };
  } finally {
    await handle.close();
  }
}

export class LineIndexes {
  scans = 0;
  private readonly kept = new Map<string, Promise<LineIndex>>();

  of(target: string, info: fs.BigIntStats): Promise<LineIndex> {
    const key = `${target}\0${info.size}\0${info.mtimeNs}`;
    const held = this.kept.get(key);
    if (held) return held;
    this.scans += 1;
    const made = scanLines(target);
    this.kept.set(key, made);
    void made.catch(() => {
      this.kept.delete(key);
    });
    for (const oldest of this.kept.keys()) {
      if (this.kept.size <= LINE_INDEX_KEEP) break;
      this.kept.delete(oldest);
    }
    return made;
  }
}

async function readNarrow(reader: Reader): Promise<{ piece: Buffer; more: number }> {
  const piece = await reader.readline(LINE_PIECE);
  if (piece.length > 0 && piece[piece.length - 1] === 0x0a)
    return { piece: piece.subarray(0, -1), more: 0 };
  if (piece.length < LINE_PIECE) return { piece, more: 0 };
  let more = 0;
  for (;;) {
    const chunk = await reader.readline(LINE_BLOCK);
    if (chunk.length === 0) return { piece, more };
    if (chunk[chunk.length - 1] === 0x0a) return { piece, more: more + chunk.length - 1 };
    more += chunk.length;
  }
}

async function readWide(reader: Reader, newline: Buffer): Promise<{ piece: Buffer; more: number }> {
  const got: Buffer[] = [];
  let have = 0;
  let more = 0;
  for (;;) {
    const here = reader.tell();
    const chunk = await reader.read(LINE_PIECE);
    const at = alignedFind(chunk, newline, 0);
    const take = at < 0 ? chunk : chunk.subarray(0, at);
    const kept = take.subarray(0, LINE_PIECE - have);
    got.push(kept);
    have += kept.length;
    more += Math.max(0, take.length - kept.length);
    if (at >= 0) {
      reader.seek(here + at + newline.length);
      return { piece: Buffer.concat(got), more };
    }
    if (chunk.length < LINE_PIECE) return { piece: Buffer.concat(got), more };
  }
}

function wholeUtf8(piece: Buffer): number {
  let at = piece.length - 1;
  while (at >= 0 && piece.length - at <= 4 && (piece[at] & 0xc0) === 0x80) at -= 1;
  if (at < 0) return piece.length;
  const lead = piece[at];
  const need = lead < 0x80 ? 1 : lead >= 0xc0 && lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : 4;
  return piece.length - at < need ? at : piece.length;
}

function wholeUtf16(piece: Buffer, bigEndian: boolean): number {
  const even = piece.length - (piece.length % 2);
  if (even < 2) return even;
  const high = bigEndian ? piece[even - 2] : piece[even - 1];
  return high >= 0xd8 && high <= 0xdb ? even - 2 : even;
}

function wholeCharacters(piece: Buffer, codec: Codec): number {
  if (codec === "latin-1") return piece.length;
  return codec === "utf-8" ? wholeUtf8(piece) : wholeUtf16(piece, codec === "utf-16-be");
}

function decodeReplace(piece: Buffer, codec: Codec): string {
  if (codec === "latin-1") return piece.toString("latin1");
  if (codec === "utf-8") return piece.toString("utf8");
  return decodeWide(piece, codec === "utf-16-be").text;
}

interface LineOut {
  text: string;
  more: number;
  rest?: number;
}

async function oneLine(reader: Reader, index: LineIndex): Promise<LineOut> {
  const at = reader.tell();
  const { piece, more } =
    index.newline.length === 1 ? await readNarrow(reader) : await readWide(reader, index.newline);
  if (more === 0) {
    const text = decodeReplace(piece, index.codec);
    return { text: text.endsWith("\r") ? text.slice(0, -1) : text, more: 0 };
  }
  const kept = wholeCharacters(piece, index.codec);
  return {
    text: decodeReplace(piece.subarray(0, kept), index.codec),
    more: more + piece.length - kept,
    rest: at + kept,
  };
}

async function readRange(
  target: string,
  index: LineIndex,
  first: number,
  end: number,
): Promise<LineOut[]> {
  const handle = await openFile(target, "r");
  try {
    const reader = new Reader(handle);
    reader.seek(index.marks[Math.floor(first / LINES_STEP)]);
    for (let skip = first % LINES_STEP; skip > 0; skip -= 1) {
      if (index.newline.length === 1) await readNarrow(reader);
      else await readWide(reader, index.newline);
    }
    const lines: LineOut[] = [];
    for (let left = end - first; left > 0; left -= 1) lines.push(await oneLine(reader, index));
    return lines;
  } finally {
    await handle.close();
  }
}

export async function readLines(
  indexes: LineIndexes,
  base: string,
  rel: string,
  first: number,
  count: number,
  session: string,
): Promise<LinesReadSuccess | null> {
  if (first < 0 || count < 0) return null;
  const found = await fileIn(base, rel);
  if (found === null) return null;
  const index = await indexes.of(found.target, found.info).catch(() => null);
  if (index === null) return null;
  const from = Math.min(first, index.lines);
  const end = Math.min(index.lines, from + Math.min(count, LINES_MAX));
  const lines = end > from ? await readRange(found.target, index, from, end).catch(() => null) : [];
  if (lines === null) return null;
  const body = jsonText({
    size: Number(found.info.size),
    encoding: index.encoding,
    codec: index.codec,
    total: index.lines,
    from,
    lines,
  });
  return {
    body,
    report: {
      name: Signal.FILE_LINES_READ,
      payload: { session_id: session, from, count: lines.length },
    },
  };
}
