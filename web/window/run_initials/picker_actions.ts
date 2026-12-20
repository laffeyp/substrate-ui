// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What a pick in a pane's picker does: arms a folder, goes from line to line and back, and, once
// the tone is picked, binds the pane and hands its folder and settings to the controller.

import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import {
  PaneBoundHow,
  PaneDrawnPickerLine,
  PickerFolderArmedSource,
  PickerFolderDisarmedCause,
  PickerLineEnteredCause,
  PickerLineEnteredLine,
  Signal,
} from "../../vocabulary/signals.gen";
import { paneOf, patchPane, type AppHost, type Armed } from "../app_state";
import { paneRegistry } from "../pane_registry";
import type { PaneSignals } from "../pane_signals";
import {
  GUIDANCE_OPTIONS,
  LENGTH_DEFAULT_AT,
  TONE_DEFAULT_AT,
  type GuidanceOption,
  type ValueOption,
} from "./control_lines";
import { paneShape, SHARED_SANDBOX } from "./workspace_rows";

const DRAWN_LINE: Record<PickerLineEnteredLine, PaneDrawnPickerLine> = {
  [PickerLineEnteredLine.MODEL]: PaneDrawnPickerLine.MODEL,
  [PickerLineEnteredLine.GUIDANCE]: PaneDrawnPickerLine.GUIDANCE,
  [PickerLineEnteredLine.LENGTH]: PaneDrawnPickerLine.LENGTH,
  [PickerLineEnteredLine.TONE]: PaneDrawnPickerLine.TONE,
};

function noteDisarmed(paneId: number, cause: PickerFolderDisarmedCause): void {
  emitSignal(Signal.PICKER_FOLDER_DISARMED, { pane_id: paneId, cause }, { pane_id: paneId });
}

function noteLine(
  paneId: number,
  line: PickerLineEnteredLine,
  cause: PickerLineEnteredCause,
): void {
  emitSignal(Signal.PICKER_LINE_ENTERED, { pane_id: paneId, line, cause }, { pane_id: paneId });
}

export class PickerActions {
  private readonly host: AppHost;
  private readonly paneSignals: PaneSignals;

  constructor(host: AppHost, paneSignals: PaneSignals) {
    this.host = host;
    this.paneSignals = paneSignals;
  }

  arm(paneId: number, folder: Armed, source = PickerFolderArmedSource.ROW): void {
    emitSignal(
      Signal.PICKER_FOLDER_ARMED,
      { pane_id: paneId, workspace: folder.ws || null, is_default: folder.isDefault, source },
      { pane_id: paneId },
    );
    patchPane(this.host, paneId, {
      armed: folder,
      pickerHalf: PaneDrawnPickerLine.MODEL,
      modelSelIdx: null,
    });
  }

  async chooseFolder(paneId: number): Promise<void> {
    const native = (window as unknown as { native?: { pickFolder?: () => Promise<string | null> } })
      .native;
    if (!native?.pickFolder) {
      document.querySelector<HTMLElement>(`[data-ws-input="${paneId}"]`)?.focus();
      return;
    }
    const path = await native.pickFolder().catch(() => null);
    if (!path) return;
    await paneRegistry()
      ?.addWorkspace(path)
      .catch(() => undefined);
    this.arm(paneId, { ws: path, isDefault: false }, PickerFolderArmedSource.DIALOG);
  }

  disarm(paneId: number, cause: PickerFolderDisarmedCause): void {
    noteDisarmed(paneId, cause);
    patchPane(this.host, paneId, {
      armed: null,
      pickerHalf: PaneDrawnPickerLine.WS,
      modelSelIdx: null,
    });
  }

  typePath(paneId: number, typed: string): void {
    if (paneOf(this.host.state, paneId)?.armed)
      noteDisarmed(paneId, PickerFolderDisarmedCause.TYPED);
    patchPane(this.host, paneId, {
      wsQ: typed,
      wsSelIdx: 0,
      armed: null,
      pickerHalf: PaneDrawnPickerLine.WS,
      modelSelIdx: null,
    });
  }

  enterGuidance(paneId: number): void {
    noteLine(paneId, PickerLineEnteredLine.GUIDANCE, PickerLineEnteredCause.PICKED);
    this.host.setState((state) => ({
      panes: state.panes.map((pane) => {
        if (pane.id !== paneId) return pane;
        const level = pane.guidance ?? null;
        const at = GUIDANCE_OPTIONS.findIndex((option) => option.level === level);
        return {
          ...pane,
          pickerHalf: PaneDrawnPickerLine.GUIDANCE,
          guidanceSel: Math.max(0, at),
        };
      }),
    }));
  }

  pickGuidance(paneId: number, option: GuidanceOption): void {
    if (!this.isOpen(paneId, PaneDrawnPickerLine.GUIDANCE)) return;
    noteLine(paneId, PickerLineEnteredLine.LENGTH, PickerLineEnteredCause.PICKED);
    patchPane(this.host, paneId, {
      guidance: option.level,
      pickerHalf: PaneDrawnPickerLine.LENGTH,
      lengthSel: LENGTH_DEFAULT_AT,
    });
    paneRegistry()?.pickBundle(option.bundle);
  }

  pickLength(paneId: number, option: ValueOption): void {
    if (!this.isOpen(paneId, PaneDrawnPickerLine.LENGTH)) return;
    noteLine(paneId, PickerLineEnteredLine.TONE, PickerLineEnteredCause.PICKED);
    patchPane(this.host, paneId, {
      length: option.value,
      pickerHalf: PaneDrawnPickerLine.TONE,
      toneSel: TONE_DEFAULT_AT,
    });
  }

  pickTone(paneId: number, option: ValueOption): void {
    const pane = paneOf(this.host.state, paneId);
    if (!pane?.armed || pane.pickerHalf !== PaneDrawnPickerLine.TONE) return;
    patchPane(this.host, paneId, { tone: option.value });
    paneRegistry()?.pickControls(pane.length || null, option.value);
    this.commit(paneId, pane.armed);
  }

  goBack(paneId: number, line: PickerLineEnteredLine): void {
    noteLine(paneId, line, PickerLineEnteredCause.BACK);
    patchPane(this.host, paneId, { pickerHalf: DRAWN_LINE[line] });
  }

  private isOpen(paneId: number, line: PaneDrawnPickerLine): boolean {
    const pane = paneOf(this.host.state, paneId);
    return !!pane?.armed && pane.pickerHalf === line;
  }

  private commit(paneId: number, folder: Armed): void {
    emitSignal(
      Signal.PICKER_COMMITTED,
      { pane_id: paneId, workspace: folder.ws || null, is_default: folder.isDefault },
      { pane_id: paneId },
    );
    this.paneSignals.boundBy(paneId, PaneBoundHow.PICKER);
    const registry = paneRegistry();
    registry?.pickWorkspace(folder.isDefault ? null : folder.ws);
    if (!folder.isDefault && folder.ws !== SHARED_SANDBOX) void registry?.addWorkspace(folder.ws);
    this.bind(paneId, folder);
  }

  private bind(paneId: number, folder: Armed): void {
    this.host.setState((state) => {
      if (!paneOf(state, paneId)?.unbound) return null;
      const bound = {
        unbound: false,
        ws: folder.isDefault ? "" : folder.ws,
        shape: paneShape(folder.ws, folder.isDefault),
      };
      return {
        panes: state.panes.map((pane) => (pane.id === paneId ? { ...pane, ...bound } : pane)),
      };
    });
  }
}
