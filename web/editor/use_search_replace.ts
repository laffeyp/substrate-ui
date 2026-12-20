// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The replace over the workspace search, and the undo of the last one. POST …/search/replace works
// out each file's new text; each is written with the hash it was read at, or through its unsaved
// buffer, and a file changed since is refused.

import * as React from "react";
import { editorFor, type EditorState } from "./editor_pane_state";
import { searchQuery } from "./use_workspace_search";
import { putBuffer, unsavedBuffers, writeBuffer } from "../app/editor/buffers";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { daemonFetch } from "../transport/daemon_requests";
import { EditorSearchReplacedScope, Signal } from "../vocabulary/signals.gen";

const REFUSED = 409;

export interface ReplaceTarget {
  path: string;
  line?: number;
  index?: number;
}

interface PlannedFile {
  path: string;
  text: string;
  before: string;
  sha256: string;
  replaced: number;
  buffer: boolean;
}

interface ReplacedFile {
  path: string;
  before: string;
  buffer: boolean;
  sha: string | null;
}

export interface Replaced {
  files: ReplacedFile[];
  count: number;
}

const pathOf = (sessionId: string): string => `/api/session/${encodeURIComponent(sessionId)}`;

const isWritten = (status: number): boolean => status >= 200 && status < 300;

function scopeOf(target: ReplaceTarget | undefined): EditorSearchReplacedScope {
  if (!target) return EditorSearchReplacedScope.ALL;
  return target.index === undefined
    ? EditorSearchReplacedScope.FILE
    : EditorSearchReplacedScope.ONE;
}

function writeFile(
  sessionId: string,
  path: string,
  text: string,
  base: string | null,
): Promise<Response | null> {
  return daemonFetch(`${pathOf(sessionId)}/file?path=${encodeURIComponent(path)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, view: "editor", ...(base ? { base_sha256: base } : {}) }),
  }).catch(() => null);
}

async function planReplace(
  sessionId: string,
  fields: EditorState["search"],
  target: ReplaceTarget | undefined,
): Promise<PlannedFile[]> {
  const response = await daemonFetch(`${pathOf(sessionId)}/search/replace`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...searchQuery(fields),
      replace: fields.replace,
      buffers: unsavedBuffers(sessionId),
      ...target,
    }),
  }).catch(() => null);
  if (!response?.ok) return [];
  return ((await response.json()) as { files: PlannedFile[] }).files;
}

async function writePlanned(
  sessionId: string,
  file: PlannedFile,
): Promise<{ status: number; sha: string | null }> {
  if (file.buffer) return { status: await writeBuffer(sessionId, file.path, file.text), sha: null };
  const response = await writeFile(sessionId, file.path, file.text, file.sha256);
  if (!response) return { status: 0, sha: null };
  if (!response.ok) return { status: response.status, sha: null };
  return {
    status: response.status,
    sha: ((await response.json()) as { sha256: string }).sha256,
  };
}

export function useSearchReplace(
  sessionId: string,
  paneId: number,
  hasResult: boolean,
  searchAgain: () => Promise<void>,
): {
  busy: boolean;
  done: Replaced | null;
  replace: (target?: ReplaceTarget) => Promise<void>;
  undoReplace: () => Promise<void>;
} {
  const editor = editorFor(paneId);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<Replaced | null>(null);

  const replace = async (target?: ReplaceTarget) => {
    const now = editor.getSnapshot().search;
    if (!hasResult || busy || !now.query) return;
    setBusy(true);
    let refused = 0;
    let count = 0;
    const replaced: ReplacedFile[] = [];
    for (const file of await planReplace(sessionId, now, target)) {
      const { status, sha } = await writePlanned(sessionId, file);
      if (isWritten(status)) {
        count += file.replaced;
        replaced.push({ path: file.path, before: file.before, buffer: file.buffer, sha });
      } else if (status === REFUSED) refused++;
    }
    setDone(replaced.length ? { files: replaced, count } : null);
    emitSignal(
      Signal.EDITOR_SEARCH_REPLACED,
      {
        scope: scopeOf(target),
        files: replaced.length,
        count,
        refused,
        buffers: replaced.filter((file) => file.buffer).length,
      },
      { pane_id: paneId },
    );
    setBusy(false);
    await searchAgain();
  };

  const undoReplace = async () => {
    if (!done || busy) return;
    setBusy(true);
    let files = 0;
    let refused = 0;
    for (const file of done.files) {
      if (file.buffer && putBuffer(sessionId, file.path, file.before)) {
        files++;
        continue;
      }
      const response = await writeFile(sessionId, file.path, file.before, file.sha);
      if (response?.ok) files++;
      else if (response?.status === REFUSED) refused++;
    }
    setDone(null);
    emitSignal(Signal.EDITOR_SEARCH_REPLACE_UNDONE, { files, refused }, { pane_id: paneId });
    setBusy(false);
    await searchAgain();
  };

  return { busy, done, replace, undoReplace };
}
