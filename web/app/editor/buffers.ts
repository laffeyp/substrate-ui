// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's buffer registry: each file's buffer, text on disk, base, hash and write count, by
// session and path.

import type { EditorState, StateEffect } from "@codemirror/state";
import type { Hunk } from "../../editor/codemirror/change_marks";
import { editor } from "../state/editor";
import { daemonFetch } from "../../transport/daemon_requests";

/** `read_only`: a text file not in plain UTF-8 (the server's write refuses it). */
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

/** CodeMirror keeps "\n" in its buffer; the file's own line ends come back on save. */
export const normal = (text: string) => text.replace(/\r\n?/g, "\n");

/** The buffers with unsaved changes not on screen, and the text each file had when read, by session
 *  and path: kept for the window, so leaving the editor (which unmounts the centre) loses no
 *  typing. */
export const BUFFERS = new Map<string, EditorState>();
export const DISK = new Map<string, string>();
/** Each file's base text (the status line's `vs main`), by session and path; absent outside git and
 *  in a repository with no commit. */
export const BASES = new Map<string, { name: string; text: string }>();
/** Each file's last base comparison, by session and path, so a file shown again takes its marks at
 *  once while its comparison is read again; a file not yet compared shows none until its comparison
 *  lands. */
export const DIFFS = new Map<string, { hunks: Hunk[]; base: string }>();
export const NO_DIFF: { hunks: Hunk[]; base: string } = { hunks: [], base: "none" };
/** Each open tab's editor state and the facts it was read with, by session and path. A click on its
 *  tab places the state before the next paint; the read from disk runs after, to take in a change
 *  made outside the editor. */
export const SHOWN = new Map<
  string,
  { state: EditorState; file: FileFacts; scroll?: StateEffect<unknown> }
>();
/** The SHA-256 each file had when its buffer read it: a save sends it, and a file changed on disk
 *  since is refused as stale (409). */
export const SHAS = new Map<string, string>();
/** Each file's writes from this window, started or finished: a read of the file applies only if
 *  none began or ended while it was out. A read answered before a save and landing after it would
 *  put back the text and hash the save replaced, and the next save would be refused as stale. The
 *  write's own FileWritten brings a new read. */
export const WRITES = new Map<string, number>();
export const wrote = (k: string) => WRITES.set(k, (WRITES.get(k) ?? 0) + 1);
/** The line end a save writes: the file's own; a mixed file takes the one it uses more (as VS
 *  Code's `files.eol: auto` does), a file with no line break LF. */
export function lineEnd(text: string): "\n" | "\r\n" {
  const crlf = (text.match(/\r\n/g) ?? []).length,
    lf = (text.match(/\n/g) ?? []).length - crlf;
  return crlf > lf ? "\r\n" : "\n";
}
export const ENDS = new Map<string, "\n" | "\r\n">();
/** The encoding a save writes, by session and path: the file's own, as read; a file that is not
 *  text saves as Latin-1, byte for byte. The server's write takes these names (`WRITE_CODECS`). */
export const CODECS = new Map<string, string>();
export const WRITE_CODEC: Record<string, string> = {
  "utf-8": "utf-8",
  "utf-8-bom": "utf-8-bom",
  "utf-16": "utf-16",
  "latin-1": "latin-1",
  binary: "latin-1",
};
export const codecOf = (k: string) => CODECS.get(k) ?? "utf-8";

/** Told, once the update is done, that the shown buffer changed: the workspace search runs again
 *  over the new text. Not the editor store: a store change renders App at once (flushSync), and a
 *  render inside CodeMirror's update breaks HISTORY's steps. */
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

/** The mounted centre's shown buffer, for the workspace search: its path, its text, and a change of
 *  its whole text as one edit, so its own undo can take a replace back. */
export type BufferHandle = {
  session(): string;
  path(): string | null;
  text(): string | null;
  state(): EditorState | null;
  put(text: string): void;
};
/** Every mounted group's buffer, for the reads by path (save before send, search, a write). */
export const MOUNTED = new Set<BufferHandle>();
export const mountedBuffer = (sessionId: string, rel: string): BufferHandle | null =>
  [...MOUNTED].find((b) => b.session() === sessionId && b.path() === rel) ?? null;
/** The session whose files the editor store's `unsaved` and `conflict` describe: the one the centre
 * last showed. */
export let storeSession: string | null = null;
export function setStoreSession(id: string | null): void {
  storeSession = id;
}
export const bufferKey = (sessionId: string, rel: string) => `${sessionId}\n${rel}`;
/** The one change that turns `from` into `to`: the span between their shared head and tail, so the
 *  caret and the marks outside it stay where they were. */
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
/** Marks `rel` unsaved or saved in `store`, the shown pane's editor unless a pane is named: a
 *  save-before-send from pane 1 clears the mark in pane 1's editor, not the shown pane's. */
export const setUnsaved = (rel: string, on: boolean, store: typeof editor = editor) => {
  const list = store.getSnapshot().unsaved;
  if (on !== list.includes(rel))
    store.set({ unsaved: on ? [...list, rel] : list.filter((x) => x !== rel) });
};

/** The editor's unsaved text by workspace path: the buffer shown and the buffers kept. The
 *  workspace search reads these in place of the files on disk, as VS Code searches an open editor's
 *  text. */
export function unsavedBuffers(sessionId: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rel of editor.getSnapshot().unsaved) {
    const m = mountedBuffer(sessionId, rel);
    const text = m ? m.text() : BUFFERS.get(bufferKey(sessionId, rel))?.doc.toString();
    if (typeof text === "string") out[rel] = text;
  }
  return out;
}

/** A new text into the buffer of `rel`, left unsaved: the buffer shown takes it as one edit; a kept
 *  buffer likewise. False when the file has no buffer. */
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

/** A replace's new text into the buffer of `rel`, then saved from it (as VS Code's
 *  replaceService.ts edits the open text and saves it): PUT …/file with the file's own line ends
 *  and the hash the buffer read. The HTTP status, 0 when the request failed. */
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
