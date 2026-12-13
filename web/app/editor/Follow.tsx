// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The follow of a session's edits: each file-editing call marked at its call and confirmed or
// withdrawn at its result.

import * as React from "react";
import { FollowView } from "../../views/follow_view";
import type { RecordEnvelope } from "../../controller/record_view/record_types";
import { editorFor } from "../../editor/editor_pane_state";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import { Signal } from "../../vocabulary/signals.gen";
import { shell } from "../state/shell";

const NO_ENVELOPES: RecordEnvelope[] = [];

/** A follow fold and the workspace it reads. */
interface HeldFold {
  fold: FollowView;
  workspace: string | null;
}

/** The follow fold for `workspace`: the one held, or a new one when the workspace is another (its
 * paths read differently). */
function foldFor(held: HeldFold | null, workspace: string | null, since: number): HeldFold {
  return held !== null && held.workspace === workspace
    ? held
    : { fold: new FollowView(workspace, since), workspace };
}

/** Following the session: while the editor is open in the pane, each file-editing call on workspace
 *  files after the editor opened (the kernel's, and the harness drivers':
 *  web/workspace/file_changes.ts) is marked at its call and confirmed or withdrawn at its result
 *  (S10). The view never moves to another file (the person's focus wins): the centre marks and
 *  scrolls only the file it shows; the tree marks the others. Mounted with the editor view, so no
 *  editor record is written outside its run (S11); its marks go with it. */
export function Follow({ paneId, workspace }: { paneId: number; workspace: string | null }): null {
  const editor = editorFor(paneId);
  const paneSnap = React.useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot)
    .snapshots[paneId];
  const envs = paneSnap?.rawEnvelopes ?? NO_ENVELOPES;
  // the array grows in place, so its version says when it changed
  const envsVersion = paneSnap?.envelopesVersion ?? 0;
  const since = React.useRef<number | null>(null);
  if (since.current === null) since.current = envs.length ? envs[envs.length - 1].seq : -1;
  const marked = React.useRef(new Set<number>()),
    resolved = React.useRef(new Set<number>());
  // The fold reads the envelopes appended since it last read (a call that has no result yet waits
  // for it), and hands over each edit once when it is new and once when its result lands.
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
          // The file shown, when the call changed it, is the one whose landing the centre brings
          // into view.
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
