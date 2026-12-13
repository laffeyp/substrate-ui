// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's buffer registry: each file's buffer, text on disk, base, hash and write count, by
// session and path.

import type { EditorState, StateEffect } from "@codemirror/state";
import type { Hunk } from "../../views/line_diff";
import { editor } from "../../editor/editor_pane_state";
import { daemonFetch } from "../../transport/daemon_requests";

export interface FileFacts {
  text: string | null;
  encoding: string | null;
  too_large: boolean;
  size: number;
  modified: number;
  line_endings: string | null;
  sha256?: string;
  read_only?: boolean;
}

export const normal = (text: string) => text.replace(/\r\n?/g, "\n");

export const BUFFERS = new Map<string, EditorState>();
export const DISK = new Map<string, string>();
export const BASES = new Map<string, { name: string; text: string }>();
export const DIFFS = new Map<string, { hunks: Hunk[]; base: string }>();
export const NO_DIFF: { hunks: Hunk[]; base: string } = { hunks: [], base: "none" };
export const SHOWN = new Map<
  string,
  { state: EditorState; file: FileFacts; scroll?: StateEffect<unknown> }
>();
export const SHAS = new Map<string, string>();
export const WRITES = new Map<string, number>();
export const wrote = (k: string) => WRITES.set(k, (WRITES.get(k) ?? 0) + 1);
export function lineEnd(text: string): "\n" | "\r\n" {
  const crlf = (text.match(/\r\n/g) ?? []).length,
    lf = (text.match(/\n/g) ?? []).length - crlf;
  return crlf > lf ? "\r\n" : "\n";
}
export const ENDS = new Map<string, "\n" | "\r\n">();
export const CODECS = new Map<string, string>();
export const WRITE_CODEC: Record<string, string> = {
  "utf-8": "utf-8",
  "utf-8-bom": "utf-8-bom",
  "utf-16": "utf-16",
  "latin-1": "latin-1",
  binary: "latin-1",
};
export const codecOf = (k: string) => CODECS.get(k) ?? "utf-8";

const EDIT_LISTENERS = new Set<() => void>();
let editNoted = false;
export function onBufferEdit(fn: () => void): () => void {
  EDIT_LISTENERS.add(fn);
  return () => {
    EDIT_LISTENERS.delete(fn);
  };
}
export function noteBufferEdit(): void {
  if (!editNoted) {
    editNoted = true;
    queueMicrotask(() => {
      editNoted = false;
      for (const fn of EDIT_LISTENERS) fn();
    });
  }
}

export type BufferHandle = {
  session(): string;
  path(): string | null;
  text(): string | null;
  state(): EditorState | null;
  put(text: string): void;
};
export const MOUNTED = new Set<BufferHandle>();
export const mountedBuffer = (sessionId: string, rel: string): BufferHandle | null =>
  [...MOUNTED].find((b) => b.session() === sessionId && b.path() === rel) ?? null;
export let storeSession: string | null = null;
export function setStoreSession(id: string | null): void {
  storeSession = id;
}
export const bufferKey = (sessionId: string, rel: string) => `${sessionId}\n${rel}`;
export function changeTo(from: string, to: string): { from: number; to: number; insert: string } {
  let head = 0;
  while (head < from.length && head < to.length && from[head] === to[head]) head++;
  let tail = 0;
  while (
    tail < from.length - head &&
    tail < to.length - head &&
    from[from.length - 1 - tail] === to[to.length - 1 - tail]
  )
    tail++;
  return { from: head, to: from.length - tail, insert: to.slice(head, to.length - tail) };
}
export const setUnsaved = (rel: string, on: boolean, store: typeof editor = editor) => {
  const list = store.getSnapshot().unsaved;
  if (on !== list.includes(rel))
    store.set({ unsaved: on ? [...list, rel] : list.filter((x) => x !== rel) });
};

export function unsavedBuffers(sessionId: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rel of editor.getSnapshot().unsaved) {
    const m = mountedBuffer(sessionId, rel);
    const text = m ? m.text() : BUFFERS.get(bufferKey(sessionId, rel))?.doc.toString();
    if (typeof text === "string") out[rel] = text;
  }
  return out;
}

export function putBuffer(sessionId: string, rel: string, text: string): boolean {
  const k = bufferKey(sessionId, rel);
  const m = mountedBuffer(sessionId, rel);
  if (m) {
    m.put(text);
    return true;
  }
  const kept = BUFFERS.get(k);
  if (!kept) return false;
  BUFFERS.set(k, kept.update({ changes: changeTo(kept.doc.toString(), text) }).state);
  setUnsaved(rel, text !== DISK.get(k));
  return true;
}

export async function writeBuffer(sessionId: string, rel: string, text: string): Promise<number> {
  const k = bufferKey(sessionId, rel);
  putBuffer(sessionId, rel, text);
  const end = ENDS.get(k) ?? "\n";
  wrote(k);
  const r = await daemonFetch(
    `/api/session/${encodeURIComponent(sessionId)}/file?path=${encodeURIComponent(rel)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: end === "\n" ? text : text.replace(/\n/g, end),
        view: "editor",
        base_sha256: SHAS.get(k),
        encoding: codecOf(k),
      }),
    },
  ).catch(() => null);
  wrote(k);
  if (r?.ok) {
    DISK.set(k, text);
    SHAS.set(k, ((await r.json()) as { sha256: string }).sha256);
    const m = mountedBuffer(sessionId, rel);
    const now = m ? m.text() : BUFFERS.get(k)?.doc.toString();
    setUnsaved(rel, now !== text);
  }
  return r?.status ?? 0;
}
