// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Carries out the window's keys. It gathers where the focus is and what is open, asks windowKey
// (src/renderer/window/window_keys.ts) which action the key takes, records the key, and runs the
// action.

import { flushSync } from "react-dom";
import { COMMANDS } from "../../shared/commands";
import { stream } from "../app/state/stream";
import { toggleToolOutputMode } from "../display_settings/tool_output_mode";
import { foldColumn } from "../editor/editor_layout";
import { editorFor } from "../editor/editor_pane_state";
import { openQuick } from "../editor/QuickOpen";
import { addSelection } from "../editor/selection_chip";
import { splitGroup } from "../editor/tabs";
import { openSearch } from "../editor/WorkspaceSearch";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { closeMenu, menuKey, menuOpen } from "../surface/context_menu";
import { closeFind, find, openFind } from "../surface/find";
import {
  setRevealRate,
  setRevealRateThinking,
  settings,
  toggleThinkingOpen,
} from "../surface/viewer_settings";
import { languageKey, selectedTurn } from "../views/language_keys";
import { buildLanguageLayout, type LanguageLayout } from "../views/language_view";
import { language, setLanguageLane } from "../views/language_view_state";
import { GraphMode, meta, selectSeq, setMode } from "../views/meta_state";
import { jumpToLive, pauseReveal } from "../views/transcript/text_reveal";
import {
  ContextMenuClosedOutcome,
  DialogClosedOutcome,
  EditorColumnFoldedCause,
  EditorGroupOpenedHow,
  KeyRoutedTarget,
  PaneDrawnConnection,
  SeqSelectedHow,
  Signal,
  ToolOutputModeSetCause,
  TopBarCardSetCause,
  TurnInterruptedTier,
  ViewChangedCause,
} from "../vocabulary/signals.gen";
import { pressOf } from "./accelerator_press";
import { showsPicker, snapshotOf, type AppHost, type AppState } from "./app_state";
import { closeDialog, dialogOpen, openSettings } from "./dialog_state";
import { metaBase, pageOf, Surface } from "./open_view";
import { recordsKey } from "./pages/records_page";
import type { PaneGrid } from "./pane_grid";
import { controllerOf } from "./pane_registry";
import type { PanePicker } from "./run_initials/pane_picker";
import type { TopBarCards } from "./top_bar_cards";
import type { ViewChanges } from "./view_changes";
import { ARROWS, windowKey, type KeyAction, type KeyContext } from "./window_keys";

export interface KeyParts {
  viewChanges: ViewChanges;
  topBarCards: TopBarCards;
  paneGrid: PaneGrid;
  panePicker: PanePicker;
  openPalette: () => void;
}

interface Press {
  event: KeyboardEvent;
  name: string;
  lens: LanguageLayout | null;
}

type ActionKind = KeyAction["kind"];
type ActionOf<Kind extends ActionKind> = Extract<KeyAction, { kind: Kind }>;
type ActionRuns = { [Kind in ActionKind]: (action: ActionOf<Kind>, press: Press) => void };
type EditorFocus = Pick<
  KeyContext,
  "editor" | "vimCode" | "editorTerminal" | "editorTree" | "editorCode"
>;

const MODIFIER_KEYS = ["Meta", "Control", "Alt", "Shift"];
const REVEAL_RATE_STEP = 10;

const SEES_TO_DEFAULT: ReadonlySet<ActionKind> = new Set<ActionKind>([
  "records",
  "picker",
  "language",
  "menu",
  "close-menu",
  "close-find",
  "close-dialog",
  "close-cards",
  "close-surface",
]);

const KEY_TARGET: Partial<Record<ActionKind, KeyRoutedTarget>> = {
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
};

