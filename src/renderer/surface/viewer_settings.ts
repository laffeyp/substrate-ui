// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's settings: theme, type size and the editor's key binding (sprint 423), kept in
// localStorage per viewer (sprint 204; plan PLAN-2026-11-04-shell-to-react-r5.md, A5b). They never
// reach the server or a session's record.
//
// Moved out of reveal_component.ts unchanged: the same key, the same checks on load, the same note.
// App loads them at mount (`loadSettings`) and reads the type size; the settings dialog
// (src/renderer/window/Dialogs.tsx) calls `pickTheme` and `stepFont`.

import { createStore } from "./store";
import { LOOKS, SCHEMES, type Look, type Scheme } from "./appearance/look";
import { setToolView, TOOL_VIEWS, type ToolView } from "../display_settings/tool_view";
import {
  DEFAULT_TERMINAL_TYPE,
  DENSE_PRESET,
  sanitizeTerminalType,
  type TerminalType,
} from "./appearance/terminal_typography";

export type Theme = "dark" | "light" | "system";
export const THEMES: readonly Theme[] = ["dark", "light", "system"];
export type Binding = "standard" | "vim" | "nano";
export const BINDINGS: readonly Binding[] = ["standard", "vim", "nano"];
export type RevealUnit = "char" | "word";
export const REVEAL_UNITS: readonly RevealUnit[] = ["char", "word"];
export type RevealPolicy = "realtime" | "offset" | "strict";
export const REVEAL_POLICIES: readonly RevealPolicy[] = ["realtime", "offset", "strict"];
export const REVEAL_RATE_MAX = 200;
export const REVEAL_OFFSET_CAP_MAX = 400;
export const FONT_MIN = 9;
export const FONT_MAX = 19;
const KEY = "substrate-ui.settings";
const LIGHT_NOTE = "noted — the light theme ships with the build; the prototype renders dark";

export interface SettingsState {
  theme: Theme;
  fontOverride: number | null;
  settingsNote: string;
  binding: Binding;
  look: Look;
  selectionMatches: boolean;
  scheme: Scheme;
  toolView: ToolView;
  terminalType: TerminalType;
  revealRate: number;
  revealUnit: RevealUnit;
  revealRateThinking: number;
  revealPolicy: RevealPolicy;
  revealOffsetCap: number;
  thinkingOpen: boolean;
  thinkingGen: number;
}

const KEY_SHARED = "__substrateSettings";
const scope = globalThis as unknown as Record<
  string,
  ReturnType<typeof createStore<SettingsState>> | undefined
>;
export const settings =
  scope[KEY_SHARED] ??
  (scope[KEY_SHARED] = createStore<SettingsState>({
    theme: "dark",
    fontOverride: null,
    settingsNote: "",
    binding: "standard",
    look: "new",
    selectionMatches: true,
    scheme: "colour",
    toolView: "compact",
    terminalType: { ...DEFAULT_TERMINAL_TYPE },
    revealRate: 40,
    revealUnit: "word",
    revealRateThinking: 40,
    revealPolicy: "strict",
    revealOffsetCap: 80,
    thinkingOpen: false,
    thinkingGen: 0,
  }));

export function readSaved(raw: string | null): Partial<SettingsState> {
  if (!raw) return {};
  let s: unknown;
  try {
    s = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!s || typeof s !== "object") return {};
  const saved = s as Record<string, unknown>;
  const patch: Partial<SettingsState> = {};
  if (THEMES.includes(saved.theme as Theme)) patch.theme = saved.theme as Theme;
  if (
    typeof saved.fontOverride === "number" &&
    saved.fontOverride >= FONT_MIN &&
    saved.fontOverride <= FONT_MAX
  )
    patch.fontOverride = saved.fontOverride;
  if (BINDINGS.includes(saved.binding as Binding)) patch.binding = saved.binding as Binding;
  if (LOOKS.includes(saved.look as Look)) patch.look = saved.look as Look;
  if (typeof saved.selectionMatches === "boolean") patch.selectionMatches = saved.selectionMatches;
  if (SCHEMES.includes(saved.scheme as Scheme)) patch.scheme = saved.scheme as Scheme;
  if (TOOL_VIEWS.includes(saved.toolView as ToolView)) patch.toolView = saved.toolView as ToolView;
  if (saved.terminalType && typeof saved.terminalType === "object")
    patch.terminalType = sanitizeTerminalType(saved.terminalType);
  if (
    typeof saved.revealRate === "number" &&
    Number.isFinite(saved.revealRate) &&
    saved.revealRate >= 0
  )
    patch.revealRate = saved.revealRate;
  if (REVEAL_UNITS.includes(saved.revealUnit as RevealUnit))
    patch.revealUnit = saved.revealUnit as RevealUnit;
  if (
    typeof saved.revealRateThinking === "number" &&
    Number.isFinite(saved.revealRateThinking) &&
    saved.revealRateThinking >= 0
  )
    patch.revealRateThinking = saved.revealRateThinking;
  if (REVEAL_POLICIES.includes(saved.revealPolicy as RevealPolicy))
    patch.revealPolicy = saved.revealPolicy as RevealPolicy;
  if (
    typeof saved.revealOffsetCap === "number" &&
    Number.isFinite(saved.revealOffsetCap) &&
    saved.revealOffsetCap > 0
  )
    patch.revealOffsetCap = saved.revealOffsetCap;
  if (typeof saved.thinkingOpen === "boolean") patch.thinkingOpen = saved.thinkingOpen;
  return patch;
}

