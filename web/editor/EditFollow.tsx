// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The follow of a session's edits: each file-editing call marked at its call and confirmed or
// withdrawn at its result.

import * as React from "react";
import { FollowView } from "../views/follow_view";
import type { RecordEnvelope } from "../controller";
import { editorFor } from "./editor_pane_state";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { Signal } from "../vocabulary/signals.gen";
import { shell } from "../app/state/shell";

const NO_ENVELOPES: RecordEnvelope[] = [];

interface HeldFold {
  fold: FollowView;
  workspace: string | null;
}

function foldFor(held: HeldFold | null, workspace: string | null, since: number): HeldFold {
  return held !== null && held.workspace === workspace
    ? held
    : { fold: new FollowView(workspace, since), workspace };
}

export function EditFollow({
  paneId,
  workspace,
}: {
  paneId: number;
  workspace: string | null;
}): null {
  const editor = editorFor(paneId);
  const paneSnap = React.useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot)
    .snapshots[paneId];
  const envs = paneSnap?.rawEnvelopes ?? NO_ENVELOPES;
  const envsVersion = paneSnap?.envelopesVersion ?? 0;
  const since = React.useRef<number | null>(null);
  if (since.current === null) since.current = envs.length ? envs[envs.length - 1].seq : -1;
  const marked = React.useRef(new Set<number>()),
    resolved = React.useRef(new Set<number>());
  const held = React.useRef<HeldFold | null>(null);
  React.useEffect(() => {
    held.current = foldFor(held.current, workspace, since.current ?? -1);
    let follow = editor.getSnapshot().follow,
      changed = false;
    for (const it of held.current.fold.take(envs)) {
      if (!marked.current.has(it.callSeq)) {
        marked.current.add(it.callSeq);
        emitSignal(Signal.EDITOR_FOLLOW_MARKED, { seq: it.callSeq }, { pane_id: paneId });
        follow = [
          ...follow,
          ...it.files.map((f) => ({ seq: it.callSeq, path: f.path, search: f.search })),
        ];
        changed = true;
      }
      if (it.resultSeq !== null && !resolved.current.has(it.callSeq)) {
        resolved.current.add(it.callSeq);
        follow = follow.filter((f) => f.seq !== it.callSeq);
        changed = true;
        if (it.ok) {
          const unsaved = editor.getSnapshot().unsaved;
          const conflict = it.files.some((f) => unsaved.includes(f.path));
          emitSignal(
            Signal.EDITOR_FOLLOW_CONFIRMED,
            { seq: it.callSeq, result_seq: it.resultSeq, conflict },
            { pane_id: paneId },
          );
          const shownFile =
            it.files.find((f) => f.path === editor.getSnapshot().active) ?? it.files[0];
          editor.set({ followLanded: { path: shownFile.path, seq: it.callSeq } });
        } else
          emitSignal(
            Signal.EDITOR_FOLLOW_WITHDRAWN,
            { seq: it.callSeq, result_seq: it.resultSeq },
            { pane_id: paneId },
          );
      }
    }
    if (changed) editor.set({ follow });
  }, [envs, envsVersion, workspace, paneId]);
  React.useEffect(() => () => editor.set({ follow: [], followLanded: null }), []);
  return null;
}
