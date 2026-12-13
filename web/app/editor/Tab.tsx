// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One tab of the editor's tab row, and its menu.

import * as React from "react";
import { editorFor } from "../../editor/editor_pane_state";
import { groupEditor } from "../../editor/editor_groups";
import { ContextMenuOpenedSource, EditorGroupOpenedHow } from "../../vocabulary/signals.gen";
import { ACCENT } from "../../editor/codemirror/code_look";
import { openMenu, type MenuItem } from "../../surface/context_menu";
import { addItem, dragChip, fileChip } from "../../surface/input/attachment_chips";
import { closeFile, MARKDOWN, showMarkdown, splitGroup, TAB_TYPE } from "../../editor/tabs";

/** A tab's menu: add to message, close, close the others, split right or down, and for a Markdown
 *  file its rendered form or its source. */
function tabMenu(rel: string, paneId: number): MenuItem[] {
  const editor = editorFor(paneId);
  const st = editor.getSnapshot();
  const items: MenuItem[] = [addItem(paneId, fileChip(rel))];
  if (MARKDOWN.test(rel)) {
    const on = st.rendered.includes(rel);
    items.push({
      label: on ? "show source" : "show rendered",
      run: () => {
        editor.set({ active: rel });
        showMarkdown(rel, paneId, !on);
      },
    });
  }
  items.push({
    label: "split right",
    run: () => splitGroup(paneId, "right", EditorGroupOpenedHow.MENU),
  });
  items.push({
    label: "split down",
    run: () => splitGroup(paneId, "down", EditorGroupOpenedHow.MENU),
  });
  items.push({ label: "close", run: () => closeFile(rel, paneId) });
  if (st.tabs.length > 1)
    items.push({
      label: "close others",
      run: () => {
        for (const t of editorFor(paneId).getSnapshot().tabs) if (t !== rel) closeFile(t, paneId);
      },
    });
  return items;
}

/** A tab. An unsaved file's tab draws a dot in the ×'s place, as VS Code and Xcode do, and hovering
 * shows the ×. */
export function Tab({
  rel,
  active,
  unsaved,
  paneId,
  group,
  lit,
  ground,
}: {
  rel: string;
  active: boolean;
  unsaved: boolean;
  paneId: number;
  group: number;
  lit: boolean;
  ground: string;
}): React.ReactElement {
  const editor = groupEditor(paneId, group);
  const [hover, setHover] = React.useState(false);
  const name = rel.slice(rel.lastIndexOf("/") + 1);
  return (
    <div
      data-editor-tab={rel}
      data-active={active ? "1" : "0"}
      title={rel}
      onClick={() => editor.set({ active: rel })}
      onContextMenu={(e) => openMenu(e, ContextMenuOpenedSource.TAB, tabMenu(rel, paneId), paneId)}
      draggable
      onDragStart={(e) => {
        dragChip(e, fileChip(rel));
        e.dataTransfer.setData(TAB_TYPE, JSON.stringify({ paneId, group, rel }));
        e.dataTransfer.effectAllowed = "copyMove";
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "0 14px",
        height: "100%",
        cursor: "pointer",
        fontSize: 12,
        whiteSpace: "nowrap",
        flex: "none",
        background: active ? ground : "transparent",
        color: active ? "#d7dade" : "#9aa0a8",
        boxShadow: active ? `inset 0 2px 0 ${lit ? ACCENT : "#4a4e55"}` : undefined,
      }}
      data-lit={lit ? "1" : "0"}
    >
      {name}
      <span
        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 8 }}
      >
        {unsaved && !hover ? (
          <span
            data-editor-tab-unsaved={rel}
            title="unsaved changes"
            style={{
              display: "inline-block",
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: ACCENT,
            }}
          />
        ) : (
          <span
            data-editor-tab-close={rel}
            onClick={(e) => {
              e.stopPropagation();
              closeFile(rel, paneId);
            }}
            style={{ color: "#62676f", fontSize: 10, visibility: hover ? "visible" : "hidden" }}
          >
            ×
          </span>
        )}
      </span>
    </div>
  );
}
