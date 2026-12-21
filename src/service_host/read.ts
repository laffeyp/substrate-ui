// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The file service's read group: a workspace's file whole, as text, and a range of its bytes.
//
// Each answers with the daemon's exact JSON (`backend/workspace/read.py` `workspace_read` and
// `workspace_bytes`) and the tag the daemon writes. A null answer is the daemon's to give: a path
// outside the workspace or not a file, a number below zero, a file the host cannot read.

import { createHash } from "node:crypto";
import type * as fs from "node:fs";
import { open as openFile, readFile, realpath, stat, type FileHandle } from "node:fs/promises";
import { FileReadEncoding, Signal, type SignalPayloads } from "../shared/signals.gen";
import {
  PyFloat,
  decodeAny,
  hasUtf8Mark,
  jsonText,
  modifiedSeconds,
  resolveInside,
  type DecodedName,
} from "./daemon_forms";

export type FileReadReport =
  | { name: Signal.FILE_READ; payload: SignalPayloads[Signal.FILE_READ] }
  | { name: Signal.FILE_BYTES_READ; payload: SignalPayloads[Signal.FILE_BYTES_READ] };

interface FileReadSuccess {
  body: string;
  report: FileReadReport;
}

export const BYTES_MAX = 256 * 1024;

interface Found {
  target: string;
  info: fs.BigIntStats;
}

export async function fileIn(base: string, rel: string): Promise<Found | null> {
  const target = await resolveInside(base, rel);
  if (target === null) return null;
  const info = await stat(target, { bigint: true }).catch(() => null);
  if (info === null || !info.isFile()) return null;
  return (await realpath(target).catch(() => null)) === target ? { target, info } : null;
}

interface Encoding {
  api: string;
  tag: FileReadEncoding;
}
const ENCODINGS: Record<"utf-8" | "utf-8-bom" | "utf-16" | "latin-1" | "binary", Encoding> = {
  "utf-8": { api: "utf-8", tag: FileReadEncoding.UTF8 },
  "utf-8-bom": { api: "utf-8-bom", tag: FileReadEncoding.UTF8_BOM },
  "utf-16": { api: "utf-16", tag: FileReadEncoding.UTF16 },
  "latin-1": { api: "latin-1", tag: FileReadEncoding.LATIN1 },
  binary: { api: "binary", tag: FileReadEncoding.BINARY },
};

function encodingOf(decoded: { name: DecodedName } | null, data: Buffer): Encoding {
  if (decoded === null) return ENCODINGS.binary;
  if (decoded.name === "UTF-16") return ENCODINGS["utf-16"];
  if (decoded.name === "Latin-1") return ENCODINGS["latin-1"];
  return hasUtf8Mark(data) ? ENCODINGS["utf-8-bom"] : ENCODINGS["utf-8"];
}

function lineEndings(text: string): string | null {
  const crlf = text.split("\r\n").length - 1;
  const lf = text.split("\n").length - 1 - crlf;
  if (crlf === 0 && lf === 0) return null;
  if (crlf > 0 && lf > 0) return "mixed";
  return crlf > 0 ? "crlf" : "lf";
}

export async function readWhole(
  base: string,
  rel: string,
  asLatin1: boolean,
  session: string,
): Promise<FileReadSuccess | null> {
  const found = await fileIn(base, rel);
  if (found === null) return null;
  const data = await readFile(found.target).catch(() => null);
  if (data === null) return null;
  const decoded = decodeAny(data);
  const encoding = encodingOf(decoded, data);
  const binaryText = asLatin1 ? data.toString("latin1") : null;
  const text = decoded === null ? binaryText : decoded.text;
  const size = Number(found.info.size);
  const body = jsonText({
    path: found.target.slice(base === "/" ? 1 : base.length + 1),
    size,
    modified: new PyFloat(modifiedSeconds(found.info.mtimeNs)),
    sha256: createHash("sha256").update(data).digest("hex"),
    encoding: encoding.api,
    line_endings: decoded === null ? null : lineEndings(decoded.text),
    text,
    read_only: decoded === null && !asLatin1,
  });
  return {
    body,
    report: {
      name: Signal.FILE_READ,
      payload: { session_id: session, bytes: size, encoding: encoding.tag },
    },
  };
}

export async function readFull(
  handle: FileHandle,
  position: number,
  size: number,
): Promise<Buffer> {
  const buffer = Buffer.alloc(size);
  let have = 0;
  while (have < size) {
    const { bytesRead } = await handle.read(buffer, have, size - have, position + have);
    if (bytesRead === 0) break;
    have += bytesRead;
  }
  return buffer.subarray(0, have);
}

export async function readBytes(
  base: string,
  rel: string,
  offset: number,
  length: number,
  session: string,
): Promise<FileReadSuccess | null> {
  if (offset < 0 || length < 0) return null;
  const found = await fileIn(base, rel);
  if (found === null) return null;
  const size = Number(found.info.size);
  const handle = await openFile(found.target, "r").catch(() => null);
  if (handle === null) return null;
  try {
    const data = await readFull(handle, Math.min(offset, size), Math.min(length, BYTES_MAX));
    const body = jsonText({ size, offset, length: data.length, data: data.toString("base64") });
    return {
      body,
      report: {
        name: Signal.FILE_BYTES_READ,
        payload: { session_id: session, offset, length: data.length },
      },
    };
  } catch {
    return null;
  } finally {
    await handle.close();
  }
}
