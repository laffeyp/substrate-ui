// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's React root. App holds the window's state and puts together the parts that change it;
// after each commit it has the trace's record written and fills the stores that the window's areas
// read. src/renderer/window/WindowAreas.tsx draws the areas.
import * as React from "react";
import { PanePicker } from "../window/run_initials/pane_picker";
import { flushSync } from "react-dom";
import { fontSize, loadSettings, settings } from "../surface/viewer_settings";
import { openEndSession } from "../window/dialog_state";
import { chrome } from "./state/chrome";
import type { PaneView, SessionRow } from "../controller";
import { editor as editorStore } from "../editor/editor_pane_state";
import { firstRun } from "../window/first_run";
import {
  focusedPane,
  newPaneFields,
  paneOf,
  paneTitle,
  patchPane,
  snapshotOf,
  type AppState,
} from "../window/app_state";
import { paneRegistry } from "../window/pane_registry";
import { EditorSignals } from "../window/editor_signals";
import { KeyActions } from "../window/key_actions";
import { PaneGrid } from "../window/pane_grid";
import { PaneSignals } from "../window/pane_signals";
import { PaneSnapshots } from "../window/pane_snapshots";
import { TopBarCards } from "../window/top_bar_cards";
import { TopBarControls } from "../window/top_bar_controls";
import { topBarView } from "../window/top_bar_view";
import { ViewChanges } from "../window/view_changes";
import { WindowCommands } from "../window/window_commands";
import { topBar } from "../window/top_bar";
import { setEndSessionOpener, setTitleOf } from "../surface/input/input_draft";
import { find, findQuery } from "../surface/find";
import { setOpenSession } from "../window/pages/records_page";
import { picker } from "./state/picker";
import { stream, type StreamState } from "./state/stream";
import { panes as panesStore } from "./state/panes";
import { meta } from "../views/meta_state";
import { streamIndexFor } from "../views/stream_index_view";
import { shell } from "./state/shell";
import { onCommand, type ShellMessage } from "../surface/menu_commands";
import { subscribeToolOutputMode } from "../display_settings/tool_output_mode";
import { closePage, editorBase, metaBase, pageOf, START } from "../window/open_view";
import { WindowAreas } from "../window/WindowAreas";
import { PaneBoundHow, ViewChangedCause } from "../vocabulary/signals.gen";

export const TWEAK_PROPS = {
  transcriptFontSize: {
    editor: "range",
    default: 13,
    min: 6.5,
    max: 19.5,
    step: 0.5,
    tsType: "number",
    section: "Type — default ±50%",
  },
  columns: {
    editor: "range",
    default: 1,
    min: 1,
    max: 4,
    step: 1,
    tsType: "number",
    section: "Test the splits (⌘D also works once clicked in)",
  },
  rows: {
    editor: "range",
    default: 1,
    min: 1,
    max: 2,
    step: 1,
    tsType: "number",
    section: "Test the splits (⌘D also works once clicked in)",
  },
  view: {
    editor: "enum",
    default: "revealed",
    options: ["terminal", "revealed"],
    tsType: "string",
    section: "Level",
  },
  firstRun: { editor: "boolean", default: false, tsType: "boolean", section: "Scenarios" },
  simulateRateLimit: { editor: "boolean", default: false, tsType: "boolean", section: "Scenarios" },
} as const;

export interface AppProps {
  transcriptFontSize?: number;
  columns?: number;
  rows?: number;
  view?: "terminal" | "revealed";
  firstRun?: boolean;
  simulateRateLimit?: boolean;
}

const DEFAULT_FONT_SIZE = TWEAK_PROPS.transcriptFontSize.default;

function streamOf(snapshot: PaneView | undefined): StreamState {
  return {
    envelopes: snapshot?.rawEnvelopes ?? [],
    envelopesVersion: snapshot?.envelopesVersion ?? 0,
    topology: snapshot?.topologyGraph ?? null,
    language: snapshot?.language ?? null,
  };
}

function matchesIn({ envelopes }: StreamState): number {
  const query = findQuery();
  return query ? streamIndexFor(envelopes).matches(query) : 0;
}

const isNewCount = (asked: number | undefined, before: number | undefined, now: number): boolean =>
  !!asked && asked !== before && asked !== now;

