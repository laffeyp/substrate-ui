// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window (sprint 328; plan PLAN-2026-11-04-shell-to-react-r5.md, E4; F327, F344). App owns the
// panes, the focus, the open view and page, and the pane pickers' state, with the actions that
// change them; its `render` draws the window from the areas in web/app/. Moved from
// web/reveal_component.ts, the class dc-runtime evaluated from a string (F344) under `@ts-nocheck`
// (F327); this one is type-checked against the controllers' own types (web/controller/).
//
// The areas App does not draw from props read their stores (web/app/state/), which App writes after
// each render: the pickers' views, the stream's record, the panes view, the top bar and the chrome.
// Values the old class computed for template slots nothing reads any more (per-pane dots, the
// pane's sent lines, the legacy start lines, a driver menu flag) are not carried over.

/*
 * NOTE: There's been a lot of LLM based refactoring here and the app.tsx is still very long......
 * The rest of this web folder does look okay, Or at least better than before, but we need to
 * consider the organization again. Where's the entry point? Is this organized correctly according
 * to how a React project should actually be organized? This is a very well-known thing that has a
 * yes or no answer. Basically all react projects are pretty standard.
 */
import * as React from "react";
import { flushSync } from "react-dom";
import type { PaneRegistry } from "../controller/binding/pane_registry";
import type { RunController } from "../controller/run_controller";
import type { PaneView, SessionRow, WorkspaceRow } from "../controller";
import { toggleToolOutputMode } from "../display_settings/tool_output_mode";
import {
  GUIDANCE_LEVEL_BUNDLES,
  LENGTH_DEFAULT,
  LengthPosition,
  TONE_DEFAULT,
  TonePosition,
} from "../vocabulary/controls.gen";
import { buildLanguageLayout, type LanguageLayout } from "../views/language_view";
import { TranscriptView } from "../views/transcript/TranscriptView";
import { jumpToLive, pauseReveal } from "../views/transcript/text_reveal";
import { LOOK, transcriptVars } from "../surface/appearance/look";
import { transcriptTypeStyle } from "../surface/appearance/terminal_typography";
import { liveActivity } from "../views/session_bar_line";
import {
  fontSize,
  loadSettings,
  setRevealRate,
  setRevealRateThinking,
  settings,
  toggleThinkingOpen,
} from "../surface/viewer_settings";
import { closeDialog, dialogOpen, openEndSession, openSettings } from "../window/dialog_state";
import { chrome } from "./state/chrome";
import {
  editor as editorStore,
  editorFor,
  showEditorFor,
  dropEditor,
} from "../editor/editor_pane_state";
import { groupLayout } from "../editor/editor_groups";
import { firstRun } from "../window/first_run";
import { setTopBarActions, topBar, type TopBarActions, type TopBarState } from "../window/top_bar";
import { workspaceCard } from "../window/top_bar";
import {
  GUIDANCE_AUTO_META,
  GUIDANCE_META,
  LENGTH_META,
  TONE_META,
} from "../surface/control_notes";
import { setEndSessionOpener, setTitleOf } from "../surface/input/input_draft";
import { closeFind, find, findQuery, setFindScope, toggleFind } from "../surface/find";
import { recordsKey, setOpenSession } from "../window/pages/records_page";
import {
  lineStep,
  paneShape,
  SHARED_SANDBOX,
  tabFill,
  workspaceRows,
} from "../window/run_initials/workspace_rows";
import { treeKey, type TreeItem } from "../window/tree_keys";
import {
  chipLabel,
  driverLabel,
  modelRows,
  type ModelToggle,
} from "../window/run_initials/model_rows";
import {
  picker,
  type ChoiceRowView,
  type ModelRowView,
  type PickerView,
  type WsRowView,
} from "./state/picker";
import { stream, type StreamState } from "./state/stream";
import { panes as panesStore, type PanesView as PanesViewModel } from "./state/panes";
import { GraphMode, meta, selectSeq, setMode } from "../views/meta_state";
import {
  closePane,
  dragCols,
  dragRows,
  gutterStops,
  MAX_PANES,
  splitPane,
  trackList,
  type Cell,
  type SplitDir,
} from "../surface/tiling";
import { language, setLanguageLane } from "../views/language_view_state";
import { languageKey, selectedTurn } from "../views/language_keys";
import { ARROWS, windowKey, type KeyAction } from "../window/window_keys";
import { streamIndexFor } from "../views/stream_index_view";
import { appInputs, sameAppInputs, type AppInputs } from "./derive/app_inputs";
import { shell } from "./state/shell";
import { onCommand } from "../surface/menu_commands";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import {
  Surface,
  closePage,
  editorBase,
  metaBase,
  pageOf,
  show,
  START,
  toggleEditor,
  toggleMeta,
  togglePage,
  type Page,
  type ViewState,
} from "../window/open_view";
import { SessionBarLine } from "../views/SessionBarLine";
import { BackgroundTaskRows } from "../views/BackgroundTaskRows";
import { AssayPage } from "../window/pages/AssayPage";
import { EditorArea } from "../editor/EditorArea";
import {
  foldColumn,
  toggleDock,
  toggleFocus,
  toggleMetaPane,
  toggleSwap,
} from "../editor/editor_layout";
import { openSearch } from "../editor/WorkspaceSearch";
import { openQuick } from "../editor/QuickOpen";
import { addSelection } from "../editor/selection_chip";
import { requestSave, routeUndo } from "../editor/focused_group";
import { closeFile, closeFocusedGroup, splitGroup } from "../editor/tabs";
import { Dialogs } from "../window/Dialogs";
import { FindBar } from "../surface/FindBar";
import { FirstRun } from "../window/FirstRun";
import { Footer } from "../window/Footer";
import { InputBar } from "../surface/input/InputBar";
import { MetaView } from "../views/MetaView";
import { PanesView } from "../window/PanesView";
import { RecordsPage } from "../window/pages/RecordsPage";
import { StudioPage } from "../window/pages/StudioPage";
import { TopBar } from "../window/TopBar";
import { ContextMenu } from "../window/ContextMenu";
import { ErrorBoundary } from "../window/ErrorBoundary";
import { closeMenu, menuKey, menuOpen } from "../surface/context_menu";
import "../window/window.css";
import {
  Signal,
  EditorGroupClosedHow,
  EditorGroupOpenedHow,
  UndoRoutedDirection,
  UndoRoutedTo,
  EditorColumnFoldedCause,
  EditorDrawnBinding,
  EditorDrawnMode,
  EditorOpenedBinding,
  EditorDrawnDock,
  EditorDrawnLeftTab,
  EditorDrawnShowing,
  EditorKeyRefusedReason,
  SeqSelectedHow,
  ToolOutputModeSetCause,
  TopBarCardSetCard,
  TopBarCardSetCause,
  DialogClosedOutcome,
  ContextMenuClosedOutcome,
  KeyRoutedTarget,
  RecordOpenedHow,
  ViewChangedCause,
  PaneBoundBinding,
  PaneBoundHow,
  PaneDrawnConnection,
  PaneDrawnPickerLine,
  PaneDrawnState,
  PaneDrawnTurnState,
  PaneFocusedCause,
  PaneOpenedCause,
  PickerFolderArmedSource,
  PickerFolderDisarmedCause,
  PickerLineEnteredCause,
  PickerLineEnteredLine,
  WindowFaultedSource,
  type SignalPayloads,
} from "../vocabulary/signals.gen";
import type { Activity } from "../views/session_bar_line";

interface ChoiceOption {
  label: string;
  meta: string;
}
interface GuidanceOption extends ChoiceOption {
  level: string | null;
  bundle: string | null;
}
interface ValueOption extends ChoiceOption {
  value: string;
}
const GUIDANCE_OPTIONS: GuidanceOption[] = [
  { level: null, bundle: null, label: "auto", meta: GUIDANCE_AUTO_META },
  ...Object.entries(GUIDANCE_LEVEL_BUNDLES).map(([level, bundle]) => ({
    level,
    bundle,
    label: level,
    meta: GUIDANCE_META[level] || "",
  })),
];
const LENGTH_OPTIONS: ValueOption[] = Object.values(LengthPosition).map((v) => ({
  value: v,
  label: v,
  meta: LENGTH_META[v] || "",
}));
const TONE_OPTIONS: ValueOption[] = Object.values(TonePosition).map((v) => ({
  value: v,
  label: v,
  meta: TONE_META[v] || "",
}));
const LENGTH_DEFAULT_AT = LENGTH_OPTIONS.findIndex((opt) => opt.value === LENGTH_DEFAULT);
const TONE_DEFAULT_AT = TONE_OPTIONS.findIndex((opt) => opt.value === TONE_DEFAULT);

interface Armed {
  ws: string;
  isDefault: boolean;
}
type PickerHalf = PaneDrawnPickerLine;
type SelKey = "guidanceSel" | "lengthSel" | "toneSel";

export interface AppPane extends Cell {
  name: string;
  driver: string | null;
  unbound: boolean;
  editing: boolean;
  nameVal: string;
  wsQ: string;
  armed: Armed | null;
  pickerHalf: PickerHalf;
  wsSelIdx: number;
  modelSelIdx: number | null;
  guidanceSel?: number;
  lengthSel?: number;
  toneSel?: number;
  guidance?: string | null;
  length?: string;
  tone?: string;
  ws?: string;
  shape?: string;
  runRoot?: string;
  childSid?: string;
}

type Snapshots = Record<number, PaneView>;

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

interface AppState {
  vs: ViewState;
  panes: AppPane[];
  focused: number;
  cols: number;
  rows: number;
  colW: number[];
  rowW: number[];
  ddFor: number | null;
  wsFor: number | null;
  driverExpandedGroups: Record<string, boolean>;
  driverExpandedCli: string | null;
  driverExpandedFamily: string | null;
  pickerExpandedWs: Record<string, boolean>;
  pickerPagedByWs: Record<string, { rows: SessionRow[]; total: number }>;
  controllerSnapshots: Snapshots;
  winW: number;
  metaSplit: number;
}

const vmOf = (): PaneRegistry | undefined => (window as unknown as { __vm?: PaneRegistry }).__vm;
const ctlOf = (paneId: number): RunController | undefined => vmOf()?.get(paneId);

const newPaneFields = (id: number): AppPane => ({
  id,
  col: 1,
  row: 1,
  cw: 1,
  rh: 1,
  name: "pane-" + id,
  driver: null,
  unbound: true,
  editing: false,
  nameVal: "",
  wsQ: "",
  armed: null,
  pickerHalf: PaneDrawnPickerLine.WS,
  wsSelIdx: 0,
  modelSelIdx: null,
});

const showsBinding = (p: AppPane, snaps: Snapshots): boolean =>
  !p.unbound || !!snaps[p.id]?.sessionId;
