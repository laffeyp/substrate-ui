// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// src/renderer/controller/run_controller.ts — the Presentation Model.
//
// One class holds the state and behavior every substrate-ui shell needs.
// Views subscribe to snapshot updates and call actions; nothing else.
// No DOM, no dc-runtime, no framework primitives — Views come and go, the
// controller stays.
//
// Corresponds to Fowler's Presentation Model / MVVM's ViewModel / Cockburn's
// hexagonal core. The `SubstrateClient` port keeps the transport swappable.

import type { TranscriptPort } from "./record_view/record_types";
import type { PaneView, ViewStore } from "./pane_view";
import type { SubstrateClient, Unsubscribe } from "../transport/substrate_client";
import { emit as sddEmit } from "../instrumentation/signal_emitter";
import { Signal, type SignalPayloads } from "../vocabulary/signals.gen";
import { RecordView } from "./record_view/record_view";
import { StreamFold } from "./stream_fold";
import { Catalog } from "./catalog/catalog";
import { RunListing } from "./run_record/run_listing";
import { KernelProjections } from "./projections/kernel_projections";
import { Input } from "./input/input";
import type { SendPreconditions } from "./input/input";
import { SessionForm } from "./run_record/session_form";
import { ManifestEdit } from "./input/manifest_edit";
import { SlashCommands } from "./input/slash_commands";
import { Attach } from "./attach";
import type { OpenSessionRequest, RunResets } from "./attach";
import { SessionLifecycle } from "./run_record/session_lifecycle";

export type { OpenSessionRequest };

type Listener = (snap: PaneView) => void;

export interface ControllerEvent {
  tag: string;
  payload: Record<string, unknown>;
  at: number;
}

type EventListener = (ev: ControllerEvent) => void;

export class RunController implements ViewStore, SendPreconditions, RunResets {
  private snap: PaneView;
  private readonly listeners = new Set<Listener>();
  private readonly eventListeners = new Set<EventListener>();
  private readonly recordView = new RecordView(this);
  private readonly fold: StreamFold;
  readonly port: TranscriptPort;
  readonly catalog: Catalog;
  readonly listing: RunListing;
  readonly projections: KernelProjections;
  readonly input: Input;
  readonly form: SessionForm;
  readonly manifest: ManifestEdit;
  readonly commands: SlashCommands;
  readonly attach: Attach;
  readonly lifecycle: SessionLifecycle;

  paneId: number | null = null;

  constructor(private readonly client: SubstrateClient) {
    this.fold = new StreamFold(this, this.client, this.recordView);
    this.port = this.fold;
    this.catalog = new Catalog(this, this.client);
    this.listing = new RunListing(this, this.client, this.fold, this.recordView.delegateCalls);
    this.projections = new KernelProjections(this, this.client);
    this.input = new Input(this, this.client, this.fold, this);
    this.manifest = new ManifestEdit(this, this.client, this.fold);
    this.form = new SessionForm(this, this.client, this.fold, this.catalog);
    this.lifecycle = new SessionLifecycle(this, this.client);
    this.attach = new Attach(
      this,
      this.client,
      this,
      this.fold,
      this.recordView,
      this.listing,
      this.projections,
      this.manifest,
      this.input,
    );
    this.commands = new SlashCommands(this, this.fold, this.input, this.manifest, {
      endSession: (reason) => this.attach.endSession(reason),
      pickDriver: (name) => this.form.pickDriver(name),
      pickDriverVersion: (driver, versionId) => this.form.pickDriverVersion(driver, versionId),
      loadLiveSessions: () => this.catalog.loadLiveSessions(),
      refreshLanguage: () => this.projections.refreshLanguage(),
      refreshRuns: () => this.listing.refreshRuns(),
      stopRun: (runId) => this.listing.stopRun(runId),
    });
    this.fold.onCaughtUp = () =>
      this.form.offerSignInAfterRefusal(this.recordView.takeSignInRefusal());
    this.fold.bindRows({
      store: this,
      port: this.fold,
      view: this.recordView,
      confirmations: this.input,
      listing: this.listing,
      projections: this.projections,
      manifest: this.manifest,
    });
    this.snap = {
      ...this.attach.empty(),
      ...this.recordView.empty(),
      ...this.fold.empty(),
      ...this.input.empty(),
      ...this.listing.empty(),
      ...this.projections.empty(),
      ...this.manifest.empty(),
      ...this.form.empty(),
      ...this.catalog.empty(),
      turnIndex: 0,
    };
  }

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

  onEvent(listener: EventListener): Unsubscribe {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  emit<K extends Signal>(tag: K, payload: SignalPayloads[K]): void {
    sddEmit(tag, payload, { pane_id: this.paneId });
    const event: ControllerEvent = { tag, payload, at: Date.now() };
    for (const listener of this.eventListeners) listener(event);
  }

  disconnect(): void {
    this.fold.disconnect();
    this.listing.dispose();
    this.projections.dispose();
    this.attach.dispose();
    this.listeners.clear();
  }

  async ensureOpen(): Promise<void> {
    if (!this.snap.sessionId) await this.attach.openSession();
  }

  resumeIfEnded(): void {
    const sessionId = this.snap.sessionId;
    if (sessionId && this.recordView.clearEnded()) this.fold.follower.attach(sessionId);
  }

  turnSent(): void {
    this.recordView.noteTurnSent();
  }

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
      ...this.input.reset(nextSessionId),
      ...this.listing.reset(),
      ...this.projections.reset(),
      ...this.manifest.reset(),
      ...this.attach.reset(),
    };
  }

  patch(delta: Partial<PaneView>): void {
    const next = { ...this.snap, ...delta };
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
