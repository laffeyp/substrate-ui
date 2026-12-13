// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/controller/run_controller.ts — the Presentation Model.
//
// One class holds the state and behavior every substrate-ui shell needs.
// Views subscribe to snapshot updates and call actions; nothing else.
// No DOM, no dc-runtime, no framework primitives — Views come and go, the
// controller stays.
//
// Corresponds to Fowler's Presentation Model / MVVM's ViewModel / Cockburn's
// hexagonal core. The `SubstrateClient` port keeps the transport swappable.

import type { AssayReport, AssayRow, SessionRow } from "./catalog/catalog_wire";
import type { RecordEnvelope } from "./record_view/record_types";
import type { PaneView, ViewStore } from "./pane_view";
import type { SubstrateClient, Unsubscribe } from "../transport/substrate_client";
import { emit as sddEmit } from "../instrumentation/signal_emitter";
import {
  RecordOpenedHow,
  Signal,
  TurnInterruptedTier,
  type SignalPayloads,
} from "../vocabulary/signals.gen";
import { RecordView } from "./record_view/record_view";
import { StreamFold } from "./stream_fold";
import { Catalog } from "./catalog/catalog";
import { RunListing } from "./run_record/run_listing";
import { KernelProjections } from "./projections/kernel_projections";
import { Input } from "./input/input";
import type { SendPreconditions, SendTurnOptions, TurnAttachment } from "./input/input";
import { SessionForm } from "./run_record/session_form";
import { ManifestEdit } from "./input/manifest_edit";
import { SlashCommands } from "./input/slash_commands";
import { Attach } from "./attach";
import type { OpenSessionRequest, RunResets } from "./attach";
import { SessionLifecycle } from "./run_record/session_lifecycle";
import type { SlashCatalogEntry } from "./input/slash_commands";

export type { OpenSessionRequest };

type Listener = (snap: PaneView) => void;

/** One typed signal the controller emits at a named call site. */
export interface ControllerEvent {
  tag: string;
  payload: Record<string, unknown>;
  at: number;
}

type EventListener = (ev: ControllerEvent) => void;

export class RunController implements ViewStore, SendPreconditions, RunResets {
  /** Each controller owns its collections. They grow in place (see `flushBatch`), so two
   *  controllers must never share the empty snapshot's arrays and maps. */
  private snap: PaneView;
  private readonly listeners = new Set<Listener>();
  private readonly eventListeners = new Set<EventListener>();
  /** What the row folds keep between envelopes. */
  private readonly recordView = new RecordView(this);
  /** The record stream and its fold. */
  private readonly fold: StreamFold;
  private readonly catalog: Catalog;
  private readonly work: RunListing;
  private readonly language: KernelProjections;
  private readonly turns: Input;
  private readonly picks: SessionForm;
  private readonly settings: ManifestEdit;
  private readonly slash: SlashCommands;
  private readonly attach: Attach;
  private readonly studio: SessionLifecycle;

  /** The pane this controller serves, set by PaneRegistry.spawn; stamped on every record it emits
   *  (vocabulary v0.7 record context). Null for a controller no registry spawned (tests, vm_smoke).
   */
  paneId: number | null = null;

  constructor(private readonly client: SubstrateClient) {
    this.fold = new StreamFold(this, this.client, this.recordView);
    this.catalog = new Catalog(this, this.client);
    this.work = new RunListing(this, this.client, this.fold, this.recordView.delegateCalls);
    this.language = new KernelProjections(this, this.client);
    this.turns = new Input(this, this.client, this.fold, this);
    this.settings = new ManifestEdit(this, this.client, this.fold);
    this.picks = new SessionForm(this, this.client, this.fold, this.catalog);
    this.studio = new SessionLifecycle(this, this.client);
    this.attach = new Attach(
      this,
      this.client,
      this,
      this.fold,
      this.recordView,
      this.work,
      this.language,
    );
    this.slash = new SlashCommands(this, this.fold, this.turns, this.settings, {
      endSession: (reason) => this.attach.endSession(reason),
      pickDriver: (name) => this.picks.pickDriver(name),
      loadLiveSessions: () => this.catalog.loadLiveSessions(),
      refreshLanguage: () => this.language.refreshLanguage(),
      refreshRuns: () => this.work.refreshRuns(),
      stopRun: (runId) => this.work.stopRun(runId),
    });
    this.fold.bindRows({
      store: this,
      port: this.fold,
      view: this.recordView,
      confirmations: this.turns,
      listing: this.work,
      projections: this.language,
    });
    this.snap = {
      ...this.attach.empty(),
      ...this.recordView.empty(),
      ...this.fold.empty(),
      ...this.turns.empty(),
      ...this.work.empty(),
      ...this.language.empty(),
      ...this.settings.empty(),
      ...this.picks.empty(),
      ...this.catalog.empty(),
      turnIndex: 0,
    };
  }

