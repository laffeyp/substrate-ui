// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The save before a turn: the session's unsaved buffers written so the model reads the text on
// screen.

import { editor as shownEditor, editorFor } from "../../editor/editor_pane_state";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import { Signal } from "../../vocabulary/signals.gen";
import { SEND_VIEW } from "../../views/workspace_calls";
import { setBeforeTurn, type BeforeTurnResult } from "../../controller/input/input";
import { daemonFetch } from "../../transport/daemon_requests";
import {
  BUFFERS,
  DISK,
  ENDS,
  MOUNTED,
  SHAS,
  bufferKey,
  codecOf,
  mountedBuffer,
  setUnsaved,
  storeSession,
  wrote,
} from "./buffers";
import { activeBuffer } from "../../editor/focused_group";

/** Before a turn of `sessionId` is posted, every buffer of that session whose text differs from the
 *  file as read is saved through PUT …/file with view `send`, the file's own line ends and the hash
 *  the buffer read, so the model reads the text on screen. Only that session's buffers: the kept
 *  ones, and the shown one when the centre shows that session. One at a time, so the record's order
 *  is the buffers' order. A file the server will not write keeps its buffer and its reason goes
 *  back to the turn; when it is the file shown, the centre draws its offer to reload or overwrite.
 */
export async function saveForSend(
  sessionId: string,
  paneId: number | null,
): Promise<BeforeTurnResult> {
  const editor = paneId === null ? shownEditor : editorFor(paneId);
  const prefix = bufferKey(sessionId, "");
  const texts = new Map<string, string>();
  for (const [k, state] of BUFFERS)
    if (k.startsWith(prefix)) texts.set(k.slice(prefix.length), state.doc.toString());
  const shown = activeBuffer && activeBuffer.session() === sessionId ? activeBuffer.path() : null;
  // Every group's shown buffer of this session, not the focused group's alone.
  for (const b of MOUNTED) {
    const path = b.path(),
      t = b.text();
    if (b.session() === sessionId && path && t !== null) texts.set(path, t);
  }
  const pending = [...texts].filter(
    ([rel, text]) =>
      DISK.has(bufferKey(sessionId, rel)) && text !== DISK.get(bufferKey(sessionId, rel)),
  );
  const out: BeforeTurnResult = { saved: 0, refused: [] };
  if (!pending.length) return out;
  // The sending pane's editor holds this session's marks; with no pane named, the shown one does
  // only when it shows this session.
  const ours = paneId !== null || storeSession === sessionId;
  for (const [rel, text] of pending) {
    const k = bufferKey(sessionId, rel),
      end = ENDS.get(k) ?? "\n";
    wrote(k);
    const r = await daemonFetch(
      `/api/session/${encodeURIComponent(sessionId)}/file?path=${encodeURIComponent(rel)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: end === "\n" ? text : text.replace(/\n/g, end),
          view: SEND_VIEW,
          base_sha256: SHAS.get(k),
          encoding: codecOf(k),
        }),
      },
    ).catch(() => null);
    wrote(k);
    if (r?.ok) {
      DISK.set(k, text);
      SHAS.set(k, ((await r.json()) as { sha256: string }).sha256);
      out.saved++;
      if (!ours) continue;
      // Typing during the save stays unsaved.
      const m = mountedBuffer(sessionId, rel);
      const now = m ? m.text() : BUFFERS.get(k)?.doc.toString();
      setUnsaved(rel, now !== text, editor);
      const facts = editor.getSnapshot().file;
      if (facts && facts.path === rel) editor.set({ file: { ...facts, text } });
      continue;
    }
    const why = r
      ? (((await r.json().catch(() => null)) as { error?: string } | null)?.error ??
        `${rel}: HTTP ${r.status}`)
      : `${rel}: the save request failed`;
    out.refused.push({ path: rel, why });
    if (ours && r?.status === 409 && shown === rel) {
      editor.set({ conflict: rel });
      emitSignal(Signal.EDITOR_SAVE_CONFLICTED, {}, { pane_id: paneId });
    }
  }
  emitSignal(
    Signal.EDITOR_SAVED_FOR_SEND,
    { files: out.saved, refused: out.refused.length },
    { pane_id: paneId },
  );
  return out;
}
export function installSaveBeforeSend(): void {
  setBeforeTurn(saveForSend);
}
