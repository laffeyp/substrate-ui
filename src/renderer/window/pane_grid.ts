// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's grid of panes: splitting one, closing one, focusing the nth in the order they are
// drawn, opening a pane beside its caller for each run or delegate a session starts, dragging a
// gutter, and the view the panes area draws. The arithmetic of the tracks is
// src/renderer/surface/tiling.ts.

import type { PanesView } from "../app/state/panes";
import type { PaneEvent } from "../controller";
import {
  closePane,
  dragCols,
  dragRows,
  gutterStops,
  MAX_PANES,
  screenOrder,
  splitPane,
  trackList,
  type Grid,
  type SplitDir,
} from "../surface/tiling";
import { PaneFocusedCause, ViewChangedCause } from "../vocabulary/signals.gen";
import {
  newPaneFields,
  showsBinding,
  type AppHost,
  type AppPane,
  type AppState,
} from "./app_state";
import { show } from "./open_view";
import { controllerOf, paneRegistry } from "./pane_registry";
import type { PaneSignals } from "./pane_signals";
import type { ViewChanges } from "./view_changes";

interface PaneOpening {
  caller: number;
  shown: AppPane | undefined;
  refusal: string;
  fields: Partial<AppPane>;
  attach: (paneId: number) => void;
}

type Press = { preventDefault(): void };

const REPLAYED_AFTER_SECONDS = 60;

const gridOf = ({ cols, rows, colW, rowW }: AppState): Grid => ({ cols, rows, colW, rowW });
const textOr = (value: unknown, missing: string): string =>
  typeof value === "string" && value ? value : missing;
const weightsOf = (count: number, weights: readonly number[]): number[] =>
  Array.from({ length: count }, (_, at) => weights[at] || 1);

function isReplayed(startedAt: unknown): boolean {
  return typeof startedAt === "number" && Date.now() / 1000 - startedAt > REPLAYED_AFTER_SECONDS;
}

export class PaneGrid {
  private readonly host: AppHost;
  private readonly paneSignals: PaneSignals;
  private readonly viewChanges: ViewChanges;
  private nextId = 2;
  private gutter: { axis: "col" | "row"; at: number } | null = null;

  constructor(host: AppHost, paneSignals: PaneSignals, viewChanges: ViewChanges) {
    this.host = host;
    this.paneSignals = paneSignals;
    this.viewChanges = viewChanges;
  }

  split(dir: SplitDir, fields?: Partial<AppPane>, onMade?: (paneId: number) => void): void {
    if (this.host.state.panes.length >= MAX_PANES) return;
    this.viewChanges.causedBy(ViewChangedCause.SPLIT);
    const fresh = { ...this.newPane(), ...fields };
    let madeId: number | null = null;
    this.host.setState(
      (state) => {
        const split = splitPane(gridOf(state), state.panes, state.focused, dir, fresh);
        if (!split) return null;
        madeId = split.made.id;
        return { ...split.grid, panes: split.panes, focused: split.made.id, vs: show("panes") };
      },
      () => {
        if (madeId === null) return;
        paneRegistry()?.setActive(madeId);
        onMade?.(madeId);
      },
    );
  }

  focusNth(number: number, then: (paneId: number) => void): void {
    const pane = screenOrder(this.host.state.panes)[number - 1];
    if (!pane) return;
    this.paneSignals.focusedBy(PaneFocusedCause.KEY);
    this.host.setState({ focused: pane.id }, () => then(pane.id));
  }

  close(paneId: number): void {
    if (this.host.state.panes.length <= 1) return;
    const controller = controllerOf(paneId);
    if (controller?.snapshot().sessionId)
      controller.attach.endSession("user_close").catch(() => undefined);
    paneRegistry()?.drop(paneId);
    this.host.setState((state) => {
      const closed = closePane(gridOf(state), state.panes, paneId);
      return closed ? { ...closed.grid, panes: closed.panes, focused: closed.focused } : null;
    });
  }

  fill(cols: number, rows: number): void {
    const { state } = this.host;
    const wanted = cols * rows;
    const panes = state.panes.slice(0, Math.max(1, wanted));
    while (panes.length < wanted) {
      const made = this.newPane();
      this.paneSignals.opensAtStart(made.id);
      panes.push(made);
    }
    this.host.setState({
      cols,
      rows,
      colW: weightsOf(cols, state.colW),
      rowW: weightsOf(rows, state.rowW),
      panes,
    });
  }