const COMMAND_ACTIONS: Partial<Record<string, KeyAction>> = {
  "command-palette": { kind: "command-palette" },
  "toggle-find": { kind: "toggle-find" },
  "editor-find-query": { kind: "editor-find", field: "query" },
  "editor-find-replace": { kind: "editor-find", field: "replace" },
  "editor-search": { kind: "editor-search" },
  "tree-find": { kind: "tree-find" },
  "add-selection": { kind: "add-selection" },
  "toggle-tools": { kind: "toggle-tools" },
  "toggle-thinking": { kind: "toggle-thinking" },
  "fold-editor-left": { kind: "fold-editor", column: "left" },
  "fold-editor-right": { kind: "fold-editor", column: "right" },
  "fold-editor-bottom": { kind: "fold-editor", column: "bottom" },
  "reveal-flow-hold": { kind: "reveal-flow", op: "hold" },
  "reveal-flow-head": { kind: "reveal-flow", op: "head" },
  "reveal-rate-up-reply": { kind: "reveal-rate", dir: "up", channel: "reply" },
  "reveal-rate-down-reply": { kind: "reveal-rate", dir: "down", channel: "reply" },
  "reveal-rate-up-thinking": { kind: "reveal-rate", dir: "up", channel: "thinking" },
  "reveal-rate-down-thinking": { kind: "reveal-rate", dir: "down", channel: "thinking" },
  "split-right": { kind: "split", dir: "right" },
  "split-down": { kind: "split", dir: "down" },
  "pane-1": { kind: "focus-pane", pane: 1 },
  "pane-2": { kind: "focus-pane", pane: 2 },
  "pane-3": { kind: "focus-pane", pane: 3 },
  "pane-4": { kind: "focus-pane", pane: 4 },
  "pane-5": { kind: "focus-pane", pane: 5 },
  "pane-6": { kind: "focus-pane", pane: 6 },
  "pane-7": { kind: "focus-pane", pane: 7 },
  "pane-8": { kind: "focus-pane", pane: 8 },
  "editor-split-right": { kind: "editor-split", dir: "right" },
  "editor-split-down": { kind: "editor-split", dir: "down" },
  "interrupt-hard": { kind: "interrupt", tier: TurnInterruptedTier.HARD },
  "interrupt-soft": { kind: "interrupt", tier: TurnInterruptedTier.SOFT },
};

const isBox = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

const isCode = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.hasAttribute("data-editor-code");

const isInside = (target: EventTarget | null, selector: string): boolean =>
  target instanceof HTMLElement && !!target.closest(selector);

