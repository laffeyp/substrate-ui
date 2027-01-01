// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the window draws from the pane snapshots. From them App draws only a thin projection: for
// each pane whether it shows a session and its driver, name, connection and turn state; for each
// pane that shows no session the fields the picker reads; and for the focused pane the stream
// (rawEnvelopes, topologyGraph, language) and the fields the picker and the top bar read. A pane
// with a session and without the focus that streams thousands of ToolProgress envelopes changes
// none of that.
//
// A pane without a session draws its own picker, and giving it the focus takes no new snapshot, so
// the window's state must already hold the model list and the other picker fields that reached it
// while another pane had the focus.
//
// appInputs names exactly those fields; sameAppInputs compares them, so that
// src/renderer/window/pane_snapshots.ts changes the window's state only when one changed. The
// focused pane's rawEnvelopes grows in place, so it compares by its version, which the controller
// raises when a batch appends or a patch replaces the array, and by reference, which changes when
// another session or pane's array stands in; the picker's objects compare by reference and the
// scalar fields by value. No React import; no side effects.

import type { PaneView } from "../../controller/pane_view";
import type { RecordEnvelope } from "../../controller/record_view/record_types";
import type { TopologyGraph, LanguageView } from "../../controller/projections/projection_types";
import type { WorkspaceRow } from "../../controller/catalog/catalog_wire";
import type { ConnectionState } from "../../controller/pane_view";

type Snapshots = Record<number, PaneView>;

export interface PaneRef {
  id: number;
  unbound: boolean;
  driver: string | null;
}

export interface PickerInput {
  recentWorkspaces: WorkspaceRow[] | null;
  driverGroups: PaneView["driverGroups"] | null;
  driverRoster: PaneView["driverRoster"] | null;
  cliVersions: PaneView["cliVersions"];
  driverVersion: PaneView["driverVersion"] | null;
  bundleSlug: string | null;
  length: string | null;
  tone: string | null;
  workspacePath: string | null;
}

export interface PaneInput {
  id: number;
  showsSession: boolean;
  sessionId: string | null;
  driver: string | null;
  sessionName: string | null;
  connection: ConnectionState | null;
  endedReason: string | null;
  parkReason: string | null;
  umSeq: number;
  turnEndSeq: number;
  turnEndKind: string;
  turnFailAtT: number | null;
  turnToolCount: number;
  turnLiveToolName: string;
  languageOpenTick: number;
  picker: PickerInput | null;
}

export interface FocusedInput extends PickerInput {
  rawEnvelopes: RecordEnvelope[] | null;
  envelopesVersion: number;
  topologyGraph: TopologyGraph | null;
  language: LanguageView | null;
}

export interface AppInputs {
  focused: number;
  panes: PaneInput[];
  focusedInput: FocusedInput;
}

export function paneDriverOf(pane: PaneRef, snap: PaneView | undefined): string | null {
  if (snap && snap.sessionId && snap.driver) return snap.driver;
  return pane.driver || null;
}

function pickerInput(snap: PaneView | undefined): PickerInput {
  return {
    recentWorkspaces: snap?.recentWorkspaces ?? null,
    driverGroups: snap?.driverGroups ?? null,
    driverRoster: snap?.driverRoster ?? null,
    cliVersions: snap?.cliVersions ?? null,
    driverVersion: snap?.driverVersion ?? null,
    bundleSlug: snap?.bundleSlug ?? null,
    length: snap?.length ?? null,
    tone: snap?.tone ?? null,
    workspacePath: snap?.workspacePath ?? null,
  };
}

function sameFields<Input extends object>(earlier: Input, later: Input): boolean {
  return (Object.keys(earlier) as (keyof Input)[]).every((field) =>
    Object.is(earlier[field], later[field]),
  );
}

function samePickerInput(earlier: PickerInput | null, later: PickerInput | null): boolean {
  if (earlier === null || later === null) return earlier === later;
  return sameFields(earlier, later);
}

export function appInputs(
  snapshots: Snapshots,
  focused: number,
  panes: readonly PaneRef[],
): AppInputs {
  const paneInputs = panes.map((p): PaneInput => {
    const snap = snapshots[p.id];
    const showsSession = !p.unbound || !!snap?.sessionId;
    return {
      id: p.id,
      showsSession,
      sessionId: snap?.sessionId ?? null,
      driver: paneDriverOf(p, snap),
      sessionName: snap?.sessionName ?? null,
      connection: snap?.connection ?? null,
      endedReason: snap?.endedReason ?? null,
      parkReason: snap?.parkReason ?? null,
      umSeq: typeof snap?.lastUserMessage?.seq === "number" ? snap.lastUserMessage.seq : -1,
      turnEndSeq: typeof snap?.lastTurnEnd?.seq === "number" ? snap.lastTurnEnd.seq : -1,
      turnEndKind: snap?.lastTurnEnd?.kind ?? "",
      turnFailAtT: snap?.turnFailure?.atT ?? null,
      turnToolCount: typeof snap?.turnToolCount === "number" ? snap.turnToolCount : 0,
      turnLiveToolName: snap?.turnLiveToolName ?? "",
      languageOpenTick: snap?.languageOpenTick ?? 0,
      picker: showsSession ? null : pickerInput(snap),
    };
  });
  const fsnap = snapshots[focused];
  const focusedInput: FocusedInput = {
    rawEnvelopes: fsnap?.rawEnvelopes ?? null,
    envelopesVersion: fsnap?.envelopesVersion ?? 0,
    topologyGraph: fsnap?.topologyGraph ?? null,
    language: fsnap?.language ?? null,
    ...pickerInput(fsnap),
  };
  return { focused, panes: paneInputs, focusedInput };
}

export function sameAppInputs(a: AppInputs, b: AppInputs): boolean {
  if (a.focused !== b.focused) return false;
  if (a.panes.length !== b.panes.length) return false;
  for (let i = 0; i < a.panes.length; i++) {
    const pa = a.panes[i];
    const pb = b.panes[i];
    if (
      pa.id !== pb.id ||
      pa.showsSession !== pb.showsSession ||
      pa.sessionId !== pb.sessionId ||
      pa.driver !== pb.driver ||
      pa.sessionName !== pb.sessionName ||
      pa.connection !== pb.connection ||
      pa.endedReason !== pb.endedReason ||
      pa.parkReason !== pb.parkReason ||
      pa.umSeq !== pb.umSeq ||
      pa.turnEndSeq !== pb.turnEndSeq ||
      pa.turnEndKind !== pb.turnEndKind ||
      pa.turnFailAtT !== pb.turnFailAtT ||
      pa.turnToolCount !== pb.turnToolCount ||
      pa.turnLiveToolName !== pb.turnLiveToolName ||
      pa.languageOpenTick !== pb.languageOpenTick ||
      !samePickerInput(pa.picker, pb.picker)
    )
      return false;
  }
  return sameFields(a.focusedInput, b.focusedInput);
}
