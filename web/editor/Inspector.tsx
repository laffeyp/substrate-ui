// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor's inspector for code (sprint 422; roadmap 2026-11-09-code-editor r8, E6; spec r6 §5
// "Code", §5.0; D54, D81, D82, D85; frame 24a). Under `INSPECTOR <file>`, as the sheet draws them:
// OUTLINE (from the centre's syntax tree, the symbol around the caret lit) and CHANGES IN THIS FILE
// (the file's hunks against the base, each with its author) under plain headers; then, ruled, drawn
// open and folding (▾/▸; D85), ACTIVITY (this file in the record), HISTORY (every edit with its
// author), INFO (the file's facts). Data from the record (web/views/file_history_view.ts) and the
// centre's read (the editor store). What needs work not yet built is not drawn (D6; BLACKBOARD
// 2026-11-09, the order after the centre): FIND / REPLACE and HISTORY's step-back keys come with
// saving (E4), ACTIVITY's ◂ with the record column (E5). The drawn counts go to the editor store
// for EDITOR_DRAWN and the pixel anchor; each drawn hunk is an EDITOR_HUNK_DRAWN.

import * as React from "react";
import { editorFor } from "./editor_pane_state";
import { shell } from "../app/state/shell";
import { fileType, type ActivityRow } from "../views/file_activity_view";
import {
  authorLabel,
  FileHistoryView,
  hunkAuthor,
  litRow,
  stepText,
} from "../views/file_history_view";
import { linesText } from "../views/line_diff";
import { envelopeBySeq } from "../views/record_index_view";
import type { RecordEnvelope } from "../controller";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { EditorHunkDrawnAuthor, Signal } from "../vocabulary/signals.gen";
import { setHistoryStep } from "./focused_group";
import { openSeq } from "./editor_layout";
import { FindSection } from "./InspectorFind";
import { BRIGHT, CARD, DIM, FAINT, Folding, MID, Plain, SELECT, TEXT } from "./InspectorSection";

const NO_ENVELOPES: RecordEnvelope[] = [];
const NO_ROWS: ActivityRow[] = [];

function when(modified: number): string {
  const d = new Date(modified * 1000),
    now = new Date();
  const day = (x: Date) => x.toDateString();
  if (day(d) === day(now)) return "today";
  const y = new Date(now.getTime() - 86_400_000);
  return day(d) === day(y) ? "yesterday" : d.toISOString().slice(0, 10);
}

/** Sprint 462 (roadmap r13 E14): the file API's encoding as INFO names it; a text file in any
 *  encoding but plain UTF-8 opens read-only, and INFO says so. */
const ENCODING_NAMES: Record<string, string> = {
  "utf-8": "UTF-8",
  "utf-8-bom": "UTF-8 with BOM",
  "utf-16": "UTF-16",
  "latin-1": "Latin-1",
  binary: "binary",
};
/** Sprint 465: every file the editor reads as text edits and saves in its own encoding, so no name
 * says read-only. */
function encodingName(encoding: string | null): string {
  if (encoding === null) return "binary";
  return ENCODING_NAMES[encoding] ?? encoding;
}

