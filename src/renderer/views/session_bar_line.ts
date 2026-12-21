// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The activity strip above the prompt: what the current turn is doing, or how the last one
// ended. Moved out of reveal_component.ts (UI sprint 101) so it can be tested alone;
// src/renderer/views/SessionBarLine.tsx and App call it.
//
// Sprint 530: reads from the snapshot's indexed fields (lastUserMessage, lastTurnEnd,
// turnToolCount, turnLiveToolName) instead of scanning rawEnvelopes.

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import { LANGUAGE_MEASURES, LanguageGroup } from "../vocabulary/language_measures.gen";
import type { LanguageView } from "../controller";
import { formatClock, formatDuration } from "./event_time";
import { GROUP_COLOR, LanguageStreamId, shiftNote } from "./language_series";

export interface Activity {
  kind: "live" | "recap" | "failed";
  verb?: string;
  seconds?: number;
  turnWord: string;
  turnColor: string;
  restText: string;
  hasRest: boolean;
  color: string;
  pulseOn: boolean;
}

type Scan =
  | { kind: "done"; activity: Activity }
  | { kind: "live"; turnWord: string; umT: number | null; tools: number; liveToolName: string };
const scans = new WeakMap<object, Scan | null>();

export function liveActivity(snap: any, nowSec: number = Date.now() / 1000): Activity | null {
  if (!snap || typeof snap !== "object") return null;
  let scan = scans.get(snap);
  if (scan === undefined) {
    scan = scanActivity(snap);
    scans.set(snap, scan);
  }
  if (!scan) return null;
  if (scan.kind === "done") return scan.activity;
  const secs = scan.umT === null ? 0 : Math.max(0, Math.floor(nowSec - scan.umT));
  const restParts = [formatClock(secs)];
  restParts.push(
    scan.tools === 0 ? "no tools" : `${scan.tools} tool${scan.tools === 1 ? "" : "s"}`,
  );
  if (scan.liveToolName) restParts.push(scan.liveToolName);
  restParts.push("ctrl+c to stop");
  const restText = restParts.join(" · ");
  return {
    kind: "live",
    verb: scan.liveToolName,
    seconds: secs,
    turnWord: scan.turnWord,
    turnColor: "#82a5c8",
    restText,
    hasRest: restText.length > 0,
    color: "#9aa0a8",
    pulseOn: true,
  };
}

function scanActivity(snap: any): Scan | null {
  const lastUM = snap.lastUserMessage;
  const lastPark = snap.lastTurnEnd;
  if (!lastUM) return null;
  const umSeq = typeof lastUM.seq === "number" ? lastUM.seq : -1;
  const parkSeq = lastPark && typeof lastPark.seq === "number" ? lastPark.seq : -1;
  const turnIsLive = !lastPark || umSeq > parkSeq;
  const turnIdx =
    lastUM.payload && typeof lastUM.payload.turn_index === "number"
      ? lastUM.payload.turn_index
      : null;
  const lastParkKind = lastPark ? lastPark.kind : "";
  const fail = snap.turnFailure;
  const umTime: number | null = typeof lastUM.t === "number" ? lastUM.t : null;
  if (turnIsLive && fail && umTime !== null && umTime <= fail.atT) {
    const failTools = typeof snap.turnToolCount === "number" ? snap.turnToolCount : 0;
    const ran = Math.max(0, fail.atT - umTime);
    const ranTxt = formatDuration(ran);
    const toolTxt = failTools === 0 ? "no tools" : `${failTools} tool${failTools === 1 ? "" : "s"}`;
    const detail = String(fail.detail).slice(0, 140);
    return {
      kind: "done",
      activity: {
        kind: "failed",
        turnWord: turnIdx !== null ? `turn ${turnIdx}` : "turn",
        turnColor: "#c86464",
        restText: `${ranTxt} · ${toolTxt} · ended: ${detail}`,
        hasRest: true,
        color: "#c86464",
        pulseOn: false,
      },
    };
  }
  if (turnIsLive) {
    const tools = typeof snap.turnToolCount === "number" ? snap.turnToolCount : 0;
    const liveToolName = typeof snap.turnLiveToolName === "string" ? snap.turnLiveToolName : "";
    return {
      kind: "live",
      turnWord: turnIdx !== null ? `turn ${turnIdx}` : "turn",
      umT: umTime,
      tools,
      liveToolName,
    };
  }
  const tools = typeof snap.turnToolCount === "number" ? snap.turnToolCount : 0;
  const startT = typeof lastUM.t === "number" ? lastUM.t : 0;
  const endT = typeof lastPark.t === "number" ? lastPark.t : 0;
  const elapsed = Math.max(0, endT - startT);
  const elapsedTxt = formatDuration(elapsed);
  const parkReason = (lastPark.payload && lastPark.payload.reason) || "";
  const parkLabel =
    lastParkKind === EnvelopeKind.SessionEnded
      ? "session ended"
      : `${lastParkKind === EnvelopeKind.Returned ? "returned" : "parked"}${parkReason ? " (" + parkReason + ")" : ""}`;
  const toolLabel = tools === 0 ? "no tools" : `${tools} tool${tools === 1 ? "" : "s"}`;
  const turnWord = turnIdx !== null ? `turn ${turnIdx}` : "turn";
  const restText = `${elapsedTxt} · ${toolLabel} · ${parkLabel}`;
  return {
    kind: "done",
    activity: {
      kind: "recap",
      turnWord,
      turnColor: "#62676f",
      restText,
      hasRest: true,
      color: "#62676f",
      pulseOn: false,
    },
  };
}

