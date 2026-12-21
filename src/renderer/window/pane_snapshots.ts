// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Takes the snapshots the boot script mirrors (src/renderer/app/state/shell.ts) into the window's
// state, when something the window draws has changed. For the focused pane it also opens the
// language lens when /language asks for it, and keeps the session's id in the window's address.

import { appInputs, sameAppInputs, type AppInputs } from "../app/derive/app_inputs";
import { shell } from "../app/state/shell";
import type { PaneView } from "../controller";
import { GraphMode, selectSeq, setMode } from "../views/meta_state";
import { SeqSelectedHow, ViewChangedCause } from "../vocabulary/signals.gen";
import type { AppHost } from "./app_state";
import { show } from "./open_view";
import type { ViewChanges } from "./view_changes";

function openLanguageLens(paneId: number, snapshot: PaneView): void {
  setMode(GraphMode.Language, paneId, snapshot.sessionId);
  const last = snapshot.language?.shifts.at(-1);
  if (last) selectSeq(last.source_seq, paneId, SeqSelectedHow.LANGUAGE_OPEN);
}

function nameSessionInAddress(sessionId: string | null): void {
  const address = new URL(window.location.href);
  if (sessionId) address.searchParams.set("session", sessionId);
  else address.searchParams.delete("session");
  window.history.replaceState({}, "", address.toString());
}

export class PaneSnapshots {
  private readonly host: AppHost;
  private readonly viewChanges: ViewChanges;
  private lastInputs: AppInputs | null = null;
  private readonly languageTicks = new Map<number, number>();
  private readonly addressed = new Map<number, string | null>();

  constructor(host: AppHost, viewChanges: ViewChanges) {
    this.host = host;
    this.viewChanges = viewChanges;
  }

  apply(): void {
    const { snapshots, changedPane } = shell.getSnapshot();
    if (changedPane === null) return;
    const { focused, panes } = this.host.state;
    const inputs = appInputs(snapshots, focused, panes);
    if (this.lastInputs && sameAppInputs(this.lastInputs, inputs)) return;
    this.lastInputs = inputs;
    const snapshot = snapshots[changedPane];
    const isFocused = changedPane === focused;
    const asksLanguage = this.takeLanguageTick(changedPane, snapshot) && isFocused;
    const controllerSnapshots = { ...snapshots };
    if (asksLanguage) {
      openLanguageLens(changedPane, snapshot);
      this.viewChanges.causedBy(ViewChangedCause.LANGUAGE);
      this.host.setState({ controllerSnapshots, vs: show("meta") });
    } else this.host.setState({ controllerSnapshots });
    if (isFocused) this.address(changedPane, snapshot.sessionId);
  }

  private takeLanguageTick(paneId: number, snapshot: PaneView): boolean {
    const tick = snapshot.languageOpenTick ?? 0;
    const isNew = tick > (this.languageTicks.get(paneId) ?? 0);
    this.languageTicks.set(paneId, tick);
    return isNew;
  }

  private address(paneId: number, sessionId: string | null): void {
    if (sessionId === (this.addressed.get(paneId) ?? null)) return;
    this.addressed.set(paneId, sessionId);
    nameSessionInAddress(sessionId);
  }
}
