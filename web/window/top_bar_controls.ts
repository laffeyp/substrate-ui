// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the top bar's controls do to the focused pane: rename it, open its cards, open a page, go to
// the meta view and back. App gives the bar the actions of the pane that has the focus.

import { ViewChangedCause } from "../vocabulary/signals.gen";
import { paneTitle, patchPane, type AppHost, type AppPane } from "./app_state";
import { Surface } from "./open_view";
import { controllerOf } from "./pane_registry";
import { setTopBarActions, type TopBarActions } from "./top_bar";
import type { TopBarCards } from "./top_bar_cards";
import type { ViewChanges } from "./view_changes";

export class TopBarControls {
  private readonly host: AppHost;
  private readonly cards: TopBarCards;
  private readonly viewChanges: ViewChanges;
  private takeBack: (() => void) | null = null;

  constructor(host: AppHost, cards: TopBarCards, viewChanges: ViewChanges) {
    this.host = host;
    this.cards = cards;
    this.viewChanges = viewChanges;
  }

  actOn(pane: AppPane): void {
    this.release();
    this.takeBack = setTopBarActions(this.actionsOf(pane));
  }

  release(): void {
    this.takeBack?.();
  }

  private actionsOf(pane: AppPane): TopBarActions {
    return {
      startEdit: () =>
        patchPane(this.host, pane.id, {
          editing: true,
          nameVal: paneTitle(this.host.state, pane),
        }),
      finishEdit: (name) => this.rename(name),
      toggleModelCard: () => this.cards.toggleModel(pane.id),
      toggleWsCard: () => this.cards.toggleWorkspace(pane.id),
      openRecords: () => this.viewChanges.togglePage(Surface.Records, ViewChangedCause.BUTTON),
      openStudio: () => this.viewChanges.togglePage(Surface.Studio, ViewChangedCause.BUTTON),
      toggleReveal: () => this.viewChanges.toggleMetaFromTopBar(),
    };
  }

  private rename(name: string | null): void {
    const { focused } = this.host.state;
    patchPane(this.host, focused, { editing: false });
    if (name) void controllerOf(focused)?.manifest.nameSession(name);
  }
}
