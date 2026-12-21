// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The trace's record of the panes: which opened, closed, took a session or the focus, and what each
// one draws. What opens, binds or focuses a pane names the cause first; the record is written after
// the commit, from the state before it and the state after.

import { paneDriverOf } from "../app/derive/app_inputs";
import type { PickerView } from "../app/state/picker";
import type { PaneView } from "../controller";
import { dropEditor } from "../editor/editor_pane_state";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { liveActivity, type Activity } from "../views/session_bar_line";
import {
  PaneBoundBinding,
  PaneBoundHow,
  PaneDrawnConnection,
  PaneDrawnState,
  PaneDrawnTurnState,
  PaneFocusedCause,
  PaneOpenedCause,
  Signal,
  type SignalPayloads,
} from "../vocabulary/signals.gen";
import { showsBinding, snapshotOf, type AppPane, type AppState } from "./app_state";

type PaneDrawn = SignalPayloads[Signal.PANE_DRAWN];

const TURN_OF_ACTIVITY: Record<Activity["kind"], PaneDrawnTurnState> = {
  live: PaneDrawnTurnState.RUNNING,
  failed: PaneDrawnTurnState.FAILED,
  recap: PaneDrawnTurnState.PARKED,
};

function drawnTurn(snapshot: PaneView | undefined): PaneDrawnTurnState {
  const activity = liveActivity(snapshot);
  if (!activity) return PaneDrawnTurnState.IDLE;
  const turn = TURN_OF_ACTIVITY[activity.kind];
  return turn === PaneDrawnTurnState.PARKED && snapshot?.endedReason
    ? PaneDrawnTurnState.ENDED
    : turn;
}

function drawnSession(pane: AppPane, snapshot: PaneView | undefined): PaneDrawn {
  return {
    pane_id: pane.id,
    state: pane.runRoot ? PaneDrawnState.RECORD : PaneDrawnState.SESSION,
    connection: snapshot?.connection ?? PaneDrawnConnection.IDLE,
    turn_state: drawnTurn(snapshot),
    driver_shown: paneDriverOf(pane, snapshot),
    named: !!snapshot?.sessionName,
    ...(snapshot?.sessionId ? { session_id: snapshot.sessionId } : {}),
  };
}

function drawnPicker(
  pane: AppPane,
  snapshot: PaneView | undefined,
  view: PickerView | undefined,
): PaneDrawn {
  return {
    pane_id: pane.id,
    state: PaneDrawnState.PICKER,
    picker_line: pane.pickerHalf,
    armed: !!pane.armed,
    folder_rows: view ? view.wsRows.length : 0,
    model_rows: view ? view.modelRows.length : 0,
    driver_shown: paneDriverOf(pane, snapshot),
  };
}

export class PaneSignals {
  private focusCause: PaneFocusedCause | null = null;
  private readonly boundHow = new Map<number, PaneBoundHow>();
  private readonly openedAtStart = new Set<number>();
  private readonly lastDrawn = new Map<number, string>();

  boundBy(paneId: number, how: PaneBoundHow): void {
    this.boundHow.set(paneId, how);
  }

  focusedBy(cause: PaneFocusedCause): void {
    this.focusCause = cause;
  }

  opensAtStart(paneId: number): void {
    this.openedAtStart.add(paneId);
  }

  noteStart(panes: readonly AppPane[]): void {
    for (const pane of panes) {
      if (pane.id === 1) continue;
      emitSignal(
        Signal.PANE_OPENED,
        { pane_id: pane.id, cause: PaneOpenedCause.START },
        { pane_id: pane.id },
      );
    }
  }

  noteChanges(before: AppState, now: AppState): void {
    const beforeIds = new Set(before.panes.map((pane) => pane.id));
    const nowIds = new Set(now.panes.map((pane) => pane.id));
    for (const pane of before.panes) if (!nowIds.has(pane.id)) this.noteClosed(pane, before);
    for (const pane of now.panes) {
      const earlier = before.panes.find((other) => other.id === pane.id);
      if (!earlier) this.noteOpened(pane);
      const wasBound = !!earlier && showsBinding(earlier, before.controllerSnapshots);
      if (!wasBound && showsBinding(pane, now.controllerSnapshots)) this.noteBound(pane, now);
    }
    this.noteFocus(before, now, beforeIds, nowIds);
    this.focusCause = null;
  }

  noteDrawn(state: AppState, pickerViews: Readonly<Record<number, PickerView>>): void {
    for (const pane of state.panes) {
      const snapshot = snapshotOf(state, pane.id);
      const drawn = showsBinding(pane, state.controllerSnapshots)
        ? drawnSession(pane, snapshot)
        : drawnPicker(pane, snapshot, pickerViews[pane.id]);
      const key = JSON.stringify(drawn);
      if (this.lastDrawn.get(pane.id) === key) continue;
      this.lastDrawn.set(pane.id, key);
      emitSignal(Signal.PANE_DRAWN, drawn, { pane_id: pane.id });
    }
    const shown = new Set(state.panes.map((pane) => pane.id));
    for (const paneId of [...this.lastDrawn.keys()])
      if (!shown.has(paneId)) this.lastDrawn.delete(paneId);
  }

  private noteClosed(pane: AppPane, before: AppState): void {
    emitSignal(
      Signal.PANE_CLOSED,
      { pane_id: pane.id, had_session: showsBinding(pane, before.controllerSnapshots) },
      { pane_id: pane.id },
    );
    dropEditor(pane.id);
    this.boundHow.delete(pane.id);
  }

  private noteOpened(pane: AppPane): void {
    const cause = this.openedAtStart.delete(pane.id)
      ? PaneOpenedCause.START
      : pane.runRoot
        ? PaneOpenedCause.RUN
        : pane.childSid
          ? PaneOpenedCause.DELEGATE
          : PaneOpenedCause.SPLIT;
    emitSignal(Signal.PANE_OPENED, { pane_id: pane.id, cause }, { pane_id: pane.id });
  }

  private noteBound(pane: AppPane, now: AppState): void {
    const named = this.boundHow.get(pane.id);
    this.boundHow.delete(pane.id);
    const how = pane.runRoot
      ? PaneBoundHow.RUN
      : pane.childSid
        ? PaneBoundHow.CHILD
        : (named ?? PaneBoundHow.DIRECT);
    const sessionId = pane.childSid || snapshotOf(now, pane.id)?.sessionId;
    emitSignal(
      Signal.PANE_BOUND,
      {
        pane_id: pane.id,
        binding: pane.runRoot ? PaneBoundBinding.RECORD : PaneBoundBinding.SESSION,
        how,
        ...(sessionId ? { session_id: sessionId } : {}),
      },
      { pane_id: pane.id },
    );
  }

  private noteFocus(
    before: AppState,
    now: AppState,
    beforeIds: ReadonlySet<number>,
    nowIds: ReadonlySet<number>,
  ): void {
    if (now.focused === before.focused) return;
    const cause = !beforeIds.has(now.focused)
      ? PaneFocusedCause.SPLIT
      : !nowIds.has(before.focused)
        ? PaneFocusedCause.CLOSE
        : this.focusCause;
    if (cause)
      emitSignal(Signal.PANE_FOCUSED, { pane_id: now.focused, cause }, { pane_id: now.focused });
  }
}
