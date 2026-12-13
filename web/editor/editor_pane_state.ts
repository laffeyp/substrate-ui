// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { createStore } from "../surface/store";
import type { Store } from "../surface/store";
import type { Hunk } from "../views/line_diff";
import { initialEditorDrawn, type EditorDrawnFields } from "./editor_drawn";
import type { VimMode } from "./status_line_text";

export interface EditorState extends EditorDrawnFields {
  folded: { left: boolean; right: boolean; bottom: boolean };
  tabs: string[];
  active: string | null;
  rendered: string[];
  file: {
    path: string;
    size: number;
    modified: number;
    encoding: string | null;
    lineEndings: string | null;
    text: string | null;
  } | null;
  bytesForm: Record<string, string>;
  bytesCaret: number | null;
  language: string | null;
  hunks: Hunk[];
  bufferHunks: Hunk[] | null;
  outline: { kind: string; name: string; line: number; end: number; depth: number }[];
  unsaved: string[];
  mode: VimMode | null;
  caretCol: number;
  vsBase: { base: string; plus: number; minus: number } | null;
  nanoHelp: boolean;
  conflict: string | null;
  saveRefused: { path: string; detail: string } | null;
  find: {
    search: string;
    caseSensitive: boolean;
    regexp: boolean;
    replace: string;
    wholeWord: boolean;
    preserveCase: boolean;
    inSelection: boolean;
  };
  findCount: { total: number; current: number };
  findFocus: number;
  leftTab: "files" | "search" | "open" | "activity";
  search: {
    query: string;
    replace: string;
    caseSensitive: boolean;
    regexp: boolean;
    word: boolean;
    include: string;
    exclude: string;
    details: boolean;
  };
  searchFocus: number;
  quickOpen: number;
  recent: string[];
  focusOnOpen: string | null;
  reveal: { path: string; n: number } | null;
  treeFindFocus: number;
  jump: { path: string; line: number; n: number } | null;
  showing: "inspector" | "meta";
  follow: { seq: number; path: string; search: string | null }[];
  followLanded: { path: string; seq: number } | null;
  caretLine: number;
  dock: "bottom" | "right";
  swapped: boolean;
  focus: { on: boolean; before: { left: boolean; right: boolean; bottom: boolean } | null };
}

export const initialEditorState = (): EditorState => ({
  ...initialEditorDrawn(),
  folded: { left: false, right: false, bottom: false },
  tabs: [],
  active: null,
  rendered: [],
  file: null,
  bytesForm: {},
  bytesCaret: null,
  language: null,
  hunks: [],
  bufferHunks: null,
  outline: [],
  caretLine: 1,
  unsaved: [],
  mode: null,
  caretCol: 1,
  vsBase: null,
  nanoHelp: false,
  conflict: null,
  saveRefused: null,
  find: {
    search: "",
    caseSensitive: false,
    regexp: false,
    replace: "",
    wholeWord: false,
    preserveCase: false,
    inSelection: false,
  },
  findCount: { total: 0, current: 0 },
  findFocus: 0,
  showing: "inspector",
  leftTab: "files",
  search: {
    query: "",
    replace: "",
    caseSensitive: false,
    regexp: false,
    word: false,
    include: "",
    exclude: "",
    details: false,
  },
  searchFocus: 0,
  quickOpen: 0,
  recent: [],
  focusOnOpen: null,
  reveal: null,
  treeFindFocus: 0,
  jump: null,
  follow: [],
  followLanded: null,
  dock: "bottom",
  swapped: false,
  focus: { on: false, before: null },
});

const KEY = "__substrateEditors";
type EditorStores = {
  byPane: Map<number, Store<EditorState>>;
  sessionOf: Map<number, string>;
  shown: number;
  listeners: Set<() => void>;
  groups?: Map<number, unknown>;
};
const scope = globalThis as unknown as Record<string, EditorStores | undefined>;
export const editorStores: EditorStores =
  scope[KEY] ??
  (scope[KEY] = { byPane: new Map(), sessionOf: new Map(), shown: 0, listeners: new Set() });

export function notifyShownEditor(paneId: number): void {
  if (editorStores.shown === paneId) for (const l of [...editorStores.listeners]) l();
}

export function editorFor(paneId: number): Store<EditorState> {
  let st = editorStores.byPane.get(paneId);
  if (!st) {
    st = createStore<EditorState>(initialEditorState());
    const own = st;
    own.subscribe(() => {
      if (editorStores.byPane.get(editorStores.shown) === own)
        for (const l of [...editorStores.listeners]) l();
    });
    editorStores.byPane.set(paneId, own);
  }
  return st;
}

export function showEditorFor(paneId: number, sessionId: string): void {
  const was = editorStores.sessionOf.get(paneId);
  editorStores.sessionOf.set(paneId, sessionId);
  const rebound = was !== undefined && was !== sessionId;
  if (rebound) {
    editorStores.byPane.delete(paneId);
    editorStores.groups?.delete(paneId);
  }
  if (editorStores.shown === paneId && !rebound) return;
  editorStores.shown = paneId;
  editorFor(paneId);
  queueMicrotask(() => {
    for (const l of [...editorStores.listeners]) l();
  });
}

export function dropEditor(paneId: number): void {
  editorStores.byPane.delete(paneId);
  editorStores.sessionOf.delete(paneId);
  editorStores.groups?.delete(paneId);
}

export const editor: Store<EditorState> = {
  getSnapshot: () => editorFor(editorStores.shown).getSnapshot(),
  set: (patch) => editorFor(editorStores.shown).set(patch),
  subscribe: (listener) => {
    editorStores.listeners.add(listener);
    return () => {
      editorStores.listeners.delete(listener);
    };
  },
};

(globalThis as unknown as Record<string, Store<EditorState>>).__substrateEditor = editor;
