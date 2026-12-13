// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as React from "react";
import { editor as shownEditor } from "./editor_pane_state";
/** The shown pane's editor, for code here that holds no pane (sprint 499). */
const editor = shownEditor;
import { find } from "./focused_group";
import type { FindChange } from "./codemirror/find";
import { BRIGHT, CARD, DIM, FAINT, Folding } from "./InspectorSection";

/** FIND / REPLACE (sprint 428; 24a): the query and its count, Aa and .*, the replacement with ↵ and
 *  all. Sprint 438 (research r2, VS Code's find): ab (whole word) and sel (find in the selection)
 *  on the query, AB (preserve case) on the replacement.
 *  ↵ in the query goes to the next match, ⇧↵ the previous; ↵ in the replacement replaces one;
 *  Escape returns to the code. */
export function FindSection(): React.ReactElement {
  const st = React.useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  const spec = st.find,
    count = st.findCount;
  const set = (patch: Partial<typeof spec>, how: FindChange) =>
    find.set({ ...spec, ...patch }, how);
  const box: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 6,
    margin: "2px 14px 4px",
    padding: "4px 8px",
    borderRadius: 4,
    background: CARD,
    fontSize: 10.5,
  };
  const field: React.CSSProperties = {
    flex: 1,
    minWidth: 0,
    background: "transparent",
    border: "none",
    outline: "none",
    color: BRIGHT,
    font: "inherit",
    fontSize: 10.5,
    padding: 0,
  };
  const toggle = (on: boolean): React.CSSProperties => ({
    cursor: "pointer",
    color: on ? BRIGHT : DIM,
    userSelect: "none",
  });
  const label = !spec.search
    ? ""
    : count.total === 0
      ? "no matches"
      : count.current > 0
        ? `${count.current} of ${count.total}`
        : `${count.total} match${count.total === 1 ? "" : "es"}`;
  const keys = (onEnter: (shift: boolean) => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onEnter(e.shiftKey);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      find.focusCode();
    }
  };
  return (
    <Folding name="find / replace" openOn={st.findFocus}>
      <div style={box}>
        <input
          data-find-input="query"
          value={spec.search}
          placeholder="find"
          spellCheck={false}
          onChange={(e) => set({ search: e.target.value }, "typed")}
          onKeyDown={keys((shift) => find.step(shift))}
          style={field}
        />
        <span style={{ marginLeft: "auto", display: "flex", gap: 7, color: DIM, flex: "none" }}>
          <span data-find-count="1">{label}</span>
          <span
            data-find-toggle="case"
            data-on={spec.caseSensitive ? "1" : "0"}
            title="match case"
            onClick={() => set({ caseSensitive: !spec.caseSensitive }, "toggle")}
            style={toggle(spec.caseSensitive)}
          >
            Aa
          </span>
          <span
            data-find-toggle="word"
            data-on={spec.wholeWord ? "1" : "0"}
            title="match whole word"
            onClick={() => set({ wholeWord: !spec.wholeWord }, "toggle")}
            style={{ ...toggle(spec.wholeWord), textDecoration: "underline" }}
          >
            ab
          </span>
          <span
            data-find-toggle="regexp"
            data-on={spec.regexp ? "1" : "0"}
            title="regular expression"
            onClick={() => set({ regexp: !spec.regexp }, "toggle")}
            style={toggle(spec.regexp)}
          >
            .*
          </span>
          <span
            data-find-toggle="selection"
            data-on={spec.inSelection ? "1" : "0"}
            title="find in selection"
            onClick={() => set({ inSelection: !spec.inSelection }, "toggle")}
            style={toggle(spec.inSelection)}
          >
            sel
          </span>
        </span>
      </div>
      <div style={box}>
        <input
          data-find-input="replace"
          value={spec.replace}
          placeholder="replace"
          spellCheck={false}
          onChange={(e) => set({ replace: e.target.value }, "replace")}
          onKeyDown={keys(() => find.replace(false))}
          style={{ ...field, color: spec.replace ? BRIGHT : FAINT }}
        />
        <span style={{ marginLeft: "auto", display: "flex", gap: 7, color: DIM, flex: "none" }}>
          <span
            data-find-toggle="preserve"
            data-on={spec.preserveCase ? "1" : "0"}
            title="preserve case"
            onClick={() => set({ preserveCase: !spec.preserveCase }, "replace")}
            style={toggle(spec.preserveCase)}
          >
            AB
          </span>
          <span
            data-find-replace="one"
            title="replace this match (↵)"
            onClick={() => find.replace(false)}
            style={{ cursor: "pointer" }}
          >
            ↵
          </span>
          <span
            data-find-replace="all"
            title="replace every match"
            onClick={() => find.replace(true)}
            style={{ cursor: "pointer" }}
          >
            all
          </span>
        </span>
      </div>
      <div style={{ height: 2 }} />
    </Folding>
  );
}