  openFor(event: PaneEvent): void {
    const { paneId, payload } = event;
    if (event.tag === "RUN_STARTED" && !isReplayed(payload.t)) this.openRun(paneId, payload);
    else if (event.tag === "RUN_FOCUS_REQUESTED") this.openRun(paneId, payload);
    else if (event.tag === "DELEGATE_CHILD_STARTED")
      this.openDelegate(paneId, textOr(payload.session_id, ""));
  }

  drag(movementX: number, movementY: number): void {
    if (!this.gutter) return;
    const { colW, rowW, winW } = this.host.state;
    const { axis, at } = this.gutter;
    if (axis === "col") this.host.setState({ colW: dragCols(colW, at, movementX, winW) });
    else this.host.setState({ rowW: dragRows(rowW, at, movementY) });
  }

  release(): void {
    this.gutter = null;
  }

  view(fontSize: number): PanesView {
    const { state } = this.host;
    const { panes, focused, colW, rowW, controllerSnapshots } = state;
    return {
      cols: trackList(colW),
      rows: trackList(rowW),
      fontSize,
      panes: panes.map((pane) => ({
        id: pane.id,
        gridCol: `${pane.col} / span ${pane.cw}`,
        gridRow: `${pane.row} / span ${pane.rh}`,
        opacity: panes.length > 1 && pane.id !== focused ? ".55" : "1",
        session: showsBinding(pane, controllerSnapshots),
        focus: () => {
          this.paneSignals.focusedBy(PaneFocusedCause.CLICK);
          this.host.setState({ focused: pane.id });
        },
      })),
      colGutters: gutterStops(colW).map((left, index) => ({
        left,
        grab: (press) => this.grab("col", index + 1, press),
      })),
      rowGutters: gutterStops(rowW).map((top, index) => ({
        top,
        grab: (press) => this.grab("row", index + 1, press),
      })),
    };
  }

  private grab(axis: "col" | "row", at: number, press?: Press): void {
    press?.preventDefault();
    this.gutter = { axis, at };
  }

  private newPane(): AppPane {
    const id = Math.max(this.nextId, ...this.host.state.panes.map((pane) => pane.id + 1));
    this.nextId = id + 1;
    const catalog = paneRegistry()?.spawn(id).catalog;
    catalog?.loadDriverRoster().catch(() => undefined);
    catalog?.loadBundleRoster().catch(() => undefined);
    catalog?.loadRecentWorkspaces().catch(() => undefined);
    return newPaneFields(id);
  }

  private openRun(caller: number, run: Record<string, unknown>): void {
    const runId = textOr(run.run_id, "");
    const topology = textOr(run.topology, "");
    for (const session of (run.sessions ?? []) as { record_root?: unknown }[]) {
      const root = textOr(session.record_root, "");
      if (!root) continue;
      this.openBeside({
        caller,
        shown: this.host.state.panes.find((pane) => pane.runRoot === root),
        refusal: `run ${runId}: eight panes are open; close one, then /run focus ${runId}`,
        fields: { name: `${topology} ${runId}`, runRoot: root },
        attach: (paneId) => {
          controllerOf(paneId)
            ?.attach.attachRun(root, topology || "run", runId)
            .catch(() => undefined);
        },
      });
    }
  }

  private openDelegate(caller: number, sessionId: string): void {
    if (!sessionId) return;
    this.openBeside({
      caller,
      shown: this.host.state.panes.find((pane) => pane.childSid === sessionId),
      refusal: `delegate child ${sessionId}: eight panes are open; close one to see it`,
      fields: { name: "delegate " + sessionId.slice(2, 10), childSid: sessionId },
      attach: (paneId) => {
        controllerOf(paneId)
          ?.attach.attachExisting(sessionId)
          .catch(() => undefined);
      },
    });
  }

  private openBeside({ caller, shown, refusal, fields, attach }: PaneOpening): void {
    if (shown) {
      this.paneSignals.focusedBy(PaneFocusedCause.OPEN);
      this.host.setState({ focused: shown.id });
      paneRegistry()?.setActive(shown.id);
      return;
    }
    if (this.host.state.panes.length >= MAX_PANES) {
      controllerOf(caller)?.port.appendNote(refusal, true);
      return;
    }
    this.paneSignals.focusedBy(PaneFocusedCause.OPEN);
    this.host.setState({ focused: caller }, () =>
      this.split("right", { unbound: false, ws: "", shape: "flat", ...fields }, attach),
    );
  }
}