const MODIFIER_KEYS = ["Meta", "Control", "Alt", "Shift"];
function drawnMode(mode: string | null): EditorDrawnMode {
  if (!mode) return EditorDrawnMode.NONE;
  if (mode.startsWith("visual")) return EditorDrawnMode.VISUAL;
  return mode === "insert"
    ? EditorDrawnMode.INSERT
    : mode === "replace"
      ? EditorDrawnMode.REPLACE
      : EditorDrawnMode.NORMAL;
}

const KEY_TARGET: Partial<Record<KeyAction["kind"], KeyRoutedTarget>> = {
  records: KeyRoutedTarget.RECORDS,
  picker: KeyRoutedTarget.PICKER,
  language: KeyRoutedTarget.LANGUAGE,
  "fold-editor": KeyRoutedTarget.EDITOR,
  "editor-split": KeyRoutedTarget.EDITOR,
  "editor-find": KeyRoutedTarget.EDITOR,
  "editor-search": KeyRoutedTarget.EDITOR,
  "tree-find": KeyRoutedTarget.EDITOR,
  "quick-open": KeyRoutedTarget.EDITOR,
  "add-selection": KeyRoutedTarget.EDITOR,
  "reveal-rate": KeyRoutedTarget.WINDOW,
  "reveal-flow": KeyRoutedTarget.WINDOW,
  "toggle-thinking": KeyRoutedTarget.WINDOW,
};
const REVEAL_RATE_STEP = 10;
const HALF_OF_LINE: Record<PickerLineEnteredLine, PaneDrawnPickerLine> = {
  [PickerLineEnteredLine.MODEL]: PaneDrawnPickerLine.MODEL,
  [PickerLineEnteredLine.GUIDANCE]: PaneDrawnPickerLine.GUIDANCE,
  [PickerLineEnteredLine.LENGTH]: PaneDrawnPickerLine.LENGTH,
  [PickerLineEnteredLine.TONE]: PaneDrawnPickerLine.TONE,
};
const TURN_OF_ACTIVITY: Record<Activity["kind"], PaneDrawnTurnState> = {
  live: PaneDrawnTurnState.RUNNING,
  failed: PaneDrawnTurnState.FAILED,
  recap: PaneDrawnTurnState.PARKED,
};

