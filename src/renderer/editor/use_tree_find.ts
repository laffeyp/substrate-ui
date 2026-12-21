// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The files tree's find by name: what it asks, what the server found over the whole workspace, and
// the match stepped to. Each result drawn is one EDITOR_TREE_FOUND.

import * as React from "react";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { daemonFetch } from "../transport/daemon_requests";
import { EditorTreeFoundMode, Signal } from "../vocabulary/signals.gen";

export interface TreeFind {
  on: boolean;
  query: string;
  fuzzy: boolean;
  filter: boolean;
}

export interface Found {
  files: string[];
  folders: string[];
  truncated: boolean;
}

const SETTLE_MS = 150;

export function useTreeFind(
  sessionId: string,
  paneId: number,
  focusAsked: number,
): {
  find: TreeFind;
  setFind: React.Dispatch<React.SetStateAction<TreeFind>>;
  found: Found | null;
  matches: string[];
  at: number;
  setAt: (match: number) => void;
  box: React.RefObject<HTMLInputElement>;
  close: () => void;
} {
  const [find, setFind] = React.useState<TreeFind>({
    on: false,
    query: "",
    fuzzy: true,
    filter: true,
  });
  const [found, setFound] = React.useState<Found | null>(null);
  const [at, setAt] = React.useState(-1);
  const box = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!focusAsked) return;
    setFind((was) => ({ ...was, on: true }));
  }, [focusAsked]);
  React.useEffect(() => {
    if (find.on && focusAsked) {
      box.current?.focus();
      box.current?.select();
    }
  }, [find.on, focusAsked]);
  React.useEffect(() => {
    if (!find.on || !find.query) {
      setFound(null);
      setAt(-1);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      void daemonFetch(
        `/api/session/${encodeURIComponent(sessionId)}/files/find?q=${encodeURIComponent(find.query)}&fuzzy=${find.fuzzy ? "1" : "0"}`,
      )
        .then((response) => (response.ok ? (response.json() as Promise<Found>) : null))
        .catch(() => null)
        .then((answer) => {
          if (live && answer) {
            setFound(answer);
            setAt(-1);
          }
        });
    }, SETTLE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [find.on, find.query, find.fuzzy, sessionId]);
  React.useEffect(() => {
    if (find.on && found)
      emitSignal(
        Signal.EDITOR_TREE_FOUND,
        {
          mode: find.filter ? EditorTreeFoundMode.FILTER : EditorTreeFoundMode.HIGHLIGHT,
          fuzzy: find.fuzzy,
          files: found.files.length,
          folders: found.folders.length,
        },
        { pane_id: paneId },
      );
  }, [found, find.filter]);

  const matches = React.useMemo(
    () => (found ? [...found.folders, ...found.files].sort() : []),
    [found],
  );
  const close = () => {
    setFind((was) => ({ ...was, on: false }));
    setFound(null);
    setAt(-1);
  };

  return { find, setFind, found, matches, at, setAt, box, close };
}
