// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What changes the window's open view, and the cause each change is recorded under. A change names
// its cause first; after the commit App asks for it to be written, and it is forgotten.

import { toggleMetaPane } from "../editor/editor_layout";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { EditorKeyRefusedReason, Signal, ViewChangedCause } from "../vocabulary/signals.gen";
import { paneOf, showsPicker, snapshotOf, type AppHost, type AppState } from "./app_state";
import {
  closePage,
  metaBase,
  show,
  Surface,
  toggleEditor,
  toggleMeta,
  togglePage,
  type Base,
  type Page,
} from "./open_view";
import { paneRegistry } from "./pane_registry";

export class ViewChanges {
  private readonly host: AppHost;
  private cause: ViewChangedCause | null = null;

  constructor(host: AppHost) {
    this.host = host;
  }

  causedBy(cause: ViewChangedCause): void {
    this.cause = cause;
  }

  show(base: Base, cause: ViewChangedCause): void {
    this.cause = cause;
    this.host.setState({ vs: show(base) });
  }

  toggleMeta(cause: ViewChangedCause): void {
    const { state } = this.host;
    if (state.vs.view === "editor") {
      toggleMetaPane(state.focused);
      return;
    }
    if (!metaBase(state.vs) && showsPicker(state, state.focused)) return;
    this.switchMeta(cause);
  }

  toggleMetaFromTopBar(): void {
    const { state } = this.host;
    if (state.vs.view === "editor") {
      this.show("panes", ViewChangedCause.BUTTON);
      return;
    }
    if (!metaBase(state.vs) && paneOf(state, state.focused)?.unbound) return;
    this.switchMeta(ViewChangedCause.BUTTON);
  }

  toggleEditor(cause: ViewChangedCause, key: string): void {
    const { state } = this.host;
    if (state.vs.view !== "editor" && !snapshotOf(state, state.focused)?.sessionId) {
      emitSignal(
        Signal.EDITOR_KEY_REFUSED,
        { key, reason: EditorKeyRefusedReason.NO_SESSION },
        { pane_id: state.focused },
      );
      return;
    }
    this.cause = cause;
    this.host.setState((current) => ({ vs: toggleEditor(current.vs) }));
  }

  togglePage(page: Page, cause: ViewChangedCause): void {
    this.cause = cause;
    this.host.setState((current) => ({ vs: togglePage(current.vs, page) }));
    if (page !== Surface.Records) return;
    const registry = paneRegistry();
    registry?.loadLiveSessions().catch(() => undefined);
    registry?.loadRecentWorkspaces().catch(() => undefined);
  }

  closePage(cause: ViewChangedCause): void {
    this.cause = cause;
    this.host.setState((current) => ({ vs: closePage(current.vs) }));
  }

  noteChange(before: AppState, now: AppState): void {
    const cause = this.cause;
    this.cause = null;
    if (!cause || before.vs.view === now.vs.view) return;
    emitSignal(Signal.VIEW_CHANGED, { from: before.vs.view, to: now.vs.view, cause });
  }

  private switchMeta(cause: ViewChangedCause): void {
    this.cause = cause;
    this.host.setState((current) => ({ vs: toggleMeta(current.vs) }));
  }
}
