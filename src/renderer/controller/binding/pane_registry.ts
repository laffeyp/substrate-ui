// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// src/renderer/controller/binding/pane_registry.ts — the pane→controller map.
//
// One RunController per session. Panes are pure View concerns and
// route their reads/writes through the registry to a controller. The
// registry also exposes back-compat proxy methods so shell code that
// used `window.__vm.<action>` before the split-pane change keeps
// working: those calls now go to the ACTIVE pane's controller.

import { RunController } from "../run_controller";
import type { SubstrateClient } from "../../transport/substrate_client";
import type { ControllerEvent, OpenSessionRequest } from "../run_controller";
import type { AssayReport, AssayRow } from "../catalog/catalog_wire";
import type { PaneView } from "../pane_view";
import { TurnInterruptedTier, type RecordOpenedHow } from "../../vocabulary/signals.gen";

function paneLink(paneId: number, op: "open" | "close"): void {
  if (typeof window === "undefined") return;
  try {
    (
      window as unknown as { native?: { paneLink?: (id: number, op: "open" | "close") => void } }
    ).native?.paneLink?.(paneId, op);
  } catch {}
}

export interface PaneRegistryDeps {
  makeClient: (paneId: number) => SubstrateClient;
  releaseClient?: (paneId: number) => void;
}

export interface PaneEvent extends ControllerEvent {
  paneId: number;
}

type PaneListener = (paneId: number, snap: PaneView) => void;
type PaneEventListener = (ev: PaneEvent) => void;

export class PaneRegistry {
  private byPane = new Map<number, RunController>();
  private paneListeners = new Set<PaneListener>();
  private paneEventListeners = new Set<PaneEventListener>();
  private activePaneId: number | null = null;

  constructor(private readonly deps: PaneRegistryDeps) {}

  spawn(paneId: number): RunController {
    const existing = this.byPane.get(paneId);
    if (existing) return existing;
    const controller = new RunController(this.deps.makeClient(paneId));
    controller.paneId = paneId;
    controller.subscribe((snap) => {
      for (const l of this.paneListeners) l(paneId, snap);
    });
    controller.onEvent((ev) => {
      const tagged: PaneEvent = { ...ev, paneId };
      for (const l of this.paneEventListeners) l(tagged);
    });
    this.byPane.set(paneId, controller);
    paneLink(paneId, "open");
    if (this.activePaneId === null) this.activePaneId = paneId;
    return controller;
  }

  get(paneId: number): RunController | undefined {
    return this.byPane.get(paneId);
  }

  drop(paneId: number): void {
    const controller = this.byPane.get(paneId);
    if (!controller) return;
    controller.disconnect();
    this.byPane.delete(paneId);
    paneLink(paneId, "close");
    this.deps.releaseClient?.(paneId);
    if (this.activePaneId === paneId) {
      const first = this.byPane.keys().next();
      this.activePaneId = first.done ? null : first.value;
    }
  }

  setActive(paneId: number): void {
    if (this.byPane.has(paneId)) this.activePaneId = paneId;
  }

  active(): RunController {
    if (this.activePaneId === null) return this.spawn(1);
    const c = this.byPane.get(this.activePaneId);
    return c ?? this.spawn(1);
  }

  subscribe(listener: PaneListener): () => void {
    this.paneListeners.add(listener);
    for (const [paneId, controller] of this.byPane) listener(paneId, controller.snapshot());
    return () => {
      this.paneListeners.delete(listener);
    };
  }

  onEvent(listener: PaneEventListener): () => void {
    this.paneEventListeners.add(listener);
    return () => {
      this.paneEventListeners.delete(listener);
    };
  }

  paneIds(): number[] {
    return Array.from(this.byPane.keys());
  }

  snapshot(): PaneView {
    return this.active().snapshot();
  }
  loadDriverRoster(): Promise<void> {
    return this.active().catalog.loadDriverRoster();
  }
  loadLiveSessions(): Promise<void> {
    return this.active().catalog.loadLiveSessions();
  }
  loadRecentWorkspaces(): Promise<void> {
    return this.active().catalog.loadRecentWorkspaces();
  }
  loadAssays(): Promise<AssayRow[]> {
    return this.active().catalog.loadAssays();
  }
  loadAssayReport(name: string): Promise<AssayReport | null> {
    return this.active().catalog.loadAssayReport(name);
  }
  addWorkspace(path: string): Promise<void> {
    return this.active().catalog.addWorkspace(path);
  }
  loadSessionsByWorkspace(path: string, offset: number, limit: number) {
    return this.active().catalog.loadSessionsByWorkspace(path, offset, limit);
  }
  loadBundleRoster(): Promise<void> {
    return this.active().catalog.loadBundleRoster();
  }
  openSession(req?: OpenSessionRequest): Promise<void> {
    return this.active().attach.openSession(req);
  }
  sendTurn(text: string): Promise<void> {
    return this.active().input.sendTurn(text);
  }
  submitLine(text: string): Promise<boolean> {
    return this.active().commands.submitLine(text);
  }
  endSession(reason: string): Promise<void> {
    return this.active().attach.endSession(reason);
  }
  attachExisting(id: string): Promise<void> {
    return this.active().attach.attachExisting(id);
  }
  attachRecordRoot(recordRoot: string, how: RecordOpenedHow): Promise<void> {
    return this.active().attach.attachRecordRoot(recordRoot, how);
  }
  pickDriver(name: string): void {
    this.active().form.pickDriver(name);
  }
  pickDriverVersion(driver: string, versionId: string | null): void {
    this.active().form.pickDriverVersion(driver, versionId);
  }
  pickBundle(slug: string | null): void {
    this.active().form.pickBundle(slug);
  }
  pickControls(length: string | null, tone: string | null): void {
    this.active().form.pickControls(length, tone);
  }
  pickWorkspace(path: string | null): void {
    this.active().form.pickWorkspace(path);
  }
  interruptTurn(
    tier: TurnInterruptedTier = TurnInterruptedTier.HARD,
    recordRoot?: string,
  ): Promise<void> {
    return this.active().input.interruptTurn(tier, recordRoot);
  }
  validateSpec(spec: Record<string, unknown>): Promise<{ valid: boolean; error?: string }> {
    return this.active().lifecycle.validateSpec(spec);
  }
  buildSpec(
    spec: Record<string, unknown>,
  ): Promise<{ ok: boolean; run?: Record<string, unknown>; error?: string }> {
    return this.active().lifecycle.buildSpec(spec);
  }
}