export function Inspector({
  paneId,
  workspace,
}: {
  paneId: number;
  workspace: string | null;
}): React.ReactElement | null {
  const editor = editorFor(paneId);
  const st = React.useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  const paneSnap = React.useSyncExternalStore(shell.subscribe, shell.getSnapshot, shell.getSnapshot)
    .snapshots[paneId];
  const envs = paneSnap?.rawEnvelopes ?? NO_ENVELOPES;
  const sessionId = paneSnap?.sessionId ?? null;
  const [openRow, setOpenRow] = React.useState<number | null>(null);
  const file = st.file && st.file.path === st.active ? st.file : null;
  const path = file?.path ?? null;
  // Sprint 723: the array grows in place. Sprint 724: the fold reads the envelopes appended since
  // it last read and answers with the same rows and the same history object until the record or the
  // file's text changes.
  const fold = React.useRef<FileHistoryView | null>(null);
  if (
    path &&
    (fold.current === null || fold.current.path !== path || fold.current.workspace !== workspace)
  )
    fold.current = new FileHistoryView(path, workspace);
  if (path && fold.current) fold.current.sync(envs);
  const activity: ActivityRow[] = path && fold.current ? fold.current.activity() : NO_ROWS;
  const state = path && fold.current ? fold.current.history(file?.text ?? null) : null;
  const history = state?.rows ?? [];
  // Sprint 429: the lit row is the one the file's text now is; ⌘Z and ⌘⇧Z step from it.
  const lit = state ? litRow(state.rows, state.opened, file?.text ?? null) : null;
  React.useEffect(() => {
    setHistoryStep(state ? (back) => stepText(state.rows, state.opened, lit, back) : null);
    return () => setHistoryStep(null);
  }, [state, lit]);
  // Sprint 455: with unsaved edits, the buffer's hunks (the centre's marks, the status line's
  // count); a hunk equal line for line to a saved one keeps that one's author, any other is the
  // person's unsaved typing.
  const saved = file ? st.hunks : [];
  const hunks = file ? (st.bufferHunks ?? st.hunks) : [];
  const outline = file ? st.outline : [];
  const lineAuthors = state?.authors ?? { lines: [], gaps: [] };
  const authors = hunks.map((hunk): ReturnType<typeof hunkAuthor> | "unsaved" => {
    if (!st.bufferHunks) return hunkAuthor(hunk, lineAuthors, history);
    const same = saved.find(
      (s) => s.lines.length === hunk.lines.length && s.lines.every((l, k) => l === hunk.lines[k]),
    );
    return same ? hunkAuthor(same, lineAuthors, history) : "unsaved";
  });

  // The drawn counts, for EDITOR_DRAWN and the anchor's second row; each newly drawn hunk set is
  // written.
  const counts = {
    outlineRows: outline.length,
    hunks: hunks.length,
    activityRows: activity.length,
    historyRows: file ? history.length + 1 : 0,
  };
  const key = JSON.stringify(counts);
  React.useEffect(() => {
    editor.set({ inspector: counts });
  }, [key]);
  const hunkKey = path
    ? JSON.stringify([
        path,
        hunks.map((hunk) => [hunk.new_start, hunk.new_count, hunk.old_count]),
        authors.map((a) => (a === "unsaved" ? "unsaved" : (a?.seq ?? null))),
      ])
    : "";
  React.useEffect(() => {
    if (!path) return;
    hunks.forEach((hunk, i) => {
      const a = authors[i];
      emitSignal(
        Signal.EDITOR_HUNK_DRAWN,
        {
          author:
            a === "unsaved"
              ? EditorHunkDrawnAuthor.HAND
              : a
                ? a.author === "hand"
                  ? EditorHunkDrawnAuthor.HAND
                  : EditorHunkDrawnAuthor.SESSION
                : EditorHunkDrawnAuthor.UNATTRIBUTED,
          line_count: hunk.lines.length,
        },
        { pane_id: paneId },
      );
    });
  }, [hunkKey]);
  React.useEffect(
    () => () =>
      editor.set({ inspector: { outlineRows: 0, hunks: 0, activityRows: 0, historyRows: 0 } }),
    [],
  );

  if (!file) return null;
  const lines =
    file.text === null
      ? null
      : file.text === ""
        ? 0
        : file.text.replace(/\n$/, "").split("\n").length;
  const latest = history[0] ?? null;
  // OUTLINE's current symbol: the innermost one whose lines hold the caret (24a: `lineTotal … 85`).
  let current = -1;
  outline.forEach((row, i) => {
    if (row.line <= st.caretLine && st.caretLine <= row.end) current = i;
  });
  return (
    <div
      data-inspector="1"
      style={{ flex: 1, overflowY: "auto", minHeight: 0, fontSize: 11, paddingBottom: 8 }}
    >
      {outline.length > 0 && (
        <Plain name="outline">
          {outline.map((row, i) => (
            <div
              key={i}
              data-outline-row={row.name}
              data-current={i === current ? "1" : undefined}
              style={{
                display: "flex",
                gap: 8,
                padding: `2px 14px 2px ${14 + row.depth * 14}px`,
                background: i === current ? SELECT : undefined,
                whiteSpace: "nowrap",
              }}
            >
              <span style={{ color: FAINT, width: 34, flex: "none" }}>{row.kind}</span>
              <span
                style={{
                  color: i === current ? BRIGHT : MID,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {row.name}
              </span>
              {i === current && (
                <span data-current-line="1" style={{ marginLeft: "auto", color: DIM }}>
                  {row.line}
                </span>
              )}
            </div>
          ))}
        </Plain>
      )}
      {/* Sprint 450: the base the hunks are against (the status line's), not a fixed "vs main";
          none outside git or before a first commit. */}
      <Plain name="changes in this file" meta={st.vsBase ? `vs ${st.vsBase.base}` : "no base"}>
        {hunks.length === 0 && (
          <div style={{ padding: "2px 14px 6px", color: DIM, fontSize: 10.5 }}>
            {st.vsBase ? "no changes against the base" : "nothing to compare with"}
          </div>
        )}
        {hunks.map((hunk, i) => {
          const end = hunk.new_count > 0 ? hunk.new_start + hunk.new_count - 1 : hunk.new_start;
          const plus = hunk.lines.filter((l) => l.startsWith("+")).length,
            minus = hunk.lines.filter((l) => l.startsWith("-")).length;
          return (
            <div
              key={i}
              data-hunk-card={`${hunk.new_start}`}
              style={{
                margin: "2px 14px",
                padding: "8px 10px",
                background: CARD,
                borderRadius: 5,
                fontSize: 10.5,
                lineHeight: 1.7,
              }}
            >
              <div style={{ display: "flex" }}>
                <span style={{ color: TEXT }}>
                  @@ {hunk.new_start}
                  {end !== hunk.new_start ? `–${end}` : ""}
                </span>
                <span style={{ marginLeft: "auto", color: DIM }}>
                  +{plus} −{minus}
                </span>
              </div>
              <div data-hunk-author="1" style={{ color: DIM }}>
                {authors[i] === "unsaved"
                  ? "by hand · unsaved"
                  : authorLabel(authors[i] as ReturnType<typeof hunkAuthor>)}
              </div>
            </div>
          );
        })}
        <div style={{ height: 6 }} />
      </Plain>
      <FindSection />
      <Folding name="activity" meta="this file in the record">
        {activity.length === 0 && (
          <div style={{ padding: "2px 14px", color: DIM, fontSize: 10.5 }}>
            no calls on this file
          </div>
        )}
        {activity.map((r) => (
          <React.Fragment key={r.seq}>
            <div
              data-activity-row={r.seq}
              style={{
                display: "flex",
                gap: 8,
                padding: "2px 14px",
                fontSize: 10.5,
                whiteSpace: "nowrap",
                overflow: "hidden",
              }}
            >
              <span style={{ color: FAINT, flex: "none" }}>
                {r.turn !== null ? `t${r.turn}` : ""}
              </span>
              <span style={{ color: DIM, flex: "none", width: 30 }}>{r.seq}</span>
              <span style={{ color: MID, overflow: "hidden", textOverflow: "ellipsis" }}>
                {r.gist}
              </span>
              <span
                data-activity-open={r.seq}
                onClick={() => setOpenRow(openRow === r.seq ? null : r.seq)}
                style={{ marginLeft: "auto", color: FAINT, flex: "none", cursor: "pointer" }}
              >
                {openRow === r.seq ? "▾" : "◂"}
              </span>
            </div>
            {openRow === r.seq && (
              <div data-activity-payload={r.seq} style={{ margin: "2px 14px 6px" }}>
                <pre
                  style={{
                    margin: 0,
                    padding: "6px 9px",
                    background: CARD,
                    borderRadius: 4,
                    fontFamily: "inherit",
                    fontSize: 10.5,
                    color: MID,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  {JSON.stringify(envelopeBySeq(envs, r.seq)?.payload ?? null, null, 2)}
                </pre>
                <div style={{ textAlign: "right" }}>
                  <span
                    data-activity-meta={r.seq}
                    title={`seq ${r.seq} in meta (⌘M)`}
                    onClick={() => openSeq(r.seq, paneId, sessionId)}
                    style={{ color: DIM, fontSize: 10, cursor: "pointer" }}
                  >
                    meta ›
                  </span>
                </div>
              </div>
            )}
          </React.Fragment>
        ))}
        <div style={{ height: 4 }} />
      </Folding>
      <Folding name="history">
        {history.map((r, i) => (
          <div
            key={r.seq}
            data-history-row={r.seq}
            title={r.stepBack ? undefined : "the record does not hold the text before this edit"}
            data-lit={lit === i ? "1" : undefined}
            style={{
              display: "flex",
              gap: 8,
              padding: "3px 14px",
              background: lit === i ? SELECT : undefined,
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
          >
            <span style={{ color: lit === i ? BRIGHT : MID, flex: "none" }}>
              {r.tool ?? "saved"} +{r.plus} −{r.minus}
            </span>
            <span
              style={{
                marginLeft: "auto",
                color: DIM,
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {r.author === "hand" ? "by hand" : `by the session · seq ${r.seq}`}
            </span>
          </div>
        ))}
        <div
          data-history-row="opened"
          data-lit={lit === "opened" || history.length === 0 ? "1" : undefined}
          style={{
            display: "flex",
            gap: 8,
            padding: "3px 14px",
            background: lit === "opened" || history.length === 0 ? SELECT : undefined,
          }}
        >
          <span style={{ color: lit === "opened" || history.length === 0 ? BRIGHT : MID }}>
            opened
          </span>
          <span style={{ marginLeft: "auto", color: DIM }}>start of session</span>
        </div>
        {history.length > 0 && (
          <div data-history-footer="1" style={{ padding: "3px 14px", fontSize: 10, color: FAINT }}>
            ⌘Z steps back · ⌘⇧Z forward
          </div>
        )}
        <div style={{ height: 4 }} />
      </Folding>
      <Folding name="info">
        {(
          [
            ["path", file.path],
            [
              "size",
              `${(file.size / 1024).toFixed(1)} KB${lines !== null ? ` · ${linesText(lines)}` : ""}`,
            ],
            [
              "modified",
              `${when(file.modified)}${latest ? ` · ${latest.author === "hand" ? "by hand" : "by the session"}` : ""}`,
            ],
            ["encoding", encodingName(file.encoding)],
            ["line ends", file.lineEndings ? file.lineEndings.toUpperCase() : "—"],
            ["type", fileType(file.path, st.language)],
          ] as [string, string][]
        ).map(([k, v]) => (
          <div key={k} data-info-row={k} style={{ display: "flex", gap: 10, padding: "2px 14px" }}>
            <span style={{ color: DIM, width: 78, flex: "none" }}>{k}</span>
            <span
              style={{
                color: TEXT,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {v}
            </span>
          </div>
        ))}
      </Folding>
    </div>
  );
}
