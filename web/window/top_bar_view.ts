// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the top bar shows for the focused pane: its status dot, its name and the open page, its
// driver and workspace with their cards, and the look of the page and view buttons.

import { paneDriverOf } from "../app/derive/app_inputs";
import type { PaneView } from "../controller";
import { LENGTH_DEFAULT, TONE_DEFAULT } from "../vocabulary/controls.gen";
import { PaneDrawnConnection } from "../vocabulary/signals.gen";
import { paneTitle, type AppPane, type AppState } from "./app_state";
import { metaBase, pageOf, Surface, type Page, type ViewState } from "./open_view";
import { chipLabel, driverLabel } from "./run_initials/model_rows";
import { workspaceCard, type TopBarState } from "./top_bar";

const LIT = "#e2e5e9";
const PLAIN = "#9aa0a8";
const NO_CONNECTION = "#4a4e55";

const DOT: Record<PaneDrawnConnection, string> = {
  [PaneDrawnConnection.IDLE]: NO_CONNECTION,
  [PaneDrawnConnection.CONNECTING]: "#82a5c8",
  [PaneDrawnConnection.CONNECTED]: "#7fb3b8",
  [PaneDrawnConnection.RECONNECTING]: "#c9a05a",
  [PaneDrawnConnection.CLOSED]: "#c26058",
};

const PAGE_CRUMB: Record<Page, string> = {
  [Surface.Records]: " › records",
  [Surface.Assay]: " › assays",
  [Surface.Studio]: " › studio",
};

type DriverFields = Pick<TopBarState, "showDriverChip" | "driverName" | "model" | "modelVersion">;
type RevealFields = Pick<TopBarState, "revealLabel" | "revealColor" | "revealBg">;

function driverFields(
  pane: AppPane,
  snapshot: PaneView | undefined,
  page: Page | null,
): DriverFields {
  const driver = paneDriverOf(pane, snapshot) || "";
  const label = driverLabel(driver, snapshot?.cliVersions ?? null, snapshot?.driverVersion ?? {});
  const version = label.slice(driver.toLowerCase().length).trim();
  return {
    showDriverChip: !page && !!driver,
    driverName: chipLabel(driver, label),
    model: driver || "—",
    modelVersion: /^auto\b/.test(version)
      ? `Auto — chosen by ${driver}, which does not report the model`
      : version || "default",
  };
}

function workspaceLabel(pane: AppPane, snapshot: PaneView | undefined): string {
  if (pane.unbound) return "⌥ —";
  if (pane.runRoot) return "⌥ " + (snapshot?.workspacePath || "—").replace(/^\/Users\/[^/]+/, "~");
  if (pane.shape === "worktree") return "⌥ substrate/" + (pane.name || "main");
  return "⌥ " + (pane.ws || "sandbox");
}

function revealFields(open: ViewState, page: Page | null): RevealFields {
  const isEditor = open.view === "editor";
  const isLit = (metaBase(open) || isEditor) && !page;
  return {
    revealLabel: isEditor ? "⌘⇧E pane" : metaBase(open) ? "panes" : "meta",
    revealColor: isLit ? "#212327" : PLAIN,
    revealBg: isLit ? "#82a5c8" : "#3d434c",
  };
}

export function topBarView(
  state: AppState,
  pane: AppPane,
  snapshot: PaneView | undefined,
): TopBarState {
  const page = pageOf(state.vs);
  const dot = snapshot ? DOT[snapshot.connection] : NO_CONNECTION;
  return {
    dotBg: dot,
    dot,
    crumb: paneTitle(state, pane) + (page ? PAGE_CRUMB[page] : ""),
    editing: pane.editing,
    nameVal: pane.nameVal,
    showChips: !page,
    ...driverFields(pane, snapshot, page),
    modelCardOpen: state.ddFor === pane.id,
    ...controlFields(snapshot),
    wsLabel: workspaceLabel(pane, snapshot),
    wsCardOpen: state.wsFor === pane.id,
    ...workspaceCard({
      unbound: pane.unbound,
      ws: pane.ws || "",
      shape: pane.shape || "",
      name: pane.name,
      workspacePath: snapshot?.workspacePath ?? null,
    }),
    escHint: page ? "esc — back" : "",
    recordsColor: page === Surface.Records ? LIT : PLAIN,
    studioColor: page === Surface.Studio ? LIT : PLAIN,
    ...revealFields(state.vs, page),
  };
}

function controlFields(
  snapshot: PaneView | undefined,
): Pick<TopBarState, "guidance" | "length" | "tone"> {
  return {
    guidance: snapshot?.bundleSlug || "auto",
    length: snapshot?.length || LENGTH_DEFAULT,
    tone: snapshot?.tone || TONE_DEFAULT,
  };
}