export class App extends React.Component<AppProps, AppState> {
  override state: AppState = {
    vs: START,
    panes: [newPaneFields(1)],
    focused: 1,
    cols: 1,
    rows: 1,
    colW: [1],
    rowW: [1],
    ddFor: null,
    wsFor: null,
    driverExpandedGroups: {},
    driverExpandedCli: null,
    driverExpandedFamily: null,
    pickerExpandedWs: {},
    pickerPagedByWs: {},
    controllerSnapshots: {},
    winW: window.innerWidth,
    metaSplit: meta.getSnapshot().split,
  };

  private readonly offs: (() => void)[] = [];
  private isCommitting = false;
  private readonly paneSignals = new PaneSignals();
  private readonly editorSignals = new EditorSignals();
  private readonly viewChanges = new ViewChanges(this);
  private readonly topBarCards = new TopBarCards(this);
  private readonly topBarControls = new TopBarControls(this, this.topBarCards, this.viewChanges);
  private readonly panePicker = new PanePicker(this, this.paneSignals, this.topBarCards);
  private readonly paneGrid = new PaneGrid(this, this.paneSignals, this.viewChanges);
  private readonly paneSnapshots = new PaneSnapshots(this, this.viewChanges);
  private readonly commands = new WindowCommands(this, {
    viewChanges: this.viewChanges,
    paneGrid: this.paneGrid,
    panePicker: this.panePicker,
  });
  private readonly keyActions = new KeyActions(this, {
    viewChanges: this.viewChanges,
    topBarCards: this.topBarCards,
    paneGrid: this.paneGrid,
    panePicker: this.panePicker,
    openPalette: () => this.commands.openPalette(),
  });

  override componentDidMount(): void {
    this.paneSignals.noteStart(this.state.panes);
    if (new URLSearchParams(window.location.search).get("session"))
      this.paneSignals.boundBy(1, PaneBoundHow.RESTORE);
    loadSettings();
    this.followStores();
    this.paneSnapshots.apply();
    this.publish();
    this.paneSignals.noteDrawn(this.state, picker.getSnapshot().views);
    this.takeRequests();
    this.listenToWindow();
  }

  private followStores(): void {
    this.offs.push(
      settings.subscribe(() => this.forceUpdate()),
      find.subscribe(() => this.forceUpdate()),
      editorStore.subscribe(() => {
        if (this.isCommitting) this.forceUpdate();
        else flushSync(() => this.forceUpdate());
      }),
      shell.subscribe(() => this.paneSnapshots.apply()),
      subscribeToolOutputMode(() => this.commands.tellMenu()),
    );
  }

  private takeRequests(): void {
    this.offs.push(
      meta.subscribe(() => this.setState({ metaSplit: meta.getSnapshot().split })),
      setTitleOf((paneId) => {
        const pane = paneOf(this.state, paneId);
        return pane ? paneTitle(this.state, pane) : "pane-" + paneId;
      }),
      setEndSessionOpener(openEndSession),
      setOpenSession((session) => this.openSession(session)),
      firstRun.subscribe(() => {
        const { picked } = firstRun.getSnapshot();
        if (picked) patchPane(this, 1, { driver: picked });
      }),
      onCommand((message) => this.takeFromMenu(message)),
    );
    const registry = paneRegistry();
    if (registry) this.offs.push(registry.onEvent((event) => this.paneGrid.openFor(event)));
  }

  private takeFromMenu(message: ShellMessage): void {
    if (typeof message === "string") this.commands.run(message);
    else if ("accelerator" in message) this.keyActions.pressMenuKey(message.accelerator);
    else if (!this.commands.writeSessionLine(message.commandId))
      this.keyActions.runCommand(message.commandId);
  }

  private listenToWindow(): void {
    this.listen(
      document,
      "mousedown",
      (event) => this.topBarCards.closeFromOutside(event.target),
      true,
    );
    this.listen(window, "keydown", (event) => this.keyActions.press(event as KeyboardEvent));
    this.listen(window, "mousemove", (event) => {
      const { movementX, movementY } = event as MouseEvent;
      this.paneGrid.drag(movementX, movementY);
    });
    this.listen(window, "mouseup", () => this.paneGrid.release());
    this.listen(window, "resize", () => this.setState({ winW: window.innerWidth }));
    this.listen(document, "focusin", () => this.commands.tellMenu());
    this.listen(document, "focusout", () => this.commands.tellMenu());
  }