export function loadSettings(): void {
  try {
    settings.set(readSaved(window.localStorage.getItem(KEY)));
  } catch {}
  setToolView(settings.getSnapshot().toolView);
}

function save(): void {
  try {
    const {
      theme,
      fontOverride,
      binding,
      look,
      selectionMatches,
      scheme,
      toolView,
      terminalType,
      revealRate,
      revealUnit,
      revealRateThinking,
      revealPolicy,
      revealOffsetCap,
      thinkingOpen,
    } = settings.getSnapshot();
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        theme,
        fontOverride,
        binding,
        look,
        selectionMatches,
        scheme,
        toolView,
        terminalType,
        revealRate,
        revealUnit,
        revealRateThinking,
        revealPolicy,
        revealOffsetCap,
        thinkingOpen,
      }),
    );
  } catch {}
}

export function pickTheme(theme: Theme): void {
  settings.set({ theme, settingsNote: theme === "dark" ? "" : LIGHT_NOTE });
  save();
}

export function fontSize(fallback: number): number {
  return settings.getSnapshot().fontOverride ?? fallback;
}

export function stepFont(delta: number, fallback: number): void {
  const next = Math.min(FONT_MAX, Math.max(FONT_MIN, fontSize(fallback) + delta));
  settings.set({ fontOverride: next });
  save();
}

export function pickScheme(scheme: Scheme): void {
  settings.set({ scheme });
  save();
}

export function pickToolView(toolView: ToolView): void {
  settings.set({ toolView });
  setToolView(toolView);
  save();
}

export function pickSelectionMatches(selectionMatches: boolean): void {
  settings.set({ selectionMatches });
  save();
}

export function pickLook(look: Look): void {
  settings.set({ look });
  save();
}

export function pickBinding(binding: Binding): void {
  settings.set({ binding });
  save();
}

export function setTerminalType(patch: Partial<TerminalType>): void {
  settings.set({ terminalType: { ...settings.getSnapshot().terminalType, ...patch } });
  save();
}

export function resetTerminalType(): void {
  settings.set({ terminalType: { ...DEFAULT_TERMINAL_TYPE } });
  save();
}

export function denseTerminalType(): void {
  setTerminalType(DENSE_PRESET);
}

function clampRate(rate: number): number {
  return Number.isFinite(rate) ? Math.min(REVEAL_RATE_MAX, Math.max(0, rate)) : 0;
}

export function setRevealRate(rate: number): void {
  settings.set({ revealRate: clampRate(rate) });
  save();
}

export function setRevealRateThinking(rate: number): void {
  settings.set({ revealRateThinking: clampRate(rate) });
  save();
}

export function pickRevealUnit(revealUnit: RevealUnit): void {
  settings.set({ revealUnit });
  save();
}

export function pickRevealPolicy(revealPolicy: RevealPolicy): void {
  settings.set({ revealPolicy });
  save();
}

export function setRevealOffsetCap(cap: number): void {
  if (!Number.isFinite(cap)) return;
  settings.set({ revealOffsetCap: Math.min(REVEAL_OFFSET_CAP_MAX, Math.max(1, Math.round(cap))) });
  save();
}

export function toggleThinkingOpen(): void {
  settings.set((state) => ({
    thinkingOpen: !state.thinkingOpen,
    thinkingGen: state.thinkingGen + 1,
  }));
  save();
}

export function clearNote(): void {
  settings.set({ settingsNote: "" });
}