const hasCaretOnly = (target: EventTarget | null): boolean =>
  (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
  target.selectionStart === target.selectionEnd;

function keyName(event: KeyboardEvent): string {
  const isLetter = event.altKey && /^Key[A-Z]$/.test(event.code);
  return [
    event.metaKey && "Meta",
    event.ctrlKey && "Control",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    isLetter ? event.code.slice(3) : event.key,
  ]
    .filter(Boolean)
    .join("+");
}

function isRecorded(event: KeyboardEvent, action: KeyAction | null): boolean {
  if (ARROWS.includes(event.key) || event.key === "Escape") return true;
  if (action?.kind === "add-selection") return true;
  return (event.metaKey || event.ctrlKey) && !MODIFIER_KEYS.includes(event.key);
}

function targetOf(event: KeyboardEvent, action: KeyAction | null): KeyRoutedTarget {
  if (action) return KEY_TARGET[action.kind] ?? KeyRoutedTarget.WINDOW;
  if (isCode(event.target)) return KeyRoutedTarget.EDITOR;
  return isBox(event.target) ? KeyRoutedTarget.BOX : KeyRoutedTarget.NONE;
}

export function editorFocus(isEditor: boolean): EditorFocus {
  const focused = document.activeElement;
  const isInCode = isEditor && isCode(focused);
  return {
    editor: isEditor,
    vimCode: isInCode && settings.getSnapshot().binding === "vim",
    editorTerminal:
      isEditor && isInside(focused, '[data-editor-area="bottom"], [data-editor-sill]'),
    editorTree: isEditor && isInside(focused, "[data-editor-tree]"),
    editorCode: isInCode,
  };
}

export function isRunning(state: AppState): boolean {
  const snapshot = snapshotOf(state, state.focused);
  return (
    !!snapshot?.sessionId &&
    snapshot.connection === PaneDrawnConnection.CONNECTED &&
    !snapshot.parkReason &&
    !snapshot.endedReason
  );
}

function languageLens(state: AppState): LanguageLayout | null {
  const shown = meta.getSnapshot();
  if (!metaBase(state.vs) || shown.mode !== GraphMode.Language || pageOf(state.vs)) return null;
  const chosen = language.getSnapshot();
  const record = stream.getSnapshot();
  return buildLanguageLayout(record.language, {
    stream: chosen.stream,
    selTurn: selectedTurn(record.envelopes, shown.sel),
    lane: chosen.lane,
    view: chosen.view,
  });
}

function unfold(paneId: number, column: "left" | "right"): void {
  if (editorFor(paneId).getSnapshot().folded[column])
    foldColumn(column, false, EditorColumnFoldedCause.KEY, paneId);
}

function selectFindBox(name: "query" | "replace" | "transcript"): void {
  const box = document.querySelector<HTMLInputElement>(`[data-find-input="${name}"]`);
  box?.focus();
  box?.select();
}

function focusTypingBox(paneId: number): void {
  const boxes = `textarea[data-input-pane="${paneId}"], [data-ws-input="${paneId}"]`;
  requestAnimationFrame(() => document.querySelector<HTMLElement>(boxes)?.focus());
}

function openEditorFind(paneId: number, field: "query" | "replace"): void {
  unfold(paneId, "right");
  const editor = editorFor(paneId);
  editor.set({ findFocus: editor.getSnapshot().findFocus + 1 });
  requestAnimationFrame(() => selectFindBox(field));
}

function openTranscriptFind(): void {
  flushSync(openFind);
  selectFindBox("transcript");
}

function openTreeFind(paneId: number): void {
  unfold(paneId, "left");
  const editor = editorFor(paneId);
  editor.set({ leftTab: "files", treeFindFocus: editor.getSnapshot().treeFindFocus + 1 });
}

function changeRevealRate({ dir, channel }: ActionOf<"reveal-rate">): void {
  const { revealRate, revealRateThinking } = settings.getSnapshot();
  const change = dir === "up" ? REVEAL_RATE_STEP : -REVEAL_RATE_STEP;
  if (channel === "thinking") setRevealRateThinking(revealRateThinking + change);
  else setRevealRate(revealRate + change);
}

export class KeyActions {
  private readonly host: AppHost;
  private readonly parts: KeyParts;
  private readonly runs: ActionRuns = {
    records: (_, { event }) => void recordsKey(event),
    picker: (_, { event }) => this.pressPicker(event),
    language: (_, press) => this.pressLanguage(press),
    menu: (_, { event }) => {
      event.preventDefault();
      menuKey(event.key);
    },
    "close-menu": (_, { event }) => {
      event.preventDefault();
      closeMenu(ContextMenuClosedOutcome.ESCAPE);
    },
    "close-find": () => closeFind(),
    "close-dialog": () => closeDialog(DialogClosedOutcome.ESCAPE),
    "close-cards": () => this.parts.topBarCards.close(TopBarCardSetCause.ESCAPE),
    "close-surface": () => this.parts.viewChanges.closePage(ViewChangedCause.CLOSE),
    "toggle-meta": () => this.parts.viewChanges.toggleMeta(ViewChangedCause.KEY),
    "toggle-editor": (_, { name }) =>
      this.parts.viewChanges.toggleEditor(ViewChangedCause.KEY, name),
    "toggle-assays": () => this.parts.viewChanges.togglePage(Surface.Assay, ViewChangedCause.KEY),
    "toggle-tools": () => void toggleToolOutputMode(ToolOutputModeSetCause.KEY),
    "toggle-thinking": () => toggleThinkingOpen(),
    "toggle-find": () => openTranscriptFind(),
    settings: () => openSettings(),
    split: ({ dir }) => this.parts.paneGrid.split(dir),
    "focus-pane": ({ pane }) => this.parts.paneGrid.focusNth(pane, focusTypingBox),
    "editor-split": ({ dir }, { name }) =>
      splitGroup(this.focused(), dir, EditorGroupOpenedHow.KEY, name),
    "fold-editor": ({ column }) => {
      const { folded } = editorFor(this.focused()).getSnapshot();
      foldColumn(column, !folded[column], EditorColumnFoldedCause.KEY, this.focused());
    },
    "editor-find": ({ field }) => openEditorFind(this.focused(), field),
    "editor-search": () => openSearch(this.focused()),
    "tree-find": () => openTreeFind(this.focused()),
    "quick-open": () => openQuick(),
    "command-palette": () => this.parts.openPalette(),
    "add-selection": () => addSelection(this.focused()),
    "reveal-rate": (action) => changeRevealRate(action),
    "reveal-flow": ({ op }) => {
      if (op === "hold") pauseReveal(String(this.focused()));
      else jumpToLive(String(this.focused()));
    },
    interrupt: ({ tier }) => {
      controllerOf(this.focused())
        ?.input.interruptTurn(tier)
        .catch(() => undefined);
    },
  };

  constructor(host: AppHost, parts: KeyParts) {
    this.host = host;
    this.parts = parts;
  }

  press(event: KeyboardEvent): void {
    const lens = languageLens(this.host.state);
    const action = windowKey(event, this.context(event, lens));
    const name = keyName(event);
    if (isRecorded(event, action))
      emitSignal(Signal.KEY_ROUTED, {
        key: name,
        action: action ? action.kind : "none",
        target: targetOf(event, action),
      });
    if (!action) return;
    if (!SEES_TO_DEFAULT.has(action.kind)) event.preventDefault();
    this.carryOut(action, { event, name, lens });
  }

  pressMenuKey(accelerator: string): void {
    const event = new KeyboardEvent("keydown", pressOf(accelerator));
    Object.defineProperty(event, "target", { value: document.activeElement });
    this.press(event);
  }

  runCommand(id: string): void {
    const action = COMMAND_ACTIONS[id];
    const accelerator = COMMANDS.find((command) => command.id === id)?.accelerator;
    if (!action || !accelerator) return;
    const event = new KeyboardEvent("keydown", pressOf(accelerator));
    this.carryOut(action, { event, name: keyName(event), lens: null });
  }

  private carryOut(action: KeyAction, press: Press): void {
    const run = this.runs[action.kind] as (action: KeyAction, press: Press) => void;
    run(action, press);
  }

  private focused(): number {
    return this.host.state.focused;
  }

  private context(event: KeyboardEvent, lens: LanguageLayout | null): KeyContext {
    const { state } = this.host;
    const focused = document.activeElement;
    return {
      typing: isBox(focused),
      targetTyping: isBox(event.target),
      caretOnly: hasCaretOnly(focused),
      surface: pageOf(state.vs),
      revealed: metaBase(state.vs),
      ...editorFocus(state.vs.view === "editor"),
      pickerFocused: showsPicker(state, state.focused),
      languageTurns: !!lens?.turns.length,
      findOpen: find.getSnapshot().open,
      dialogOpen: dialogOpen(),
      cardOpen: this.parts.topBarCards.isOpen(),
      running: isRunning(state),
      menuOpen: menuOpen(),
    };
  }

  private pressPicker(event: KeyboardEvent): void {
    const paneId = this.focused();
    document.querySelector<HTMLElement>(`[data-ws-input="${paneId}"]`)?.focus();
    this.parts.panePicker.press(paneId, event);
  }

  private pressLanguage({ event, lens }: Press): void {
    if (!lens) return;
    const paneId = this.focused();
    const step = languageKey(
      lens.turns,
      lens.lanes.length,
      meta.getSnapshot().sel,
      language.getSnapshot().lane,
      event.key,
    );
    if (!step) return;
    event.preventDefault();
    if ("sel" in step) selectSeq(step.sel, paneId, SeqSelectedHow.LANGUAGE_KEY);
    else if ("lane" in step) setLanguageLane(step.lane, paneId);
    else setMode(GraphMode.Stream, paneId, snapshotOf(this.host.state, paneId)?.sessionId ?? null);
  }
}
