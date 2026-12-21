// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The text of a workspace's files as a search and a replace read it: a file that is text, its
// lines as Python splits them, and the pause between one file and the next.

import { isUtf8 } from "node:buffer";
import { readFile } from "node:fs/promises";
import { Unsupported } from "./daemon_forms";

const SLICE_MS = 20;

export function pyLines(text: string): Array<[string, string]> {
  const out = text
    .split("\n")
    .map((part): [string, string] =>
      part.endsWith("\r") ? [part.slice(0, -1), "\r\n"] : [part, "\n"],
    );
  const last = out[out.length - 1];
  out[out.length - 1] = [last[0] + (last[1] === "\r\n" ? "\r" : ""), ""];
  return out;
}

export async function readText(target: string): Promise<{ text: string; data: Buffer } | null> {
  const data = await readFile(target).catch(() => null);
  if (data === null || data.includes(0) || !isUtf8(data)) return null;
  return { text: data.toString("utf8"), data };
}

export function under(base: string, rel: string): string {
  const parts = rel.split("/").filter((part) => part !== "" && part !== ".");
  return parts.length === 0 ? base : `${base === "/" ? "" : base}/${parts.join("/")}`;
}

export class Pacer {
  private since = performance.now();
  constructor(private readonly signal: AbortSignal) {}

  async tick(): Promise<void> {
    if (this.signal.aborted) throw new Unsupported("the read was cancelled");
    if (performance.now() - this.since < SLICE_MS) return;
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
    this.since = performance.now();
    if (this.signal.aborted) throw new Unsupported("the read was cancelled");
  }
}