type Handler = (ev?: unknown) => void;
interface KeyEv {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  preventDefault(): void;
}
const stop = (ev: unknown) => {
  const e = ev as { stopPropagation?: () => void } | undefined;
  e?.stopPropagation?.();
};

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

  private nextId = 2;
  private offs: (() => void)[] = [];
  private langTicks: Record<number, number> = {};
  private urlSessions: Record<number, string | null> = {};
  private gut: { type: "col" | "row"; i: number } | null = null;
  private pickerViews: Record<number, PickerView> = {};
  private streamView: StreamState = {
    envelopes: [],
    envelopesVersion: 0,
    topology: null,
    language: null,
  };
  private panesView: PanesViewModel | null = null;
  private topBarVals: TopBarState | null = null;
  private topBarActs: Omit<TopBarActions, "finishEdit"> | null = null;
  private streamMatches = 0;
  private offTopBarActs: (() => void) | null = null;
  private focusCause: PaneFocusedCause | null = null;
  private viewCause: ViewChangedCause | null = null;
  private bindHow = new Map<number, PaneBoundHow>();
  private startPanes = new Set<number>();
  private lastDrawn = new Map<number, string>();
  private lastEditorDrawn: string | null = null;
  private lastAppInputs: AppInputs | null = null;

  private snap(paneId: number): PaneView | undefined {
    return this.state.controllerSnapshots[paneId];
  }
  private setPane(paneId: number, patch: Partial<AppPane>): void {
    this.setState((s) => ({
      panes: s.panes.map((x) => (x.id === paneId ? { ...x, ...patch } : x)),
    }));
  }

  private newPane(): AppPane {
    const id = Math.max(this.nextId, ...this.state.panes.map((p) => p.id + 1));
    this.nextId = id + 1;
    const ctl = vmOf()?.spawn(id);
    if (ctl) {
      ctl.catalog.loadDriverRoster().catch(() => undefined);
      ctl.catalog.loadBundleRoster().catch(() => undefined);
      ctl.catalog.loadRecentWorkspaces().catch(() => undefined);
    }
    return newPaneFields(id);
  }

  private bindPane(id: number, ws: string, isDefault = false): void {
    this.setState((s) => {
      const pane = s.panes.find((p) => p.id === id);
      if (!pane || !pane.unbound) return null;
      return {
        panes: s.panes.map((p) =>
          p.id === id
            ? { ...p, unbound: false, ws: isDefault ? "" : ws, shape: paneShape(ws, isDefault) }
            : p,
        ),
      };
    });
  }

  private armWorkspace(
    paneId: number,
    ws: string,
    isDefault: boolean,
    source: PickerFolderArmedSource = PickerFolderArmedSource.ROW,
  ): void {
    emitSignal(
      Signal.PICKER_FOLDER_ARMED,
      { pane_id: paneId, workspace: ws || null, is_default: isDefault, source },
      { pane_id: paneId },
    );
    this.setPane(paneId, {
      armed: { ws, isDefault },
      pickerHalf: PaneDrawnPickerLine.MODEL,
      modelSelIdx: null,
    });
  }
  private async pickFolder(paneId: number): Promise<void> {
    const native = (window as unknown as { native?: { pickFolder?: () => Promise<string | null> } })
      .native;
    if (!native?.pickFolder) {
      document.querySelector<HTMLElement>(`[data-ws-input="${paneId}"]`)?.focus();
      return;
    }
    const path = await native.pickFolder().catch(() => null);
    if (!path) return;
    await vmOf()
      ?.addWorkspace(path)
      .catch(() => undefined);
    this.armWorkspace(paneId, path, false, PickerFolderArmedSource.DIALOG);
  }
  private openKey(): void {
    const s = this.state;
    const fp = this.pane(s.focused);
    const fsnap = this.snap(s.focused);
    if (fp && fp.unbound && !(fsnap && fsnap.sessionId) && s.vs.view === "panes") {
      void this.pickFolder(fp.id);
      return;
    }
    const native = (
      window as unknown as { native?: { openRecordDialog?: () => Promise<string | null> } }
    ).native;
    if (!native?.openRecordDialog) return;
    void native
      .openRecordDialog()
      .then((path) => {
        if (path)
          vmOf()
            ?.get(1)
            ?.attach.attachRecordRoot(path, RecordOpenedHow.OPEN_RECORD)
            .catch(() => undefined);
      })
      .catch(() => undefined);
  }
  private disarmWorkspace(paneId: number, cause: PickerFolderDisarmedCause): void {
    emitSignal(Signal.PICKER_FOLDER_DISARMED, { pane_id: paneId, cause }, { pane_id: paneId });
    this.setPane(paneId, { armed: null, pickerHalf: PaneDrawnPickerLine.WS, modelSelIdx: null });
  }
  private enterGuidance(paneId: number): void {
    emitSignal(
      Signal.PICKER_LINE_ENTERED,
      {
        pane_id: paneId,
        line: PickerLineEnteredLine.GUIDANCE,
        cause: PickerLineEnteredCause.PICKED,
      },
      { pane_id: paneId },
    );
    this.setState((st) => ({
      panes: st.panes.map((x) => {
        if (x.id !== paneId) return x;
        const at = GUIDANCE_OPTIONS.findIndex((gd) => gd.level === (x.guidance ?? null));
        return { ...x, pickerHalf: PaneDrawnPickerLine.GUIDANCE, guidanceSel: at < 0 ? 0 : at };
      }),
    }));
  }
  private pane(paneId: number): AppPane | undefined {
    return this.state.panes.find((x) => x.id === paneId);
  }
  private pickGuidance(paneId: number, option: GuidanceOption): void {
    const pane = this.pane(paneId);
    if (!pane || !pane.armed || pane.pickerHalf !== PaneDrawnPickerLine.GUIDANCE) return;
    emitSignal(
      Signal.PICKER_LINE_ENTERED,
      { pane_id: paneId, line: PickerLineEnteredLine.LENGTH, cause: PickerLineEnteredCause.PICKED },
      { pane_id: paneId },
    );
    this.setPane(paneId, {
      guidance: option.level,
      pickerHalf: PaneDrawnPickerLine.LENGTH,
      lengthSel: LENGTH_DEFAULT_AT,
    });
    vmOf()?.pickBundle(option.bundle);
  }
  private pickLength(paneId: number, option: ValueOption): void {
    const pane = this.pane(paneId);
    if (!pane || !pane.armed || pane.pickerHalf !== PaneDrawnPickerLine.LENGTH) return;
    emitSignal(
      Signal.PICKER_LINE_ENTERED,
      { pane_id: paneId, line: PickerLineEnteredLine.TONE, cause: PickerLineEnteredCause.PICKED },
      { pane_id: paneId },
    );
    this.setPane(paneId, {
      length: option.value,
      pickerHalf: PaneDrawnPickerLine.TONE,
      toneSel: TONE_DEFAULT_AT,
    });
  }
  private pickTone(paneId: number, option: ValueOption): void {
    const pane = this.pane(paneId);
    if (!pane || !pane.armed || pane.pickerHalf !== PaneDrawnPickerLine.TONE) return;
    this.setPane(paneId, { tone: option.value });
    vmOf()?.pickControls(pane.length || null, option.value);
    this.commitPane(paneId, pane.armed);
  }
  private commitPane(paneId: number, armed: Armed): void {
    emitSignal(
      Signal.PICKER_COMMITTED,
      { pane_id: paneId, workspace: armed.ws || null, is_default: armed.isDefault },
      { pane_id: paneId },
    );
    this.bindHow.set(paneId, PaneBoundHow.PICKER);
    const vm = vmOf();
    if (armed.isDefault) {
      vm?.pickWorkspace(null);
      this.bindPane(paneId, "", true);
      return;
    }
    vm?.pickWorkspace(armed.ws);
    if (vm && armed.ws !== SHARED_SANDBOX) void vm.addWorkspace(armed.ws);
    this.bindPane(paneId, armed.ws);
  }

  private closePaneNow(paneId: number): void {
    if (this.state.panes.length <= 1) return;
    const vm = vmOf();
    const ctl = vm?.get(paneId);
    if (ctl && ctl.snapshot().sessionId) ctl.attach.endSession("user_close").catch(() => undefined);
    vm?.drop(paneId);
    this.setState((s) => {
      const out = closePane(
        { cols: s.cols, rows: s.rows, colW: s.colW, rowW: s.rowW },
        s.panes,
        paneId,
      );
      return out ? { ...out.grid, panes: out.panes, focused: out.focused } : null;
    });
  }

  private paneDriver(pane: AppPane): string | null {
    const snap = this.snap(pane.id);
    if (snap && snap.sessionId && snap.driver) return snap.driver;
    return pane.driver || null;
  }
  private driverLabelOf(driver: string | null, snap: PaneView | undefined): string {
    return driverLabel(driver, snap?.cliVersions ?? null, snap?.driverVersion ?? {});
  }

  private modelHalfRows(
    p: AppPane,
    fsnap: PaneView | undefined,
  ): (ModelRowView & {
    isGroup: boolean;
    expanded: boolean;
    expandable: boolean;
    current: boolean;
    notHeader: boolean;
  })[] {
    const s = this.state;
    const rows = modelRows({
      groups: fsnap?.driverGroups ?? [],
      roster: fsnap?.driverRoster ?? [],
      cliVersions: fsnap?.cliVersions ?? null,
      currentDriver: this.paneDriver(p),
      expandedGroups: s.driverExpandedGroups,
      expandedCli: s.driverExpandedCli,
      expandedFamily: s.driverExpandedFamily,
    });
    const pickDriverAndVersion = (cli: string, versionId: string | null) => {
      this.noteCards({ ddFor: null, wsFor: this.state.wsFor }, TopBarCardSetCause.PICKED);
      this.setState((st) => ({
        ddFor: null,
        driverExpandedCli: null,
        driverExpandedFamily: null,
        panes: st.panes.map((x) => (x.id === p.id ? { ...x, driver: cli } : x)),
      }));
      const vm = vmOf();
      if (vm) {
        vm.pickDriver(cli);
        vm.pickDriverVersion(cli, versionId);
      }
      if (p.armed) this.enterGuidance(p.id);
    };
    const toggle = (what: ModelToggle) => (ev?: unknown) => {
      stop(ev);
      if ("group" in what)
        this.setState((st) => ({
          driverExpandedGroups: {
            ...st.driverExpandedGroups,
            [what.group]: !st.driverExpandedGroups[what.group],
          },
        }));
      else if ("cli" in what)
        this.setState((st) => ({
          driverExpandedCli: st.driverExpandedCli === what.cli ? null : what.cli,
          driverExpandedFamily: null,
        }));
      else
        this.setState((st) => ({
          driverExpandedFamily: st.driverExpandedFamily === what.family ? null : what.family,
        }));
    };
    const noop = () => undefined;
    return rows.map((row) => {
      const pick = row.pick;
      return {
        label: row.label,
        indent: row.indent,
        lit: "0",
        cursor: "pointer",
        liveRow: true,
        greyRow: false,
        bg: "transparent",
        color: row.current ? "#e2e5e9" : "#b9bec5",
        notHeader: true,
        isGroup: row.isGroup,
        current: row.current,
        expanded: row.expanded,
        expandable: row.expandable,
        chevron: row.expandable ? (row.expanded ? "▾" : "◂") : " ",
        toggleExpand: row.toggle ? toggle(row.toggle) : noop,
        pick:
          "driver" in pick ? () => pickDriverAndVersion(pick.driver, pick.version) : toggle(pick),
      };
    });
  }
  private modelSelIdx(p: AppPane, picks: readonly { current: boolean }[]): number {
    if (typeof p.modelSelIdx === "number") return p.modelSelIdx;
    const i = picks.findIndex((opt) => opt.current);
    return i < 0 ? 0 : i;
  }

  private wsPickerRows(
    p: AppPane,
    recent: readonly WorkspaceRow[],
  ): (WsRowView & {
    kind: string;
    expandable: boolean;
    expandKey: string;
    sessions: (WsRowView["sessions"][number] & { row: SessionRow })[];
  })[] {
    if (!p.unbound) return [];
    const inheritFrom = this.state.panes.find((pp) => pp.id !== p.id && !pp.unbound && !!pp.ws);
    const { rows } = workspaceRows({
      recentWorkspaces: recent,
      inherit:
        inheritFrom && inheritFrom.ws ? { path: inheritFrom.ws, name: inheritFrom.name } : null,
      typed: p.wsQ,
      armed: p.armed,
      pickerHalf: p.pickerHalf,
      sel: p.wsSelIdx,
      expanded: this.state.pickerExpandedWs,
      paged: this.state.pickerPagedByWs,
    });
    const attach = (row: SessionRow) => {
      const vm = vmOf();
      if (!vm || !row.sessionId) return;
      this.bindHow.set(p.id, PaneBoundHow.ATTACH);
      this.setPane(p.id, {
        unbound: false,
        ws: row.workspacePath || "",
        shape: row.workspaceShape || "flat",
        name: row.name || p.name,
      });
      void vm.attachExisting(row.sessionId);
    };
    const toggle = (path: string) => {
      const was = !!this.state.pickerExpandedWs[path];
      this.setState((st) => ({ pickerExpandedWs: { ...st.pickerExpandedWs, [path]: !was } }));
      const vm = vmOf();
      if (!was && vm && !this.state.pickerPagedByWs[path]) {
        vm.loadSessionsByWorkspace(path, 0, 5)
          .then((r) => {
            this.setState((st) => ({
              pickerPagedByWs: { ...st.pickerPagedByWs, [path]: { rows: r.rows, total: r.total } },
            }));
          })
          .catch(() => undefined);
      }
    };
    return rows.map((row) => ({
      kind: row.kind,
      path: row.path,
      meta: row.meta,
      key: row.key,
      expanded: row.expanded,
      expandable: row.expandable,
      expandKey: row.expandKey,
      c: row.lit ? "#e2e5e9" : "#b9bec5",
      bg: row.lit ? "#2e3138" : "transparent",
      litAttr: row.lit ? "1" : "0",
      chevron: row.expandable ? (row.expanded ? "▾" : "▸") : " ",
      toggleExpand: row.expandable
        ? (ev?: unknown) => {
            stop(ev);
            toggle(row.expandKey);
          }
        : () => undefined,
      sessions: row.sessions.map((s) => ({
        row: s.row,
        name: s.name,
        driver: s.driver,
        statusLabel: s.statusLabel,
        dotColor: s.dotColor,
        sessionIdShort: s.idShort,
        pick: () => attach(s.row),
        bg: s.lit ? "#2e3138" : "transparent",
        litAttr: s.lit ? "1" : "0",
      })),
      pick: () => {
        if (row.kind === "choose") {
          void this.pickFolder(p.id);
          return;
        }
        this.armWorkspace(p.id, row.kind === "default" ? "" : row.path, row.kind === "default");
      },
    }));
  }

  private wsKey(paneId: number, ev: KeyEv): void {
    const p = this.pane(paneId);
    if (!p || !p.unbound) return;
    const fsnap = this.snap(this.state.focused);
    const opens = ev.key === "Enter" && (ev.shiftKey || ev.altKey);
    const reveal = (sel: string) =>
      setTimeout(() => {
        for (const el of Array.from(document.querySelectorAll(sel)))
          el.scrollIntoView({ block: "nearest" });
      }, 0);
    const lines: [
      PickerHalf,
      ChoiceOption[],
      SelKey,
      number,
      (o: ChoiceOption) => void,
      PickerLineEnteredLine,
    ][] = [
      [
        PaneDrawnPickerLine.GUIDANCE,
        GUIDANCE_OPTIONS,
        "guidanceSel",
        0,
        (opt) => this.pickGuidance(paneId, opt as GuidanceOption),
        PickerLineEnteredLine.MODEL,
      ],
      [
        PaneDrawnPickerLine.LENGTH,
        LENGTH_OPTIONS,
        "lengthSel",
        1,
        (opt) => this.pickLength(paneId, opt as ValueOption),
        PickerLineEnteredLine.GUIDANCE,
      ],
      [
        PaneDrawnPickerLine.TONE,
        TONE_OPTIONS,
        "toneSel",
        1,
        (opt) => this.pickTone(paneId, opt as ValueOption),
        PickerLineEnteredLine.LENGTH,
      ],
    ];
    for (const [half, opts, selKey, start, pick, back] of lines) {
      if (p.pickerHalf !== half || !p.armed) continue;
      const step = lineStep(opts.length, p[selKey] ?? start, ev.key);
      if (!step) return;
      ev.preventDefault();
      if ("move" in step) this.setPane(paneId, { [selKey]: step.move });
      else if ("pick" in step) pick(opts[step.pick]);
      else {
        emitSignal(
          Signal.PICKER_LINE_ENTERED,
          { pane_id: paneId, line: back, cause: PickerLineEnteredCause.BACK },
          { pane_id: paneId },
        );
        this.setPane(paneId, { pickerHalf: HALF_OF_LINE[back] });
      }
      return;
    }
    if (p.pickerHalf === PaneDrawnPickerLine.MODEL && p.armed) {
      const opts = this.modelHalfRows(p, fsnap);
      if (!opts.length) return;
      const at = Math.max(0, Math.min(this.modelSelIdx(p, opts), opts.length - 1));
      const row = opts[at];
      const move = (i: number) => {
        this.setPane(paneId, { modelSelIdx: i });
        reveal('[data-model-half] [data-lit="1"]');
      };
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        if (at + 1 >= opts.length) {
          const scroll = document.querySelector(`[data-pane="${paneId}"] [data-model-scroll]`);
          move(scroll && scroll.scrollHeight > scroll.clientHeight ? at : 0);
          return;
        }
        const next = opts[at + 1];
        const above = opts
          .slice(0, at + 1)
          .reverse()
          .find((opt) => opt.isGroup);
        if (next.isGroup && !next.expanded && above && above.expanded) next.toggleExpand();
        move(at + 1);
        return;
      }
      if (ev.key === "ArrowUp") {
        ev.preventDefault();
        move((at - 1 + opts.length) % opts.length);
        return;
      }
      if (ev.key === "ArrowRight" && row.expandable && !row.expanded) {
        ev.preventDefault();
        move(at);
        row.toggleExpand();
        return;
      }
      if (ev.key === "ArrowLeft" && row.expandable && row.expanded) {
        ev.preventDefault();
        move(at);
        row.toggleExpand();
        return;
      }
      if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        let up = at - 1;
        while (up >= 0 && opts[up].indent >= row.indent) up--;
        if (up >= 0 && opts[up].expanded) {
          move(up);
          opts[up].toggleExpand();
          return;
        }
        this.disarmWorkspace(paneId, PickerFolderDisarmedCause.ARROW_LEFT);
        return;
      }
      if (opens) {
        ev.preventDefault();
        move(at);
        if (row.expandable) row.toggleExpand();
        return;
      }
      if (ev.key === "Enter") {
        ev.preventDefault();
        move(at);
        row.pick();
        return;
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.disarmWorkspace(paneId, PickerFolderDisarmedCause.ESCAPE);
      }
      return;
    }
    const rows = this.wsPickerRows(p, fsnap?.recentWorkspaces ?? []);
    const flat: (TreeItem & {
      row: (typeof rows)[number];
      session: (typeof rows)[number]["sessions"][number] | null;
    })[] = [];
    for (const r of rows) {
      const parent = flat.length;
      flat.push({
        row: r,
        session: null,
        expandable: !!r.expandable,
        expanded: !!r.expanded,
        parent: null,
      });
      for (const s of r.sessions)
        flat.push({ row: r, session: s, expandable: false, expanded: false, parent });
    }
    if (!flat.length) return;
    const cur = Math.max(0, Math.min(p.wsSelIdx, flat.length - 1));
    const move = (i: number) => {
      this.setPane(paneId, { wsSelIdx: i });
      reveal('[data-ws-lit="1"]');
    };
    if (ev.key === "Tab") {
      const fill = tabFill(
        rows.map((r) => ({ ...r, armed: false, lit: false, sessions: [] })) as Parameters<
          typeof tabFill
        >[0],
      );
      if (fill !== null) {
        ev.preventDefault();
        this.setPane(paneId, { wsQ: fill, wsSelIdx: 0 });
      }
      return;
    }
    const step = treeKey(flat, cur, ev);
    if (!step) return;
    ev.preventDefault();
    if ("move" in step) move(step.move);
    else if ("toggle" in step) flat[step.toggle].row.toggleExpand();
    else if ("fold" in step) {
      move(step.fold);
      flat[step.fold].row.toggleExpand();
    } else {
      const f = flat[step.pick];
      if (f.session) f.session.pick();
      else f.row.pick();
    }
  }

  private openRunPanes(
    callerPaneId: number,
    run: { run_id?: unknown; topology?: unknown; sessions?: { record_root?: unknown }[] },
  ): void {
    const vm = vmOf();
    for (const sess of run.sessions || []) {
      const root = String(sess.record_root || "");
      if (!root) continue;
      const shown = this.state.panes.find((p) => p.runRoot === root);
      if (shown) {
        this.focusCause = PaneFocusedCause.OPEN;
        this.setState({ focused: shown.id });
        vm?.setActive(shown.id);
        continue;
      }
      if (this.state.panes.length >= MAX_PANES) {
        vm?.get(callerPaneId)?.port.appendNote(
          `run ${String(run.run_id)}: eight panes are open; close one, then /run focus ${String(run.run_id)}`,
          true,
        );
        continue;
      }
      this.focusCause = PaneFocusedCause.OPEN;
      this.setState({ focused: callerPaneId }, () =>
        this.split(
          "right",
          {
            unbound: false,
            name: `${String(run.topology)} ${String(run.run_id)}`,
            runRoot: root,
            ws: "",
            shape: "flat",
          },
          (id) => {
            vm?.get(id)
              ?.attach.attachRun(root, String(run.topology || "run"), String(run.run_id || ""))
              .catch(() => undefined);
          },
        ),
      );
    }
  }
  private openSessionPane(callerPaneId: number, sessionId: string): void {
    if (!sessionId) return;
    const vm = vmOf();
    const shown = this.state.panes.find((p) => p.childSid === sessionId);
    if (shown) {
      this.focusCause = PaneFocusedCause.OPEN;
      this.setState({ focused: shown.id });
      vm?.setActive(shown.id);
      return;
    }
    if (this.state.panes.length >= MAX_PANES) {
      vm?.get(callerPaneId)?.port.appendNote(
        `delegate child ${sessionId}: eight panes are open; close one to see it`,
        true,
      );
      return;
    }
    this.focusCause = PaneFocusedCause.OPEN;
    this.setState({ focused: callerPaneId }, () =>
      this.split(
        "right",
        {
          unbound: false,
          name: "delegate " + sessionId.slice(2, 10),
          childSid: sessionId,
          ws: "",
          shape: "flat",
        },
        (id) => {
          vm?.get(id)
            ?.attach.attachExisting(sessionId)
            .catch(() => undefined);
        },
      ),
    );
  }
  private split(dir: SplitDir, patch?: Partial<AppPane>, then?: (id: number) => void): void {
    let madeId: number | null = null;
    if (this.state.panes.length >= MAX_PANES) return;
    this.viewCause = ViewChangedCause.SPLIT;
    const fresh = { ...this.newPane(), ...(patch || {}) };
    this.setState(
      (s) => {
        if (s.panes.length >= MAX_PANES) return null;
        const out = splitPane(
          { cols: s.cols, rows: s.rows, colW: s.colW, rowW: s.rowW },
          s.panes,
          s.focused,
          dir,
          fresh,
        );
        if (!out) return null;
        madeId = out.made.id;
        return { ...out.grid, panes: out.panes, focused: out.made.id, vs: show("panes") };
      },
      () => {
        if (madeId === null) return;
        vmOf()?.setActive(madeId);
        if (then) then(madeId);
      },
    );
  }

  override componentDidMount(): void {
    for (const p of this.state.panes)
      if (p.id !== 1)
        emitSignal(
          Signal.PANE_OPENED,
          { pane_id: p.id, cause: PaneOpenedCause.START },
          { pane_id: p.id },
        );
    if (new URLSearchParams(window.location.search).get("session"))
      this.bindHow.set(1, PaneBoundHow.RESTORE);
    loadSettings();
    this.offs.push(settings.subscribe(() => this.forceUpdate()));
    this.offs.push(find.subscribe(() => this.forceUpdate()));
    this.offs.push(
      editorStore.subscribe(() => {
        if (this.committing) this.forceUpdate();
        else flushSync(() => this.forceUpdate());
      }),
    );
    const applyShell = () => {
      const { snapshots, changedPane } = shell.getSnapshot();
      if (changedPane == null) return;
      const inputs = appInputs(snapshots, this.state.focused, this.state.panes);
      if (this.lastAppInputs && sameAppInputs(this.lastAppInputs, inputs)) return;
      this.lastAppInputs = inputs;
      const snap = snapshots[changedPane];
      const focusedId = this.state.focused;
      let revealed: boolean | undefined;
      const tick = snap.languageOpenTick ?? 0;
      if (changedPane === focusedId && tick > (this.langTicks[changedPane] ?? 0)) {
        revealed = true;
        setMode(GraphMode.Language, changedPane, snap.sessionId);
        const shifts = snap.language?.shifts ?? [];
        if (shifts.length)
          selectSeq(
            shifts[shifts.length - 1].source_seq,
            changedPane,
            SeqSelectedHow.LANGUAGE_OPEN,
          );
      }
      this.langTicks[changedPane] = tick;
      if (revealed) {
        this.viewCause = ViewChangedCause.LANGUAGE;
        this.setState({ controllerSnapshots: { ...snapshots }, vs: show("meta") });
      } else this.setState({ controllerSnapshots: { ...snapshots } });
      if (changedPane === focusedId && snap.sessionId !== (this.urlSessions[changedPane] ?? null)) {
        this.urlSessions[changedPane] = snap.sessionId;
        const url = new URL(window.location.href);
        if (snap.sessionId) url.searchParams.set("session", snap.sessionId);
        else url.searchParams.delete("session");
        window.history.replaceState({}, "", url.toString());
      }
    };
    this.offs.push(shell.subscribe(applyShell));
    applyShell();
    this.publish();
    this.notePaneDrawn();
    this.offs.push(meta.subscribe(() => this.setState({ metaSplit: meta.getSnapshot().split })));
    this.offs.push(
      setTitleOf((paneId) => {
        const p = this.pane(paneId);
        return p ? this.paneTitle(p) : "pane-" + paneId;
      }),
    );
    this.offs.push(setEndSessionOpener(openEndSession));
    this.offs.push(
      setOpenSession((r) => {
        const vm = vmOf();
        if (!vm || !r.sessionId) return;
        this.bindHow.set(this.state.focused, PaneBoundHow.ATTACH);
        this.viewCause = ViewChangedCause.RECORDS_OPEN;
        this.setState((s) => ({
          vs: closePage(s.vs),
          panes: s.panes.map((pn) =>
            pn.id === s.focused
              ? {
                  ...pn,
                  unbound: false,
                  ws: r.workspacePath || "",
                  shape: r.workspaceShape || "flat",
                  name: r.name || pn.name,
                }
              : pn,
          ),
        }));
        void vm.attachExisting(r.sessionId);
      }),
    );
    this.offs.push(
      firstRun.subscribe(() => {
        const picked = firstRun.getSnapshot().picked;
        if (picked) this.setPane(1, { driver: picked });
      }),
    );
    this.offs.push(
      onCommand((command) => {
        if (command === "toggle-meta") this.toggleMeta(ViewChangedCause.MENU);
        else if (command === "toggle-assays")
          this.toggleSurface(Surface.Assay, ViewChangedCause.MENU);
        else if (command === "toggle-editor")
          this.toggleEditor(ViewChangedCause.MENU, "View > Editor");
        else if (command === "leave-editor") {
          if (this.state.vs.view === "editor") {
            this.viewCause = ViewChangedCause.KEY;
            this.setState({ vs: show("panes") });
          }
        } else if (command === "editor-dock" && this.state.vs.view === "editor")
          toggleDock(this.state.focused);
        else if (command === "quick-open" && this.state.vs.view === "editor") openQuick();
        else if (command === "editor-swap" && this.state.vs.view === "editor")
          toggleSwap(this.state.focused);
        else if (command === "editor-focus" && this.state.vs.view === "editor")
          toggleFocus(this.state.focused);
        else if (command === "settings") openSettings();
        else if (command === "close-pane" && this.state.vs.view === "editor") {
          const a = editorFor(this.state.focused).getSnapshot().active;
          if (a) closeFile(a, this.state.focused);
          else if (closeFocusedGroup(this.state.focused, EditorGroupClosedHow.KEY)) {
          } else
            emitSignal(
              Signal.EDITOR_KEY_REFUSED,
              { key: "Meta+w", reason: EditorKeyRefusedReason.NO_FILE },
              { pane_id: this.state.focused },
            );
        } else if (command === "undo" || command === "redo") {
          const to =
            this.state.vs.view === "editor"
              ? routeUndo(command)
              : document.execCommand(command)
                ? UndoRoutedTo.PAGE
                : UndoRoutedTo.NONE;
          emitSignal(
            Signal.UNDO_ROUTED,
            {
              direction: command === "undo" ? UndoRoutedDirection.UNDO : UndoRoutedDirection.REDO,
              to,
            },
            { pane_id: this.state.focused },
          );
        } else if (command === "save") {
          if (this.state.vs.view === "editor") requestSave(this.state.focused);
          else
            emitSignal(
              Signal.EDITOR_KEY_REFUSED,
              { key: "Meta+s", reason: EditorKeyRefusedReason.NOT_EDITOR },
              { pane_id: this.state.focused },
            );
        } else if (command === "close-pane") this.closePaneNow(this.state.focused);
        else if (command === "open") this.openKey();
      }),
    );
    const vm = vmOf();
    if (vm)
      this.offs.push(
        vm.onEvent((ev) => {
          const run = (ev.payload || {}) as { t?: unknown; session_id?: unknown };
          if (ev.tag === "RUN_STARTED") {
            if (typeof run.t === "number" && Date.now() / 1000 - run.t > 60) return;
            this.openRunPanes(ev.paneId, run as Parameters<App["openRunPanes"]>[1]);
          } else if (ev.tag === "RUN_FOCUS_REQUESTED")
            this.openRunPanes(ev.paneId, run as Parameters<App["openRunPanes"]>[1]);
          else if (ev.tag === "DELEGATE_CHILD_STARTED")
            this.openSessionPane(ev.paneId, String(run.session_id || ""));
        }),
      );
    const outside = (ev: MouseEvent) => {
      const s = this.state;
      if (!s.ddFor && !s.wsFor) return;
      if (ev.target instanceof Element && ev.target.closest("[data-dropdown-region]")) return;
      this.noteCards({ ddFor: null, wsFor: null }, TopBarCardSetCause.OUTSIDE);
      this.setState({ ddFor: null, wsFor: null });
    };
    this.listen(document, "mousedown", outside as EventListener, true);
    this.listen(window, "keydown", ((e: KeyboardEvent) => this.onKey(e)) as EventListener);
    this.listen(window, "mousemove", ((e: MouseEvent) => {
      const gt = this.gut;
      if (!gt) return;
      const s = this.state;
      if (gt.type === "col") this.setState({ colW: dragCols(s.colW, gt.i, e.movementX, s.winW) });
      else this.setState({ rowW: dragRows(s.rowW, gt.i, e.movementY) });
    }) as EventListener);
    this.listen(window, "mouseup", () => {
      this.gut = null;
    });
    this.listen(window, "resize", () => this.setState({ winW: window.innerWidth }));
  }
  private listen(target: EventTarget, type: string, fn: EventListener, capture = false): void {
    target.addEventListener(type, fn, capture);
    this.offs.push(() => target.removeEventListener(type, fn, capture));
  }
  private onBoundaryError = (area: string, error: Error): void => {
    emitSignal(Signal.WINDOW_FAULTED, {
      error_type: error?.name || "non-error",
      source: WindowFaultedSource.ERROR,
      where: "ErrorBoundary",
      area,
    });
  };

  private onKey(e: KeyboardEvent): void {
    const s = this.state;
    const isBox = (
      el: EventTarget | null,
    ): el is HTMLInputElement | HTMLTextAreaElement | HTMLElement =>
      el instanceof HTMLElement &&
      (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    const el = document.activeElement;
    const fp = this.pane(s.focused);
    const fsnap = this.snap(s.focused);
    const mt = meta.getSnapshot();
    let lens: LanguageLayout | null = null;
    if (metaBase(s.vs) && mt.mode === GraphMode.Language && !pageOf(s.vs)) {
      const lg = language.getSnapshot();
      lens = buildLanguageLayout(this.streamView.language, {
        stream: lg.stream,
        selTurn: selectedTurn(this.streamView.envelopes, mt.sel),
        lane: lg.lane,
        view: lg.view,
      });
    }
    const caret =
      el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
        ? el.selectionStart === el.selectionEnd
        : false;
    const action = windowKey(e, {
      typing: isBox(el),
      targetTyping: isBox(e.target),
      caretOnly: isBox(el) && caret,
      surface: pageOf(s.vs),
      revealed: metaBase(s.vs),
      editor: s.vs.view === "editor",
      vimCode:
        s.vs.view === "editor" &&
        settings.getSnapshot().binding === "vim" &&
        !!(el instanceof HTMLElement && el.hasAttribute("data-editor-code")),
      editorTerminal:
        s.vs.view === "editor" &&
        !!(
          el instanceof HTMLElement && el.closest('[data-editor-area="bottom"], [data-editor-sill]')
        ),
      editorTree:
        s.vs.view === "editor" && !!(el instanceof HTMLElement && el.closest("[data-editor-tree]")),
      editorCode:
        s.vs.view === "editor" &&
        !!(el instanceof HTMLElement && el.hasAttribute("data-editor-code")),
      pickerFocused: !!(fp && fp.unbound && !(fsnap && fsnap.sessionId)),
      languageTurns: !!(lens && lens.turns.length),
      findOpen: find.getSnapshot().open,
      dialogOpen: dialogOpen(),
      cardOpen: !!(s.ddFor || s.wsFor),
      running: !!(
        fsnap &&
        fsnap.sessionId &&
        fsnap.connection === PaneDrawnConnection.CONNECTED &&
        !fsnap.parkReason &&
        !fsnap.endedReason
      ),
      menuOpen: menuOpen(),
    });
    const letter = e.altKey && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : e.key;
    const name = [
      e.metaKey && "Meta",
      e.ctrlKey && "Control",
      e.altKey && "Alt",
      e.shiftKey && "Shift",
      letter,
    ]
      .filter(Boolean)
      .join("+");
    if (
      ARROWS.includes(e.key) ||
      e.key === "Escape" ||
      ((e.metaKey || e.ctrlKey) && !MODIFIER_KEYS.includes(e.key)) ||
      action?.kind === "add-selection"
    ) {
      const inCode = e.target instanceof HTMLElement && e.target.hasAttribute("data-editor-code");
      const target = action
        ? (KEY_TARGET[action.kind] ?? KeyRoutedTarget.WINDOW)
        : inCode
          ? KeyRoutedTarget.EDITOR
          : isBox(e.target)
            ? KeyRoutedTarget.BOX
            : KeyRoutedTarget.NONE;
      const routed: KeyAction["kind"] | "none" = action ? action.kind : "none";
      emitSignal(Signal.KEY_ROUTED, { key: name, action: routed, target });
    }
    if (!action) return;
    if (action.kind === "records") {
      recordsKey(e);
      return;
    }
    if (action.kind === "picker" && fp) {
      document.querySelector<HTMLElement>(`[data-ws-input="${fp.id}"]`)?.focus();
      this.wsKey(fp.id, e);
      return;
    }
    if (action.kind === "language" && lens) {
      const step = languageKey(
        lens.turns,
        lens.lanes.length,
        mt.sel,
        language.getSnapshot().lane,
        e.key,
      );
      if (!step) return;
      e.preventDefault();
      if ("sel" in step) selectSeq(step.sel, s.focused, SeqSelectedHow.LANGUAGE_KEY);
      else if ("lane" in step) setLanguageLane(step.lane, s.focused);
      else setMode(GraphMode.Stream, s.focused, fsnap ? fsnap.sessionId : null);
      return;
    }
    if (action.kind === "menu") {
      e.preventDefault();
      menuKey(e.key);
      return;
    }
    if (action.kind === "close-menu") {
      e.preventDefault();
      closeMenu(ContextMenuClosedOutcome.ESCAPE);
      return;
    }
    if (action.kind === "close-find") {
      closeFind();
      return;
    }
    if (action.kind === "close-dialog") {
      closeDialog(DialogClosedOutcome.ESCAPE);
      return;
    }
    if (action.kind === "close-cards") {
      this.noteCards({ ddFor: null, wsFor: null }, TopBarCardSetCause.ESCAPE);
      this.setState({ ddFor: null, wsFor: null });
      return;
    }
    if (action.kind === "close-surface") {
      this.viewCause = ViewChangedCause.CLOSE;
      this.setState((st) => ({ vs: closePage(st.vs) }));
      return;
    }
    e.preventDefault();
    if (action.kind === "toggle-meta") this.toggleMeta(ViewChangedCause.KEY);
    else if (action.kind === "toggle-editor") this.toggleEditor(ViewChangedCause.KEY, name);
    else if (action.kind === "editor-split")
      splitGroup(s.focused, action.dir, EditorGroupOpenedHow.KEY, name);
    else if (action.kind === "fold-editor")
      foldColumn(
        action.column,
        !editorFor(s.focused).getSnapshot().folded[action.column],
        EditorColumnFoldedCause.KEY,
        s.focused,
      );
    else if (action.kind === "editor-find") {
      if (editorFor(s.focused).getSnapshot().folded.right)
        foldColumn("right", false, EditorColumnFoldedCause.KEY, s.focused);
      editorFor(s.focused).set({ findFocus: editorFor(s.focused).getSnapshot().findFocus + 1 });
      requestAnimationFrame(() => {
        const box = document.querySelector<HTMLInputElement>(`[data-find-input="${action.field}"]`);
        box?.focus();
        box?.select();
      });
    } else if (action.kind === "editor-search") openSearch(s.focused);
    else if (action.kind === "quick-open") openQuick();
    else if (action.kind === "add-selection") addSelection(s.focused);
    else if (action.kind === "tree-find") {
      if (editorFor(s.focused).getSnapshot().folded.left)
        foldColumn("left", false, EditorColumnFoldedCause.KEY, s.focused);
      editorFor(s.focused).set({
        leftTab: "files",
        treeFindFocus: editorFor(s.focused).getSnapshot().treeFindFocus + 1,
      });
    } else if (action.kind === "toggle-tools") toggleToolOutputMode(ToolOutputModeSetCause.KEY);
    else if (action.kind === "toggle-thinking") toggleThinkingOpen();
    else if (action.kind === "split") this.split(action.dir);
    else if (action.kind === "toggle-find") toggleFind();
    else if (action.kind === "settings") openSettings();
    else if (action.kind === "toggle-assays")
      this.toggleSurface(Surface.Assay, ViewChangedCause.KEY);
    else if (action.kind === "reveal-rate") {
      const rates = settings.getSnapshot();
      const delta = action.dir === "up" ? REVEAL_RATE_STEP : -REVEAL_RATE_STEP;
      if (action.channel === "thinking") setRevealRateThinking(rates.revealRateThinking + delta);
      else setRevealRate(rates.revealRate + delta);
    } else if (action.kind === "reveal-flow") {
      if (action.op === "hold") pauseReveal(String(this.state.focused));
      else jumpToLive(String(this.state.focused));
    } else if (action.kind === "interrupt")
      ctlOf(s.focused)
        ?.input.interruptTurn(action.tier)
        .catch(() => undefined);
  }

  private noteCards(
    next: { ddFor: number | null; wsFor: number | null },
    cause: TopBarCardSetCause,
  ): void {
    const cards: [TopBarCardSetCard, number | null, number | null][] = [
      [TopBarCardSetCard.MODEL, this.state.ddFor, next.ddFor],
      [TopBarCardSetCard.WORKSPACE, this.state.wsFor, next.wsFor],
    ];
    const opening = cards.some(([, was, now]) => now !== null && now !== was);
    for (const [card, was, now] of cards) {
      if (was !== null && was !== now)
        emitSignal(
          Signal.TOP_BAR_CARD_SET,
          {
            card,
            open: false,
            cause:
              opening && now === null && cause === TopBarCardSetCause.CLICK
                ? TopBarCardSetCause.OTHER_CARD
                : cause,
          },
          { pane_id: was },
        );
      if (now !== null && now !== was)
        emitSignal(Signal.TOP_BAR_CARD_SET, { card, open: true, cause }, { pane_id: now });
    }
  }

  private publish(): void {
    this.computeViews();
    picker.set({ views: this.pickerViews });
    find.set({ streamMatches: this.streamMatches });
    stream.set(this.streamView);
    if (this.panesView) panesStore.set({ view: this.panesView });
    const s = this.state;
    const fp = this.pane(s.focused) ?? s.panes[0];
    chrome.set({
      focusedPane: s.focused,
      unbound: fp.unbound,
      title: this.paneTitle(fp),
      surfaceOpen: !!pageOf(s.vs),
      editorOpen: s.vs.view === "editor",
      rateLimited: this.props.simulateRateLimit ?? false,
    });
    firstRun.set({ forced: this.props.firstRun ?? false });
    if (this.topBarVals && this.topBarActs) {
      topBar.set(this.topBarVals);
      this.offTopBarActs?.();
      this.offTopBarActs = setTopBarActions({
        ...this.topBarActs,
        finishEdit: (name) => this.finishEdit(name),
      });
    }
  }
  private finishEdit(name: string | null): void {
    const id = this.state.focused;
    this.setPane(id, { editing: false });
    if (name) ctlOf(id)?.manifest.nameSession(name);
  }
  private committing = false;
  override componentDidUpdate(prevProps: AppProps, prevState: AppState): void {
    this.committing = true;
    try {
      this.didUpdate(prevProps, prevState);
    } finally {
      this.committing = false;
    }
  }
  private didUpdate(prevProps: AppProps, prevState: AppState): void {
    this.notePanes(prevState);
    if (prevState.vs.view !== this.state.vs.view && this.viewCause)
      emitSignal(Signal.VIEW_CHANGED, {
        from: prevState.vs.view,
        to: this.state.vs.view,
        cause: this.viewCause,
      });
    this.viewCause = null;
    this.noteEditor(prevState);
    this.publish();
    this.notePaneDrawn();
    const changed = (k: keyof AppProps) => this.props[k] !== prevProps[k];
    if (!changed("columns") && !changed("rows") && !changed("view")) return;
    const state = this.state;
    const pc = this.props.columns,
      pr = this.props.rows,
      pv = this.props.view;
    if (
      (changed("columns") && pc && pc !== state.cols) ||
      (changed("rows") && pr && pr !== state.rows)
    ) {
      const cols = pc || state.cols,
        rows = pr || state.rows;
      const need = cols * rows;
      const panes = state.panes.slice(0, Math.max(1, need));
      while (panes.length < need) {
        const made = this.newPane();
        this.startPanes.add(made.id);
        panes.push(made);
      }
      const colW = Array.from({ length: cols }, (_, i) => state.colW[i] || 1);
      const rowW = Array.from({ length: rows }, (_, i) => state.rowW[i] || 1);
      this.setState({ cols, rows, colW, rowW, panes });
    }
    if (changed("view") && pv && (pv === "revealed") !== metaBase(state.vs)) {
      this.viewCause = ViewChangedCause.TWEAK;
      this.setState({ vs: show(pv === "revealed" ? "meta" : "panes") });
    }
  }
  private notePanes(prev: AppState): void {
    const s = this.state;
    const prevIds = new Set(prev.panes.map((p) => p.id));
    const nowIds = new Set(s.panes.map((p) => p.id));
    for (const p of prev.panes) {
      if (nowIds.has(p.id)) continue;
      emitSignal(
        Signal.PANE_CLOSED,
        { pane_id: p.id, had_session: showsBinding(p, prev.controllerSnapshots) },
        { pane_id: p.id },
      );
      dropEditor(p.id);
      this.bindHow.delete(p.id);
    }
    for (const p of s.panes) {
      const isNew = !prevIds.has(p.id);
      if (isNew) {
        const cause = this.startPanes.delete(p.id)
          ? PaneOpenedCause.START
          : p.runRoot
            ? PaneOpenedCause.RUN
            : p.childSid
              ? PaneOpenedCause.DELEGATE
              : PaneOpenedCause.SPLIT;
        emitSignal(Signal.PANE_OPENED, { pane_id: p.id, cause }, { pane_id: p.id });
      }
      const was = isNew
        ? false
        : showsBinding(
            prev.panes.find((x) => x.id === p.id)!,
            prev.controllerSnapshots,
          );
      if (was || !showsBinding(p, s.controllerSnapshots)) continue;
      const noted = this.bindHow.get(p.id);
      this.bindHow.delete(p.id);
      const how = p.runRoot
        ? PaneBoundHow.RUN
        : p.childSid
          ? PaneBoundHow.CHILD
          : (noted ?? PaneBoundHow.DIRECT);
      const sid = p.childSid || s.controllerSnapshots[p.id]?.sessionId || null;
      emitSignal(
        Signal.PANE_BOUND,
        {
          pane_id: p.id,
          binding: p.runRoot ? PaneBoundBinding.RECORD : PaneBoundBinding.SESSION,
          how,
          ...(sid ? { session_id: sid } : {}),
        },
        { pane_id: p.id },
      );
    }
    if (s.focused !== prev.focused) {
      const cause = !prevIds.has(s.focused)
        ? PaneFocusedCause.SPLIT
        : !nowIds.has(prev.focused)
          ? PaneFocusedCause.CLOSE
          : this.focusCause;
      if (cause)
        emitSignal(Signal.PANE_FOCUSED, { pane_id: s.focused, cause }, { pane_id: s.focused });
    }
    this.focusCause = null;
  }
  private notePaneDrawn(): void {
    const s = this.state;
    const live = new Set<number>();
    for (const p of s.panes) {
      live.add(p.id);
      const snap = this.snap(p.id);
      let payload: SignalPayloads[Signal.PANE_DRAWN];
      if (!showsBinding(p, s.controllerSnapshots)) {
        const view = this.pickerViews[p.id];
        payload = {
          pane_id: p.id,
          state: PaneDrawnState.PICKER,
          picker_line: p.pickerHalf,
          armed: !!p.armed,
          folder_rows: view ? view.wsRows.length : 0,
          model_rows: view ? view.modelRows.length : 0,
          driver_shown: this.paneDriver(p),
        };
      } else {
        const activity = liveActivity(snap);
        const drawn = activity ? TURN_OF_ACTIVITY[activity.kind] : PaneDrawnTurnState.IDLE;
        const turn =
          drawn === PaneDrawnTurnState.PARKED && snap?.endedReason
            ? PaneDrawnTurnState.ENDED
            : drawn;
        payload = {
          pane_id: p.id,
          state: p.runRoot ? PaneDrawnState.RECORD : PaneDrawnState.SESSION,
          connection: snap?.connection ?? PaneDrawnConnection.IDLE,
          turn_state: turn,
          driver_shown: this.paneDriver(p),
          named: !!snap?.sessionName,
          ...(snap?.sessionId ? { session_id: snap.sessionId } : {}),
        };
      }
      const key = JSON.stringify(payload);
      if (this.lastDrawn.get(p.id) === key) continue;
      this.lastDrawn.set(p.id, key);
      emitSignal(Signal.PANE_DRAWN, payload, { pane_id: p.id });
    }
    for (const id of Array.from(this.lastDrawn.keys()))
      if (!live.has(id)) this.lastDrawn.delete(id);
  }
  override componentWillUnmount(): void {
    for (const off of this.offs.splice(0)) off();
    this.offTopBarActs?.();
  }

  private toggleEditor(cause: ViewChangedCause, key: string): void {
    const s = this.state;
    if (s.vs.view !== "editor" && !this.snap(s.focused)?.sessionId) {
      emitSignal(
        Signal.EDITOR_KEY_REFUSED,
        { key, reason: EditorKeyRefusedReason.NO_SESSION },
        { pane_id: s.focused },
      );
      return;
    }
    this.viewCause = cause;
    this.setState((st) => ({ vs: toggleEditor(st.vs) }));
  }
  private noteEditor(prev: AppState): void {
    const s = this.state;
    const editorStore = editorFor(s.focused);
    const was = editorBase(prev.vs),
      is = editorBase(s.vs);
    const moved = was && is && prev.focused !== s.focused;
    if (was && (!is || moved) && s.panes.some((p) => p.id === prev.focused))
      emitSignal(
        Signal.EDITOR_CLOSED,
        { tab_count: editorFor(prev.focused).getSnapshot().tabs.length },
        { pane_id: prev.focused },
      );
    if (is && (!was || moved)) {
      emitSignal(
        Signal.EDITOR_OPENED,
        { binding: settings.getSnapshot().binding as EditorOpenedBinding },
        { pane_id: s.focused },
      );
      this.lastEditorDrawn = null;
    }
    if (is && !this.snap(s.focused)?.sessionId) {
      this.viewCause = ViewChangedCause.CLOSE;
      this.setState({ vs: show("panes") });
      return;
    }
    if (s.vs.view !== "editor") return;
    const drawn: SignalPayloads[Signal.EDITOR_DRAWN] = {
      tab_count: editorStore.getSnapshot().tabs.length,
      left_folded: editorStore.getSnapshot().folded.left,
      right_folded: editorStore.getSnapshot().folded.right,
      bottom_folded: editorStore.getSnapshot().folded.bottom,
      showing:
        editorStore.getSnapshot().showing === "meta"
          ? EditorDrawnShowing.LENSES
          : EditorDrawnShowing.SPINE,
      left_tab: editorStore.getSnapshot().leftTab as EditorDrawnLeftTab,
      binding: settings.getSnapshot().binding as EditorDrawnBinding,
      mode: drawnMode(editorStore.getSnapshot().mode),
      unsaved: editorStore.getSnapshot().unsaved.length,
      conflict:
        !!editorStore.getSnapshot().conflict &&
        editorStore.getSnapshot().conflict === editorStore.getSnapshot().active,
      follow_marks: editorStore.getSnapshot().follow.length,
      dock:
        editorStore.getSnapshot().dock === "right" ? EditorDrawnDock.RIGHT : EditorDrawnDock.BOTTOM,
      sides_swapped: editorStore.getSnapshot().swapped,
      focus: editorStore.getSnapshot().focus.on,
      tree_rows: editorStore.getSnapshot().treeRows,
      modified_dots: editorStore.getSnapshot().modifiedDots,
      outline_rows: editorStore.getSnapshot().inspector.outlineRows,
      hunks: editorStore.getSnapshot().inspector.hunks,
      activity_rows: editorStore.getSnapshot().inspector.activityRows,
      history_rows: editorStore.getSnapshot().inspector.historyRows,
      groups: groupLayout(s.focused).getSnapshot().cells.length,
    };
    const key = JSON.stringify(drawn);
    if (key === this.lastEditorDrawn) return;
    this.lastEditorDrawn = key;
    const rec = emitSignal(Signal.EDITOR_DRAWN, drawn, { pane_id: s.focused });
    editorStore.set({
      anchor: {
        seq: rec.proc_seq,
        tree_rows: drawn.tree_rows,
        modified_dots: drawn.modified_dots,
        left_folded: drawn.left_folded,
        right_folded: drawn.right_folded,
        bottom_folded: drawn.bottom_folded,
        dock_right: drawn.dock === EditorDrawnDock.RIGHT,
        sides_swapped: drawn.sides_swapped,
        focus: drawn.focus,
      },
      anchor3: {
        seq: rec.proc_seq,
        mode: drawn.mode,
        binding: drawn.binding,
        unsaved: drawn.unsaved,
        conflict: drawn.conflict,
        meta: drawn.showing === EditorDrawnShowing.LENSES,
        follow_marks: Math.min(15, drawn.follow_marks),
        left_tab: drawn.left_tab,
      },
      anchor2: {
        seq: rec.proc_seq,
        tab_count: drawn.tab_count,
        outline_rows: drawn.outline_rows,
        hunks: drawn.hunks,
        activity_rows: drawn.activity_rows,
        history_rows: drawn.history_rows,
      },
    });
  }

  private toggleMeta(cause: ViewChangedCause): void {
    const s = this.state;
    if (s.vs.view === "editor") {
      toggleMetaPane(s.focused);
      return;
    }
    if (!metaBase(s.vs)) {
      const fp = this.pane(s.focused);
      const fs = this.snap(s.focused);
      if (fp && fp.unbound && !(fs && fs.sessionId)) return;
    }
    this.viewCause = cause;
    this.setState((st) => ({ vs: toggleMeta(st.vs) }));
  }
  private paneTitle(pane: AppPane): string {
    return this.snap(pane.id)?.sessionName || pane.name;
  }
  private toggleSurface(name: Page, cause: ViewChangedCause): void {
    this.viewCause = cause;
    this.setState((s) => ({ vs: togglePage(s.vs, name) }));
    if (name === Surface.Records) {
      const vm = vmOf();
      vm?.loadLiveSessions().catch(() => undefined);
      vm?.loadRecentWorkspaces().catch(() => undefined);
    }
  }

  private pickerView(p: AppPane, fsnap: PaneView | undefined, paneW: number): PickerView {
    const wsRows = this.wsPickerRows(p, fsnap?.recentWorkspaces ?? []);
    const rows = this.modelHalfRows(p, fsnap);
    const sel =
      p.pickerHalf === PaneDrawnPickerLine.MODEL && p.armed ? this.modelSelIdx(p, rows) : -1;
    const noop = () => undefined;
    const modelRowViews: ModelRowView[] = rows.map((opt, i) => {
      if (!p.armed)
        return {
          ...opt,
          color: "#4a4e55",
          bg: "transparent",
          cursor: "default",
          pick: noop,
          toggleExpand: noop,
          liveRow: false,
          greyRow: true,
          lit: "0",
        };
      const lit = i === sel;
      return {
        ...opt,
        color: lit ? "#e2e5e9" : opt.color,
        bg: lit ? "#2e3138" : "transparent",
        cursor: "pointer",
        liveRow: true,
        greyRow: false,
        lit: lit ? "1" : "0",
      };
    });
    const guidanceOpen = !!p.armed && p.pickerHalf === PaneDrawnPickerLine.GUIDANCE;
    const pastGuidance =
      !!p.armed &&
      (p.pickerHalf === PaneDrawnPickerLine.LENGTH || p.pickerHalf === PaneDrawnPickerLine.TONE);
    const guidanceRows: ChoiceRowView[] = GUIDANCE_OPTIONS.map((gd, i) => {
      const lit = guidanceOpen && i === (p.guidanceSel ?? 0);
      const picked = pastGuidance && (p.guidance ?? null) === gd.level;
      return {
        label: gd.label,
        meta: gd.meta,
        lit: lit ? "1" : "0",
        live: guidanceOpen,
        grey: !guidanceOpen,
        color: lit || picked ? "#e2e5e9" : "#b9bec5",
        greyColor: picked ? "#e2e5e9" : "#4a4e55",
        bg: lit ? "#2e3138" : "transparent",
        pick: () => this.pickGuidance(p.id, gd),
      };
    });
    const line = (
      half: PickerHalf,
      opts: ValueOption[],
      selKey: SelKey,
      pick: (o: ValueOption) => void,
      chosen: string | undefined,
      defaultAt: number,
    ) => {
      const open = !!p.armed && p.pickerHalf === half;
      const at = Math.max(0, Math.min(p[selKey] ?? defaultAt, opts.length - 1));
      return {
        rows: opts.map((opt, i): ChoiceRowView => {
          const lit = open && i === at;
          const picked = !open && chosen === opt.value;
          return {
            label: opt.label,
            meta: opt.meta,
            lit: lit ? "1" : "0",
            live: open,
            grey: !open,
            color: lit || picked ? "#e2e5e9" : "#b9bec5",
            bg: lit ? "#2e3138" : "transparent",
            greyColor: picked ? "#e2e5e9" : "#4a4e55",
            pick: () => pick(opt),
          };
        }),
        headColor: open ? "#62676f" : "#4a4e55",
        note: open ? opts[at].meta : "",
      };
    };
    const len = line(
      PaneDrawnPickerLine.LENGTH,
      LENGTH_OPTIONS,
      "lengthSel",
      (opt) => this.pickLength(p.id, opt),
      p.length,
      LENGTH_DEFAULT_AT,
    );
    const tone = line(
      PaneDrawnPickerLine.TONE,
      TONE_OPTIONS,
      "toneSel",
      (opt) => this.pickTone(p.id, opt),
      p.tone,
      TONE_DEFAULT_AT,
    );
    const narrow = paneW < 480;
    const armedOn = (half: PickerHalf) => !!p.armed && p.pickerHalf === half;
    return {
      pickerDir: narrow ? "column" : "row",
      wsListH: (9.5 * 2.1 + wsRows.length * 11.5 * 2.1 + (narrow ? 0 : 93)).toFixed(2) + "px",
      onWsListClick: (ev?: unknown) => {
        const t = (ev as { target?: EventTarget | null } | undefined)?.target;
        if (p.armed && !(t instanceof Element && t.closest("[data-ws-lit]")))
          this.disarmWorkspace(p.id, PickerFolderDisarmedCause.LIST_CLICK);
      },
      wsRows,
      modelArmed: p.armed ? "1" : "0",
      modelBorderL: narrow ? "none" : "1px solid rgba(255,255,255,.08)",
      modelBorderT: narrow ? "1px solid rgba(255,255,255,.08)" : "none",
      modelInnerPos: narrow ? "static" : "absolute",
      modelScrollBottom: narrow ? "auto" : "93px",
      modelMaxH: narrow ? "140px" : "none",
      modelHeadColor: p.armed ? "#62676f" : "#4a4e55",
      modelRows: modelRowViews,
      guidancePos: narrow ? "static" : "absolute",
      lines: [
        {
          key: PaneDrawnPickerLine.GUIDANCE,
          head: "GUIDANCE",
          bottom: narrow ? "0" : "62px",
          headColor: armedOn(PaneDrawnPickerLine.GUIDANCE) ? "#62676f" : "#4a4e55",
          rows: guidanceRows,
          noteClass: armedOn(PaneDrawnPickerLine.GUIDANCE) ? "" : "tx-hint",
          noteColor: armedOn(PaneDrawnPickerLine.GUIDANCE) ? "#62676f" : "var(--tx-hint)",
          note: armedOn(PaneDrawnPickerLine.GUIDANCE)
            ? GUIDANCE_OPTIONS[
                Math.max(0, Math.min(p.guidanceSel ?? 0, GUIDANCE_OPTIONS.length - 1))
              ].meta
            : pastGuidance
              ? ""
              : "pick a model first",
        },
        {
          key: PaneDrawnPickerLine.LENGTH,
          head: "LENGTH",
          bottom: narrow ? "0" : "31px",
          headColor: len.headColor,
          rows: len.rows,
          noteClass: "",
          noteColor: "#62676f",
          note: len.note,
        },
        {
          key: PaneDrawnPickerLine.TONE,
          head: "TONE",
          bottom: "0",
          headColor: tone.headColor,
          rows: tone.rows,
          noteClass: "",
          noteColor: "#62676f",
          note: tone.note,
        },
      ],
      wsQ: p.wsQ,
      wsPlaceholder: armedOn(PaneDrawnPickerLine.TONE)
        ? "← → moves · ↵ picks the tone and starts · esc back to length"
        : armedOn(PaneDrawnPickerLine.LENGTH)
          ? "← → moves · ↵ picks the length · esc back to guidance"
          : armedOn(PaneDrawnPickerLine.GUIDANCE)
            ? "← → moves · ↵ picks the guidance · esc back to models"
            : armedOn(PaneDrawnPickerLine.MODEL)
              ? "↑↓ moves · ⇧↵ opens · ↵ picks the model · esc back"
              : "↑↓ moves · ⇧↵ opens · ↵ picks the folder",
      onWsQ: (ev) => {
        if (this.pane(p.id)?.armed)
          emitSignal(
            Signal.PICKER_FOLDER_DISARMED,
            { pane_id: p.id, cause: PickerFolderDisarmedCause.TYPED },
            { pane_id: p.id },
          );
        this.setPane(p.id, {
          wsQ: ev.target.value,
          wsSelIdx: 0,
          armed: null,
          pickerHalf: PaneDrawnPickerLine.WS,
          modelSelIdx: null,
        });
      },
      onWsKey: (ev?: unknown) => this.wsKey(p.id, ev as KeyEv),
    };
  }

  private computeViews(): void {
    const state = this.state;
    const fp = this.pane(state.focused) ?? state.panes[0];
    vmOf()?.setActive(fp.id);
    const fsnap = this.snap(fp.id);
    const paneW = state.winW / state.cols;
    const session = (p: AppPane) => !!this.snap(p.id)?.sessionId || !p.unbound;
    this.pickerViews = Object.fromEntries(
      state.panes.filter((p) => p.unbound).map((p) => [p.id, this.pickerView(p, fsnap, paneW)]),
    );
    const envelopes = fsnap?.rawEnvelopes ?? [];
    const q = findQuery();
    this.streamMatches = q ? streamIndexFor(envelopes).matches(q) : 0;
    this.streamView = {
      envelopes,
      envelopesVersion: fsnap?.envelopesVersion ?? 0,
      topology: fsnap?.topologyGraph ?? null,
      language: fsnap?.language ?? null,
    };
    const transcriptSize = fontSize(this.props.transcriptFontSize ?? 13);
    this.panesView = {
      cols: trackList(state.colW),
      rows: trackList(state.rowW),
      fontSize: transcriptSize,
      panes: state.panes.map((p) => ({
        id: p.id,
        gridCol: p.col + " / span " + p.cw,
        gridRow: p.row + " / span " + p.rh,
        opacity: state.panes.length > 1 && p.id !== state.focused ? ".55" : "1",
        session: session(p),
        focus: () => {
          this.focusCause = PaneFocusedCause.CLICK;
          this.setState({ focused: p.id });
        },
      })),
      colGutters: gutterStops(state.colW).map((left, i) => ({
        left,
        grab: (ev?: { preventDefault(): void }) => {
          ev?.preventDefault();
          this.gut = { type: "col", i: i + 1 };
        },
      })),
      rowGutters: gutterStops(state.rowW).map((top, i) => ({
        top,
        grab: (ev?: { preventDefault(): void }) => {
          ev?.preventDefault();
          this.gut = { type: "row", i: i + 1 };
        },
      })),
    };
    this.topBarVals = this.topBarView(fp, fsnap);
    this.topBarActs = {
      startEdit: () => this.setPane(fp.id, { editing: true, nameVal: this.paneTitle(fp) }),
      toggleModelCard: () => {
        this.noteCards(
          { ddFor: this.state.ddFor === fp.id ? null : fp.id, wsFor: null },
          TopBarCardSetCause.CLICK,
        );
        this.setState((s) => ({ ddFor: s.ddFor === fp.id ? null : fp.id, wsFor: null }));
      },
      toggleWsCard: () => {
        this.noteCards(
          { ddFor: null, wsFor: this.state.wsFor === fp.id ? null : fp.id },
          TopBarCardSetCause.CLICK,
        );
        this.setState((s) => ({ wsFor: s.wsFor === fp.id ? null : fp.id, ddFor: null }));
      },
      openRecords: () => this.toggleSurface(Surface.Records, ViewChangedCause.BUTTON),
      openStudio: () => this.toggleSurface(Surface.Studio, ViewChangedCause.BUTTON),
      toggleReveal: () => {
        const s = this.state;
        if (s.vs.view === "editor") {
          this.viewCause = ViewChangedCause.BUTTON;
          this.setState({ vs: show("panes") });
          return;
        }
        if (!metaBase(s.vs)) {
          const p = this.pane(s.focused);
          if (p && p.unbound) return;
        }
        this.viewCause = ViewChangedCause.BUTTON;
        this.setState((st) => ({ vs: toggleMeta(st.vs) }));
      },
    };
  }

  override render(): React.ReactElement {
    const state = this.state;
    const fp = this.pane(state.focused) ?? state.panes[0];
    const transcriptSize = fontSize(this.props.transcriptFontSize ?? 13);
    const surf = pageOf(state.vs);
    const showTerminal = state.vs.view === "panes";
    const showRevealed = state.vs.view === "meta";
    const showEditor = state.vs.view === "editor";
    return (
      <div
        style={{
          height: "100vh",
          display: "flex",
          flexDirection: "column",
          background: "#212327",
          color: "#b9bec5",
          fontFamily: "ui-monospace,'SF Mono',Menlo,Consolas,monospace",
          fontSize: 13,
          overflow: "hidden",
        }}
      >
        <div style={{ flex: "none", minWidth: 0 }}>
          <TopBar />
        </div>
        {showTerminal && <PanesView />}
        {showRevealed && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div style={{ flex: 1, display: "flex", minHeight: 0, position: "relative" }}>
              <div
                style={{
                  flex: state.metaSplit.toFixed(3) + " 1 0%",
                  display: "flex",
                  flexDirection: "column",
                  minWidth: 0,
                  background: "#212327",
                }}
              >
                <div data-view="meta" data-pane-id={String(fp.id)} style={{ flex: "none" }}>
                  <FindBar view="meta" />
                </div>
                <div
                  onClick={() => setFindScope("transcript")}
                  style={
                    {
                      flex: 1,
                      overflowY: "auto",
                      overflowX: "hidden",
                      padding: "20px 26px",
                      minWidth: 0,
                      ...transcriptTypeStyle(
                        transcriptSize,
                        LOOK[settings.getSnapshot().look].metaLineHeight,
                      ),
                      ...transcriptVars(
                        LOOK[settings.getSnapshot().look],
                        settings.getSnapshot().scheme,
                        settings.getSnapshot().terminalType,
                      ),
                    } as React.CSSProperties
                  }
                >
                  <ErrorBoundary area="transcript" onError={this.onBoundaryError}>
                    <div key={fp.id} data-vm-transcript-mount="reveal" data-pane-id={String(fp.id)}>
                      <div data-vm-atom-root="reveal" data-pane-id={String(fp.id)}>
                        <TranscriptView paneId={fp.id} view="reveal" />
                      </div>
                    </div>
                  </ErrorBoundary>
                </div>
                <div data-view="meta" data-pane-id={String(fp.id)} style={{ flex: "none" }}>
                  <SessionBarLine paneId={fp.id} view="meta" />
                </div>
                <div data-view="meta" data-pane-id={String(fp.id)} style={{ flex: "none" }}>
                  <BackgroundTaskRows paneId={fp.id} view="meta" />
                </div>
                <div
                  data-view="meta"
                  data-pane-id={String(fp.id)}
                  style={{ flex: "none", padding: "12px 26px 18px" }}
                >
                  <InputBar paneId={fp.id} />
                </div>
              </div>
              <ErrorBoundary area="meta" onError={this.onBoundaryError}>
                <MetaView key={fp.id} paneId={fp.id} />
              </ErrorBoundary>
            </div>
          </div>
        )}
        {showEditor && (
          <ErrorBoundary area="editor" onError={this.onBoundaryError}>
            <EditorArea
              key={fp.id}
              paneId={fp.id}
              fontSize={transcriptSize}
              sessionId={this.snap(fp.id)?.sessionId ?? ""}
              workspace={this.snap(fp.id)?.workspacePath ?? (fp.ws || null)}
              shape={fp.shape || null}
            />
          </ErrorBoundary>
        )}
        {surf === Surface.Records && (
          <ErrorBoundary area="records" onError={this.onBoundaryError}>
            <div
              data-app-mount="records"
              style={{ flex: 1, overflow: "auto", background: "#212327", padding: "22px 22px" }}
            >
              <RecordsPage />
            </div>
          </ErrorBoundary>
        )}
        {surf === Surface.Assay && (
          <ErrorBoundary area="assays" onError={this.onBoundaryError}>
            <div
              data-app-mount="assays"
              style={{ flex: 1, overflow: "auto", background: "#212327", padding: "20px 40px" }}
            >
              <AssayPage />
            </div>
          </ErrorBoundary>
        )}
        {surf === Surface.Studio && (
          <ErrorBoundary area="studio" onError={this.onBoundaryError}>
            <StudioPage />
          </ErrorBoundary>
        )}
        <div style={{ flex: "none" }}>
          <Footer />
        </div>
        <Dialogs defaultFontSize={this.props.transcriptFontSize ?? 13} />
        <ContextMenu />
        <FirstRun />
      </div>
    );
  }

  private topBarView(fp: AppPane, fsnap: PaneView | undefined): TopBarState {
    const state = this.state;
    const surf = pageOf(state.vs);
    const title = this.paneTitle(fp);
    const driver = this.paneDriver(fp) || "";
    const label = this.driverLabelOf(driver, fsnap);
    const version = label.slice(driver.toLowerCase().length).trim();
    const auto = /^auto\b/.test(version);
    const conn = fsnap?.connection;
    const dot =
      conn === "connected"
        ? "#7fb3b8"
        : conn === "connecting"
          ? "#82a5c8"
          : conn === "reconnecting"
            ? "#c9a05a"
            : conn === "closed"
              ? "#c26058"
              : "#4a4e55";
    const card = workspaceCard({
      unbound: fp.unbound,
      ws: fp.ws || "",
      shape: fp.shape || "",
      name: fp.name,
      workspacePath: fsnap?.workspacePath ?? null,
    });
    return {
      dotBg: dot,
      dot,
      crumb:
        surf === Surface.Records
          ? title + " › records"
          : surf === Surface.Assay
            ? title + " › assays"
            : surf === Surface.Studio
              ? title + " › studio"
              : title,
      editing: fp.editing,
      nameVal: fp.nameVal,
      showChips: !surf,
      showDriverChip: !surf && !!driver,
      driverName: chipLabel(driver, label),
      modelCardOpen: state.ddFor === fp.id,
      model: driver || "—",
      modelVersion: auto
        ? "Auto — chosen by " + driver + ", which does not report the model"
        : version || "default",
      guidance: fsnap?.bundleSlug || "auto",
      length: fsnap?.length || LENGTH_DEFAULT,
      tone: fsnap?.tone || TONE_DEFAULT,
      wsLabel: fp.unbound
        ? "⌥ —"
        : fp.runRoot
          ? "⌥ " + (fsnap?.workspacePath || "—").replace(/^\/Users\/[^/]+/, "~")
          : "⌥ " +
            (fp.shape === "worktree" ? "substrate/" + (fp.name || "main") : fp.ws || "sandbox"),
      wsCardOpen: state.wsFor === fp.id,
      workspace: card.workspace,
      shape: card.shape,
      branch: card.branch,
      escHint: surf ? "esc — back" : "",
      recordsColor: surf === Surface.Records ? "#e2e5e9" : "#9aa0a8",
      studioColor: surf === Surface.Studio ? "#e2e5e9" : "#9aa0a8",
      revealLabel: state.vs.view === "editor" ? "⌘⇧E pane" : metaBase(state.vs) ? "panes" : "meta",
      revealColor:
        (metaBase(state.vs) || state.vs.view === "editor") && !surf ? "#212327" : "#9aa0a8",
      revealBg: (metaBase(state.vs) || state.vs.view === "editor") && !surf ? "#82a5c8" : "#3d434c",
    };
  }
}