  private openSession(session: SessionRow): void {
    const registry = paneRegistry();
    if (!registry || !session.sessionId) return;
    this.paneSignals.boundBy(this.state.focused, PaneBoundHow.ATTACH);
    this.viewChanges.causedBy(ViewChangedCause.RECORDS_OPEN);
    this.setState((state) => ({
      vs: closePage(state.vs),
      panes: state.panes.map((pane) =>
        pane.id === state.focused
          ? {
              ...pane,
              unbound: false,
              ws: session.workspacePath || "",
              shape: session.workspaceShape || "flat",
              name: session.name || pane.name,
            }
          : pane,
      ),
    }));
    void registry.attachExisting(session.sessionId);
  }
  private listen(
    target: EventTarget,
    type: string,
    listener: (event: Event) => void,
    capture = false,
  ): void {
    target.addEventListener(type, listener, capture);
    this.offs.push(() => target.removeEventListener(type, listener, capture));
  }

  private publish(): void {
    const { state, props } = this;
    const pane = focusedPane(state);
    paneRegistry()?.setActive(pane.id);
    const snapshot = snapshotOf(state, pane.id);
    const views = this.panePicker.views();
    const record = streamOf(snapshot);
    const streamMatches = matchesIn(record);
    const grid = this.paneGrid.view(fontSize(props.transcriptFontSize ?? DEFAULT_FONT_SIZE));
    const bar = topBarView(state, pane, snapshot);
    picker.set({ views });
    find.set({ streamMatches });
    stream.set(record);
    panesStore.set({ view: grid });
    chrome.set({
      focusedPane: state.focused,
      unbound: pane.unbound,
      title: paneTitle(state, pane),
      surfaceOpen: !!pageOf(state.vs),
      editorOpen: state.vs.view === "editor",
      rateLimited: props.simulateRateLimit ?? false,
    });
    firstRun.set({ forced: props.firstRun ?? false });
    topBar.set(bar);
    this.topBarControls.actOn(pane);
    this.commands.tellMenu();
  }
  override componentDidUpdate(prevProps: AppProps, prevState: AppState): void {
    this.isCommitting = true;
    try {
      this.noteCommit(prevState);
      this.publish();
      this.paneSignals.noteDrawn(this.state, picker.getSnapshot().views);
      this.followProps(prevProps);
    } finally {
      this.isCommitting = false;
    }
  }

  private noteCommit(before: AppState): void {
    const { state } = this;
    this.paneSignals.noteChanges(before, state);
    this.viewChanges.noteChange(before, state);
    this.editorSignals.noteChange(before, state);
    if (editorBase(state.vs) && !snapshotOf(state, state.focused)?.sessionId)
      this.viewChanges.show("panes", ViewChangedCause.CLOSE);
    else if (state.vs.view === "editor") this.editorSignals.noteDrawn(state.focused);
  }

  private followProps(before: AppProps): void {
    const { state } = this;
    const { columns, rows, view } = this.props;
    if (
      isNewCount(columns, before.columns, state.cols) ||
      isNewCount(rows, before.rows, state.rows)
    )
      this.paneGrid.fill(columns || state.cols, rows || state.rows);
    const isMeta = view === "revealed";
    if (view && view !== before.view && isMeta !== metaBase(state.vs))
      this.viewChanges.show(isMeta ? "meta" : "panes", ViewChangedCause.TWEAK);
  }
  override componentWillUnmount(): void {
    for (const off of this.offs.splice(0)) off();
    this.topBarControls.release();
  }

  override render(): React.ReactElement {
    const { state } = this;
    const pane = focusedPane(state);
    const snapshot = snapshotOf(state, pane.id);
    return (
      <WindowAreas
        open={state.vs}
        paneId={pane.id}
        sessionId={snapshot?.sessionId ?? ""}
        workspace={snapshot?.workspacePath ?? (pane.ws || null)}
        shape={pane.shape || null}
        metaSplit={state.metaSplit}
        defaultFontSize={this.props.transcriptFontSize ?? DEFAULT_FONT_SIZE}
      />
    );
  }
}
