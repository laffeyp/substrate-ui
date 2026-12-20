// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The search of a session's workspace as it runs. POST …/search finds the matches once the query
// settles, and again when a buffer is edited or a file changes on disk; the unsaved buffers go with
// each request and are searched in place of their files.

import * as React from "react";
import { editorFor, type EditorState } from "./editor_pane_state";
import type { SearchResult } from "./search_rows";
import { onBufferEdit, unsavedBuffers } from "../app/editor/buffers";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { daemonEvents, daemonFetch } from "../transport/daemon_requests";
import { Signal } from "../vocabulary/signals.gen";

type SearchFields = EditorState["search"];

const SETTLE_MS = 200;

export const searchQuery = (fields: SearchFields) => ({
  q: fields.query,
  regex: fields.regexp,
  case: fields.caseSensitive,
  word: fields.word,
  include: fields.include,
  exclude: fields.exclude,
});

async function refusalOf(response: Response): Promise<string> {
  const refused = (await response.json().catch(() => ({}))) as { error?: string };
  return refused.error || `search refused (${response.status})`;
}

export function useWorkspaceSearch(
  sessionId: string,
  paneId: number,
  fields: SearchFields,
): {
  result: SearchResult | null;
  error: string | null;
  at: number;
  setAt: (row: number) => void;
  run: () => Promise<void>;
} {
  const editor = editorFor(paneId);
  const sessionPath = `/api/session/${encodeURIComponent(sessionId)}`;
  const [result, setResult] = React.useState<SearchResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [at, setAt] = React.useState(-1);
  const asked = React.useRef(0);
  const live = React.useRef(true);
  React.useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const run = React.useCallback(async () => {
    const now = editor.getSnapshot().search;
    const turn = ++asked.current;
    if (!now.query) {
      setResult(null);
      setError(null);
      setAt(-1);
      return;
    }
    const response = await daemonFetch(`${sessionPath}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...searchQuery(now), buffers: unsavedBuffers(sessionId) }),
    }).catch(() => null);
    if (turn !== asked.current || !response) return;
    if (!response.ok) {
      setResult(null);
      setAt(-1);
      setError(await refusalOf(response));
      return;
    }
    const found = (await response.json()) as SearchResult;
    if (turn !== asked.current || !live.current) return;
    setError(null);
    setResult(found);
    setAt(-1);
    emitSignal(
      Signal.EDITOR_SEARCH_QUERIED,
      {
        regex: now.regexp,
        word: now.word,
        result_file_count: found.files.length,
        result_match_count: found.matches,
        name_count: found.names.length,
      },
      { pane_id: paneId },
    );
  }, [sessionPath, sessionId, paneId]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => void run(), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [
    fields.query,
    fields.caseSensitive,
    fields.regexp,
    fields.word,
    fields.include,
    fields.exclude,
    run,
  ]);
  React.useEffect(() => {
    let timer: number | undefined;
    const stopListening = onBufferEdit(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(), SETTLE_MS);
    });
    return () => {
      stopListening();
      window.clearTimeout(timer);
    };
  }, [run]);
  React.useEffect(() => {
    let timer: number | undefined;
    const changes = daemonEvents(`${sessionPath}/files/watch`);
    changes.onmessage = () => {
      if (!editor.getSnapshot().search.query) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(), SETTLE_MS);
    };
    return () => {
      changes.close();
      window.clearTimeout(timer);
    };
  }, [sessionPath, run]);

  return { result, error, at, setAt, run };
}
