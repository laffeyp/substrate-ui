// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The terminal window's typography, made tunable (sprint 539; roadmap
// 2026-11-17-daily-driver-fixes; DESIGN-2026-11-21-terminal-typography-r1). Nine parameters — size,
// leading, paragraph spacing, tracking, word spacing, alignment, weight, brightness, emphasis —
// each a CSS variable the transcript reads. The field terms are the design note's vocabulary check:
// leading (CSS line-height), tracking (letter-spacing), word spacing, measure/line length (deferred
// to round 2), alignment, weight, brightness/value (the body text's L*), emphasis (how far headings
// and bold sit above the body), paragraph spacing (space between blocks, not between lines).
//
// Each parameter is null until the viewer moves its control; a null value emits no variable, so the
// style that reads `var(--term-…, <today's value>)` falls back to today's value and the default
// appearance is byte-identical (the standing appearance rule, BLACKBOARD 2026-11-17: an appearance
// change lands as an option beside the default, never an overwrite). Typeface bundling and measure
// centring are the design note's round-2 open questions and are not here.

export type TermAlign = "left" | "right" | "center" | "justify";
export const TERM_ALIGNS: readonly TermAlign[] = ["left", "right", "center", "justify"];

export interface TerminalType {
  size: number | null;
  leading: number | null;
  paragraph: number | null;
  tracking: number | null;
  wordSpacing: number | null;
  align: TermAlign | null;
  weight: number | null;
  brightness: number | null;
  emphasis: number | null;
}

export const DEFAULT_TERMINAL_TYPE: TerminalType = {
  size: null,
  leading: null,
  paragraph: null,
  tracking: null,
  wordSpacing: null,
  align: null,
  weight: null,
  brightness: null,
  emphasis: null,
};

export interface TermSlider {
  key:
    | "size"
    | "leading"
    | "paragraph"
    | "tracking"
    | "wordSpacing"
    | "weight"
    | "brightness"
    | "emphasis";
  label: string;
  min: number;
  max: number;
  step: number;
  display: number;
}

export const TERM_SLIDERS: readonly TermSlider[] = [
  { key: "size", label: "size", min: 10, max: 18, step: 1, display: 13 },
  { key: "leading", label: "leading", min: 1.1, max: 2.2, step: 0.02, display: 1.54 },
  { key: "paragraph", label: "paragraph", min: 4, max: 20, step: 1, display: 10 },
  { key: "tracking", label: "tracking", min: -0.04, max: 0.12, step: 0.005, display: 0 },
  { key: "wordSpacing", label: "word spacing", min: -0.1, max: 0.6, step: 0.02, display: 0 },
  { key: "weight", label: "weight", min: 300, max: 700, step: 100, display: 400 },
  { key: "brightness", label: "brightness", min: 55, max: 92, step: 1, display: 78 },
  { key: "emphasis", label: "emphasis", min: 72, max: 96, step: 1, display: 85 },
];

export const DENSE_PRESET: Partial<TerminalType> = { leading: 1.2, tracking: -0.02 };

export function terminalTypeVars(t: TerminalType): Record<string, string> {
  const v: Record<string, string> = {};
  if (t.size != null) v["--term-size"] = `${t.size}px`;
  if (t.leading != null) v["--term-leading"] = String(t.leading);
  if (t.paragraph != null) v["--term-paragraph"] = `${t.paragraph}px`;
  if (t.tracking != null) v["--term-tracking"] = `${t.tracking}em`;
  if (t.wordSpacing != null) v["--term-word-spacing"] = `${t.wordSpacing}em`;
  if (t.align != null) v["--term-align"] = t.align;
  if (t.weight != null) v["--term-weight"] = String(t.weight);
  if (t.brightness != null) v["--term-brightness"] = `oklch(${t.brightness}% 0.012 255)`;
  if (t.emphasis != null) v["--term-emphasis-value"] = `oklch(${t.emphasis}% 0.012 255)`;
  return v;
}

export function transcriptTypeStyle(
  baseFontSizePx: number,
  baseLineHeight: number,
): Record<string, string> {
  return {
    fontSize: `var(--term-size, ${baseFontSizePx}px)`,
    lineHeight: `var(--term-leading, ${baseLineHeight})`,
    letterSpacing: "var(--term-tracking, normal)",
    wordSpacing: "var(--term-word-spacing, normal)",
    textAlign: "var(--term-align, left)",
    fontWeight: "var(--term-weight, 400)",
  };
}

export function sanitizeTerminalType(raw: unknown): TerminalType {
  const out: TerminalType = { ...DEFAULT_TERMINAL_TYPE };
  if (!raw || typeof raw !== "object") return out;
  const s = raw as Record<string, unknown>;
  for (const slider of TERM_SLIDERS) {
    const val = s[slider.key];
    if (typeof val === "number" && val >= slider.min && val <= slider.max) {
      (out[slider.key] as number) = val;
    }
  }
  if (TERM_ALIGNS.includes(s.align as TermAlign)) out.align = s.align as TermAlign;
  return out;
}