  // ── read side ────────────────────────────────────────────────────────
  snapshot(): PaneView {
    return this.snap;
  }

  subscribe(listener: Listener): Unsubscribe {
    this.listeners.add(listener);
    listener(this.snap);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Subscribe to typed events (`SESSION_OPEN_ACKED`,
   * `TURN_SUBMITTED`, etc.). Every shell that forwards to an SDD sink
   * plugs in here. Every emission fires at exactly one call site. */
  onEvent(listener: EventListener): Unsubscribe {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  emit<K extends Signal>(tag: K, payload: SignalPayloads[K]): void {
    // The tag and payload are typed from the vocabulary (web/vocabulary/signals.gen.ts).
    sddEmit(tag, payload, { pane_id: this.paneId });
    const event: ControllerEvent = { tag, payload, at: Date.now() };
    for (const listener of this.eventListeners) listener(event);
  }

  loadDriverRoster(): Promise<void> {
    return this.catalog.loadDriverRoster();
  }
  loadLiveSessions(): Promise<void> {
    return this.catalog.loadLiveSessions();
  }
  loadTopologyGraph(recordName: string): Promise<void> {
    return this.language.loadTopologyGraph(recordName);
  }
  loadAssays(): Promise<AssayRow[]> {
    return this.catalog.loadAssays();
  }
  loadAssayReport(name: string): Promise<AssayReport | null> {
    return this.catalog.loadAssayReport(name);
  }
  loadRecentWorkspaces(): Promise<void> {
    return this.catalog.loadRecentWorkspaces();
  }
  addWorkspace(path: string): Promise<void> {
    return this.catalog.addWorkspace(path);
  }
  loadSessionsByWorkspace(
    workspacePath: string,
    offset: number,
    limit: number,
  ): Promise<{ rows: SessionRow[]; total: number; offset: number; limit: number }> {
    return this.catalog.loadSessionsByWorkspace(workspacePath, offset, limit);
  }
  loadBundleRoster(): Promise<void> {
    return this.catalog.loadBundleRoster();
  }
  pickDriverVersion(driver: string, versionId: string | null): void {
    this.picks.pickDriverVersion(driver, versionId);
  }
  openSession(request?: OpenSessionRequest): Promise<void> {
    return this.attach.openSession(request);
  }
  refreshTasks(): Promise<void> {
    return this.work.refreshTasks();
  }
  refreshRuns(): Promise<void> {
    return this.work.refreshRuns();
  }
  refreshChildren(since?: number): Promise<void> {
    return this.work.refreshChildren(since);
  }
  stopRun(runId: string): Promise<void> {
    return this.work.stopRun(runId);
  }
  noteLine(text: string): void {
    this.fold.appendNote(text, true);
  }
  attachRun(recordRoot: string, topology: string, runId: string): Promise<void> {
    return this.attach.attachRun(recordRoot, topology, runId);
  }
  refreshLanguage(): void {
    this.language.refreshLanguage();
  }
  stopTask(taskId: string): Promise<void> {
    return this.work.stopTask(taskId);
  }
  sendTurn(text: string, opts?: SendTurnOptions): Promise<void> {
    return this.turns.sendTurn(text, opts);
  }
  attachRecordRoot(recordRoot: string, how: RecordOpenedHow): Promise<void> {
    return this.attach.attachRecordRoot(recordRoot, how);
  }
  openRecord(sessionId: string): Promise<void> {
    return this.attach.openRecord(sessionId);
  }
  attachExisting(sessionId: string): Promise<void> {
    return this.attach.attachExisting(sessionId);
  }
  endSession(reason?: string): Promise<void> {
    return this.attach.endSession(reason);
  }
  pickDriver(name: string): void {
    this.picks.pickDriver(name);
  }
  openAuthPrompt(cli: string): void {
    this.picks.openAuthPrompt(cli);
  }
  pickControls(length: string | null, tone: string | null): void {
    this.picks.pickControls(length, tone);
  }
  pickBundle(slug: string | null): void {
    this.picks.pickBundle(slug);
  }
  pickWorkspace(path: string | null): void {
    this.picks.pickWorkspace(path);
  }
  validateSpec(spec: Record<string, unknown>): Promise<{ valid: boolean; error?: string }> {
    return this.studio.validateSpec(spec);
  }
  buildSpec(
    spec: Record<string, unknown>,
  ): Promise<{ ok: boolean; run?: Record<string, unknown>; error?: string }> {
    return this.studio.buildSpec(spec);
  }
  submitLine(
    line: string,
    attachments?: TurnAttachment[],
    onRefused?: () => void,
  ): Promise<boolean> {
    return this.slash.submitLine(line, attachments, onRefused);
  }
  slashCatalog(): SlashCatalogEntry[] {
    return this.slash.slashCatalog();
  }
  nameSession(newName: string): Promise<void> {
    return this.settings.nameSession(newName);
  }
  setControl(field: "guidance" | "length" | "tone" | "handoff", value: string): Promise<void> {
    return this.settings.setControl(field, value);
  }
  setLanguage(on: boolean): Promise<void> {
    return this.settings.setLanguage(on);
  }
  setThink(value: "on" | "off" | "auto"): Promise<void> {
    return this.settings.setThink(value);
  }
  setReasoningEffort(level: string): Promise<void> {
    return this.settings.setReasoningEffort(level);
  }
  guidanceLevel(): string | null {
    return this.settings.guidanceLevel();
  }
  renameSession(newName: string): Promise<void> {
    return this.settings.renameSession(newName);
  }
  interruptTurn(tier?: TurnInterruptedTier, recordRoot?: string): Promise<void> {
    return this.turns.interruptTurn(tier, recordRoot);
  }

  disconnect(): void {
    this.fold.disconnect();
    this.work.dispose();
    this.language.dispose();
    this.attach.dispose();
    this.listeners.clear();
  }

  // ── internal ────────────────────────────────────────────────────────
  private handleEnvelope(sessionId: string, env: RecordEnvelope): void {
    this.fold.handleEnvelope(sessionId, env);
  }

  async ensureOpen(): Promise<void> {
    if (!this.snap.sessionId) await this.attach.openSession();
  }

  resumeIfEnded(): void {
    const sessionId = this.snap.sessionId;
    // Resuming an ended session: reopen the stream after the last seq we
    // hold (past the old RunFinalised, so the server keeps it open) before
    // the turn posts, so the resumed turn streams in live.
    if (sessionId && this.recordView.clearEnded()) this.fold.attachStream(sessionId);
  }

  turnSent(): void {
    this.recordView.noteTurnSent();
  }

  /** Drain the envelope queue in one pass, then fire listeners once (see `StreamFold.drainBatch`).
   */
  drainBatch(): void | Promise<void> {
    return this.fold.drainBatch();
  }

  resetRun(nextSessionId: string | null, own: Partial<PaneView>): void {
    this.patch({ ...this.resetParts(nextSessionId), ...own });
  }

  redrawRecord(sessionId: string): void {
    this.resetParts(sessionId);
    this.patch(this.recordView.emptyDrawn());
  }

  private resetParts(nextSessionId: string | null): Partial<PaneView> {
    this.fold.reset();
    return {
      ...this.recordView.reset(),
      ...this.turns.reset(nextSessionId),
      ...this.work.reset(),
      ...this.language.reset(),
      ...this.settings.reset(),
      ...this.attach.reset(),
    };
  }

  patch(delta: Partial<PaneView>): void {
    const next = { ...this.snap, ...delta };
    // A patch that replaces a collection raises its version, as a batch's append does at its flush.
    if (delta.rawEnvelopes !== undefined) next.envelopesVersion = this.snap.envelopesVersion + 1;
    if (delta.transcript !== undefined) next.transcriptVersion = this.snap.transcriptVersion + 1;
    if (delta.progressByCallId !== undefined) next.progressVersion = this.snap.progressVersion + 1;
    if (delta.resultByCallId !== undefined) next.resultsVersion = this.snap.resultsVersion + 1;
    if (delta.nextTurnIndex !== undefined || delta.recordTurnIndex !== undefined)
      next.turnIndex = Math.max(next.nextTurnIndex, next.recordTurnIndex);
    this.snap = next;
    if (!this.fold.draining) {
      for (const listener of this.listeners) listener(this.snap);
    }
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) listener(this.snap);
  }
}
