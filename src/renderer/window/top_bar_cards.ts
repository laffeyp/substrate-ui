// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The top bar's model card and workspace card: at most one is open, for one pane, and each opening
// and closing is recorded with its cause.

import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { Signal, TopBarCardSetCard, TopBarCardSetCause } from "../vocabulary/signals.gen";
import type { AppHost, AppState } from "./app_state";

type OpenCards = Pick<AppState, "ddFor" | "wsFor">;

const NONE_OPEN: OpenCards = { ddFor: null, wsFor: null };

export class TopBarCards {
  private readonly host: AppHost;

  constructor(host: AppHost) {
    this.host = host;
  }

  toggleModel(paneId: number): void {
    const opened = this.host.state.ddFor === paneId ? null : paneId;
    this.note({ ddFor: opened, wsFor: null }, TopBarCardSetCause.CLICK);
    this.host.setState((state) => ({
      ddFor: state.ddFor === paneId ? null : paneId,
      wsFor: null,
    }));
  }

  toggleWorkspace(paneId: number): void {
    const opened = this.host.state.wsFor === paneId ? null : paneId;
    this.note({ ddFor: null, wsFor: opened }, TopBarCardSetCause.CLICK);
    this.host.setState((state) => ({
      wsFor: state.wsFor === paneId ? null : paneId,
      ddFor: null,
    }));
  }

  close(cause: TopBarCardSetCause): void {
    this.note(NONE_OPEN, cause);
    this.host.setState({ ddFor: null, wsFor: null });
  }

  closeFromOutside(pressed: EventTarget | null): void {
    if (!this.isOpen()) return;
    if (pressed instanceof Element && pressed.closest("[data-dropdown-region]")) return;
    this.close(TopBarCardSetCause.OUTSIDE);
  }

  isOpen(): boolean {
    const { state } = this.host;
    return !!(state.ddFor || state.wsFor);
  }

  noteModelPicked(): void {
    this.note({ ddFor: null, wsFor: this.host.state.wsFor }, TopBarCardSetCause.PICKED);
  }

  private note(next: OpenCards, cause: TopBarCardSetCause): void {
    const { state } = this.host;
    const cards = [
      { card: TopBarCardSetCard.MODEL, was: state.ddFor, now: next.ddFor },
      { card: TopBarCardSetCard.WORKSPACE, was: state.wsFor, now: next.wsFor },
    ].filter(({ was, now }) => was !== now);
    const isOpening = cards.some(({ now }) => now !== null);
    for (const { card, was, now } of cards) {
      const isReplaced = isOpening && now === null && cause === TopBarCardSetCause.CLICK;
      if (was !== null)
        emitSignal(
          Signal.TOP_BAR_CARD_SET,
          { card, open: false, cause: isReplaced ? TopBarCardSetCause.OTHER_CARD : cause },
          { pane_id: was },
        );
      if (now !== null)
        emitSignal(Signal.TOP_BAR_CARD_SET, { card, open: true, cause }, { pane_id: now });
    }
  }
}
