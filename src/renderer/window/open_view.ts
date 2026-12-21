// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's open view (sprint 346; plan process/planning/2026-11-05-editor-shared-work/, item
// 0(a)): one field naming what the window shows, `panes`, `meta` or a page (records, assays,
// studio), and the view a page returns to when it closes. It replaces App's `revealed` and
// `surface` pair with the same transitions, one for one, so the editor view (round 11) can be one
// more value. A refactor: nothing a user sees or does changes. Sprint 405 (roadmap
// 2026-11-09-code-editor r6, R1): the editor is that value, a third base view (spec r6 §4, D86,
// sheet frame 24h).

export const Surface = {
  Records: "records",
  Assay: "assay",
  Studio: "studio",
} as const;

export type Page = (typeof Surface)[keyof typeof Surface];
export type Base = "panes" | "meta" | "editor";
export type OpenView = Base | Page;

export interface ViewState {
  view: OpenView;
  base: Base;
}

export const START: ViewState = { view: "panes", base: "panes" };

const isBase = (v: OpenView): v is Base => v === "panes" || v === "meta" || v === "editor";

export function pageOf(st: ViewState): Page | null {
  return isBase(st.view) ? null : st.view;
}

export function metaBase(st: ViewState): boolean {
  return st.base === "meta";
}

export function editorBase(st: ViewState): boolean {
  return st.base === "editor";
}

export function toggleMeta(st: ViewState): ViewState {
  const base: Base = st.base === "meta" ? "panes" : "meta";
  return { view: base, base };
}

export function toggleEditor(st: ViewState): ViewState {
  const base: Base = st.base === "editor" && st.view === "editor" ? "panes" : "editor";
  return { view: base, base };
}

export function togglePage(st: ViewState, page: Page): ViewState {
  return pageOf(st) === page ? { view: st.base, base: st.base } : { view: page, base: st.base };
}

export function closePage(st: ViewState): ViewState {
  return { view: st.base, base: st.base };
}

export function show(base: Base): ViewState {
  return { view: base, base };
}
