// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as React from "react";
import { settings, type RevealUnit, type SettingsState } from "../../app/state/settings";

export interface RevealStep {
  cursor: number;
  spentMs: number;
}

const NEXT_WORD = /\s*\S+/y;

function charTarget(text: string, held: number, due: number): number {
  const target = Math.min(text.length, held + due);
  if (target < text.length && target > held) {
    const last = text.charCodeAt(target - 1);
    if (last >= 0xd800 && last <= 0xdbff) return target + 1;
  }
  return target;
}

function wordTarget(text: string, held: number, due: number): { cursor: number; steps: number } {
  let cursor = held;
  let steps = 0;
  while (steps < due && cursor < text.length) {
    NEXT_WORD.lastIndex = cursor;
    const match = NEXT_WORD.exec(text);
    if (!match) return { cursor: text.length, steps };
    cursor += match[0].length;
    steps += 1;
  }
  return { cursor, steps };
}

export function advanceReveal(text: string, cursor: number, elapsedMs: number, rate: number, unit: RevealUnit): RevealStep {
  const arrived = text.length;
  const held = Math.min(Math.max(0, Math.floor(cursor)), arrived);
  if (!Number.isFinite(rate) || rate <= 0) return { cursor: arrived, spentMs: 0 };
  const due = Math.floor((Math.max(0, elapsedMs) * rate) / 1000);
  if (due < 1 || held >= arrived) return { cursor: held, spentMs: 0 };
  if (unit === "char") {
    const target = charTarget(text, held, due);
    return { cursor: target, spentMs: (Math.min(due, target - held) * 1000) / rate };
  }
  const next = wordTarget(text, held, due);
  return { cursor: next.cursor, spentMs: (next.steps * 1000) / rate };
}

const cursorByKey = new Map<string, number>();

function subscribeSettings(listener: () => void): () => void {
  return settings.subscribe(listener);
}

export function revealRateFor(revealKey: string, state: Pick<SettingsState, "revealRate" | "revealRateThinking">): number {
  return revealKey.split(":", 1)[0] === "thinking" ? state.revealRateThinking : state.revealRate;
}

export function useRevealedText(text: string, revealKey: string): string {
  const rate = React.useSyncExternalStore(subscribeSettings, () => revealRateFor(revealKey, settings.getSnapshot()));
  const unit = React.useSyncExternalStore(subscribeSettings, () => settings.getSnapshot().revealUnit);
  const [cursor, setCursor] = React.useState<number>(() => Math.min(cursorByKey.get(revealKey) ?? text.length, text.length));
  const textRef = React.useRef(text);
  const cursorRef = React.useRef(cursor);
  const lastRef = React.useRef(0);
  const done = cursor >= text.length;
  React.useEffect(() => {
    textRef.current = text;
  });
  React.useEffect(() => {
    if (done) return;
    lastRef.current = performance.now();
    let frame = 0;
    const tick = (now: number): void => {
      const arrived = textRef.current;
      const step = advanceReveal(arrived, cursorRef.current, now - lastRef.current, rate, unit);
      lastRef.current = step.cursor >= arrived.length ? now : lastRef.current + step.spentMs;
      if (step.cursor !== cursorRef.current) {
        cursorRef.current = step.cursor;
        cursorByKey.set(revealKey, step.cursor);
        setCursor(step.cursor);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [done, rate, unit, revealKey]);
  return text.slice(0, cursor);
}