export interface TailSeg {
  text: string;
  color: string;
  title: string;
  shift: boolean;
}

const NAME = "#62676f";
const VALUE = "#9aa0a8";
const MAX_LISTED = 2;
const HANDOFF_NOTE =
  "how readily the model hands work to delegate, review or build instead of doing it itself; /handoff rare|normal|eager";
const THINK_NOTE =
  "whether the model's thinking output is asked for: on, off, or auto (the per-model probe decides); /think on|off|auto";

export const TAIL_SEPARATOR = " · ";

export function settingsTail(opts: {
  guidance: string;
  length: string;
  tone: string;
  handoff: string;
  think: string;
  language: LanguageView | null;
  off: boolean;
  clearedSeq: number;
}): TailSeg[] {
  const settings: [string, string][] = [
    [LanguageGroup.GUIDANCE, opts.guidance],
    [LanguageGroup.LENGTH, opts.length],
    [LanguageGroup.TONE, opts.tone],
  ];
  const view = opts.language;
  const since = Math.max(opts.clearedSeq, ...(view?.changes || []).map((c) => c.seq));
  const shifts =
    opts.off || !view
      ? []
      : view.shifts.filter((sh) => sh.stream === LanguageStreamId.Model && sh.seq > since);
  const segs: TailSeg[] = [];
  for (const [group, value] of settings) {
    segs.push({ text: TAIL_SEPARATOR, color: NAME, title: "", shift: false });
    segs.push({ text: `${group} `, color: NAME, title: "", shift: false });
    segs.push({ text: value, color: VALUE, title: "", shift: false });
    const mine = shifts.filter((sh) => LANGUAGE_MEASURES[sh.measure]?.group === group);
    const color = GROUP_COLOR[group];
    const position = group === LanguageGroup.GUIDANCE ? null : value;
    if (mine.length > MAX_LISTED) {
      const title = mine
        .map((sh) => shiftNote(sh.measure, sh.direction, sh.turn, position))
        .join(" ");
      segs.push({ text: " ", color: NAME, title: "", shift: false });
      segs.push({ text: `${mine.length} shifts`, color, title, shift: true });
      continue;
    }
    for (const sh of mine) {
      segs.push({ text: " ", color: NAME, title: "", shift: false });
      segs.push({
        text: `${LANGUAGE_MEASURES[sh.measure].short} ${sh.direction === "up" ? "↑" : "↓"}`,
        color,
        title: shiftNote(sh.measure, sh.direction, sh.turn, position),
        shift: true,
      });
    }
  }
  segs.push({ text: TAIL_SEPARATOR, color: NAME, title: "", shift: false });
  segs.push({ text: "handoff ", color: NAME, title: HANDOFF_NOTE, shift: false });
  segs.push({ text: opts.handoff, color: VALUE, title: HANDOFF_NOTE, shift: false });
  segs.push({ text: TAIL_SEPARATOR, color: NAME, title: "", shift: false });
  segs.push({ text: "think ", color: NAME, title: THINK_NOTE, shift: false });
  segs.push({ text: opts.think, color: VALUE, title: THINK_NOTE, shift: false });
  return segs;
}
