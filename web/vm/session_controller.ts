// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/vm/session_controller.ts — the Presentation Model.
//
// One class holds the state and behavior every substrate-ui shell needs.
// Views subscribe to snapshot updates and call actions; nothing else.
// No DOM, no dc-runtime, no framework primitives — Views come and go, the
// controller stays.
//
// Corresponds to Fowler's Presentation Model / MVVM's ViewModel / Cockburn's
// hexagonal core. The `SubstrateClient` port keeps the transport swappable.

import type {
  AssayReport,
  AssayRow,
  RecordEnvelope,
  Snapshot,
  SessionRow,
} from "./types";
import type { SubstrateClient, Unsubscribe } from "./client";
import { emit as sddEmit } from "./instrumentation/sdd";
import { RecordOpenedHow, Signal, TurnInterruptedTier, type SignalPayloads } from "./signals.gen";
import { EMPTY_SNAPSHOT } from "./controller/empty_snapshot";
import { RowState } from "./controller/host";
import type { RowHost, SendTurnOptions, SnapshotHost, TurnAttachment } from "./controller/host";
import { StreamFold } from "./controller/stream_fold";
import { CatalogReads } from "./controller/catalog_reads";
import { SessionWork } from "./controller/session_work";
import { Language } from "./controller/language";
import { Turns } from "./controller/turns";
import { Attach } from "./controller/attach";
import { Picks } from "./controller/picks";
import { Settings } from "./controller/settings";
import { Slash } from "./controller/slash";
import type { SlashCatalogEntry } from "./controller/slash";
import type { OpenSessionRequest } from "./controller/attach";

export type { OpenSessionRequest };

type Listener = (snap: Snapshot) => void;

/** One typed signal the controller emits at a named call site. */
export interface ControllerEvent {
  tag: string;
  payload: Record<string, unknown>;
  at: number;
}

type EventListener = (ev: ControllerEvent) => void;

export class SessionController {
  /** Each controller owns its collections. They grow in place (see `flushBatch`), so two controllers
   *  must never share the empty snapshot's arrays and maps. */
  private snap: Snapshot = { ...EMPTY_SNAPSHOT, transcript: [], rawEnvelopes: [], progressByCallId: {}, resultByCallId: {} };
  private readonly listeners = new Set<Listener>();
  private readonly eventListeners = new Set<EventListener>();
  /** What the row folds keep between envelopes. */
  private rowState = new RowState();
  /** What a row fold may do to this controller. */
  private readonly rowHost: RowHost;
  /** The record stream and its fold. */
  private readonly fold: StreamFold;
  private readonly catalog: CatalogReads;
  private readonly work: SessionWork;
  private readonly language: Language;
  private readonly turns: Turns;
  private readonly attach: Attach;
  private readonly picks: Picks;
  private readonly settings: Settings;
  private readonly slash: Slash;

  /** The pane this controller serves, set by PaneRegistry.spawn; stamped on every record it emits
   *  (vocabulary v0.7 record context). Null for a controller no registry spawned (tests, vm_smoke). */
  paneId: number | null = null;

  constructor(private readonly client: SubstrateClient) {
    const base: SnapshotHost = {
      snapshot: () => this.snap,
      patch: (delta) => this.patch(delta),
      emit: <K extends Signal>(tag: K, payload: SignalPayloads[K]) => this.emit(tag, payload),
      client: this.client,
      paneId: () => this.paneId,
    };
    this.catalog = new CatalogReads(base);
    this.work = new SessionWork({
      ...base,
      delegateCalls: () => this.rowState.delegateCalls,
      controlRow: (text, refused) => this.settings.controlRow(text, refused),
    });
    this.language = new Language({ ...base, controlRow: (text, refused) => this.settings.controlRow(text, refused) });
    this.turns = new Turns({
      ...base,
      controlRow: (text, refused) => this.settings.controlRow(text, refused),
      openSession: () => this.openSession(),
      attachStream: (sessionId) => this.fold.attachStream(sessionId),
      appendTranscript: (row) => this.fold.appendTranscript(row),
    });
    this.slash = new Slash({
      ...base,
      appendTranscript: (row) => this.fold.appendTranscript(row),
      controlRow: (text, refused) => this.settings.controlRow(text, refused),
      endSession: (reason) => this.attach.endSession(reason),
      pickDriver: (name) => this.picks.pickDriver(name),
      renameSession: (newName) => this.settings.renameSession(newName),
      setControl: (field, value) => this.settings.setControl(field, value),
      guidanceLevel: () => this.settings.guidanceLevel(),
      setThink: (value) => this.settings.setThink(value),
      setReasoningEffort: (level) => this.settings.setReasoningEffort(level),
      sendTurn: (text, opts) => this.turns.sendTurn(text, opts),
      loadLiveSessions: () => this.catalog.loadLiveSessions(),
      interruptTurn: () => this.turns.interruptTurn(),
      refreshLanguage: () => this.language.refreshLanguage(),
      refreshRuns: () => this.work.refreshRuns(),
      stopRun: (runId) => this.work.stopRun(runId),
    });
    this.settings = new Settings({ ...base, appendTranscript: (row) => this.fold.appendTranscript(row) });
    this.picks = new Picks({
      ...base,
      cliLoginSupported: () => this.catalog.cliLoginSupported,
      appendTranscript: (row) => this.fold.appendTranscript(row),
    });
    this.attach = new Attach({
      ...base,
      resetFold: () => this.fold.reset(),
      closeStream: () => this.fold.closeStream(),
      cancelReconnect: () => this.fold.cancelReconnect(),
      attachStream: (sessionId) => this.fold.attachStream(sessionId),
      bindStream: (unsubscribe) => this.fold.bindStream(unsubscribe),
      handleEnvelope: (sessionId, env) => this.handleEnvelope(sessionId, env),
      refreshRuns: () => this.refreshRuns(),
      loadTopologyGraph: (sessionId) => this.loadTopologyGraph(sessionId),
      refreshLanguage: () => this.refreshLanguage(),
      waitingEchoes: this.turns.waitingEchoes,
      rowState: this.rowState,
      childrenSeen: this.work.childrenSeen,
    });
    this.fold = new StreamFold({
      snapshot: () => this.snap,
      replaceSnapshot: (next) => { this.snap = next; },
      patch: (delta) => this.patch(delta),
      emit: <K extends Signal>(tag: K, payload: SignalPayloads[K]) => this.emit(tag, payload),
      notifyListeners: () => this.notifyListeners(),
      client: this.client,
      paneId: () => this.paneId,
      rowHost: () => this.rowHost,
      rowState: this.rowState,
      pendingAck: () => this.turns.ackPending,
      clearPendingAck: () => { this.turns.ackPending = null; },
    });
    this.rowHost = {
      snapshot: () => this.snap,
      patch: (delta) => this.patch(delta),
      emit: <K extends Signal>(tag: K, payload: SignalPayloads[K]) => this.emit(tag, payload),
      appendTranscript: (row) => this.fold.appendTranscript(row),
      progress: (key, chunk, eof) => this.fold.writeProgress(key, chunk, eof),
      sealProgress: (key) => this.fold.sealProgress(key),
      refreshChildren: (since) => this.refreshChildren(since),
      refreshTasks: () => this.refreshTasks(),
      refreshRuns: () => this.refreshRuns(),
      refreshLanguage: () => this.refreshLanguage(),
      loadTopologyGraph: (sessionId) => this.loadTopologyGraph(sessionId),
      ended: (sessionId) => { this.attach.endedEmittedFor = sessionId; },
      waitingEchoes: this.turns.waitingEchoes,
      saveWarnings: this.turns.saveWarnings,
      rowSeqs: this.fold.rowSeqs,
    };
  }

  // ── read side ────────────────────────────────────────────────────────
  snapshot(): Snapshot { return this.snap; }

  subscribe(listener: Listener): Unsubscribe {
    this.listeners.add(listener);
    listener(this.snap);
    return () => { this.listeners.delete(listener); };
  }

  /** Subscribe to typed events (`SESSION_OPEN_ACKED`,
   * `TURN_SUBMITTED`, etc.). Every shell that forwards to an SDD sink
   * plugs in here. Every emission fires at exactly one call site. */
  onEvent(listener: EventListener): Unsubscribe {
    this.eventListeners.add(listener);
    return () => { this.eventListeners.delete(listener); };
  }

  private emit<K extends Signal>(tag: K, payload: SignalPayloads[K]): void {
    // The tag and payload are typed from the vocabulary (web/vm/signals.gen.ts).
    sddEmit(tag, payload, { pane_id: this.paneId });
    const event: ControllerEvent = { tag, payload, at: Date.now() };
    for (const listener of this.eventListeners) listener(event);
  }

  // ── boot loaders ────────────────────────────────────────────────────
  loadDriverRoster(): Promise<void> { return this.catalog.loadDriverRoster(); }
  loadLiveSessions(): Promise<void> { return this.catalog.loadLiveSessions(); }
  loadTopologyGraph(recordName: string): Promise<void> { return this.catalog.loadTopologyGraph(recordName); }
  loadAssays(): Promise<AssayRow[]> { return this.catalog.loadAssays(); }
  loadAssayReport(name: string): Promise<AssayReport | null> { return this.catalog.loadAssayReport(name); }
  loadRecentWorkspaces(): Promise<void> { return this.catalog.loadRecentWorkspaces(); }
  addWorkspace(path: string): Promise<void> { return this.catalog.addWorkspace(path); }
  loadSessionsByWorkspace(workspacePath: string, offset: number, limit: number): Promise<{ rows: SessionRow[]; total: number; offset: number; limit: number }> {
    return this.catalog.loadSessionsByWorkspace(workspacePath, offset, limit);
  }
  loadBundleRoster(): Promise<void> { return this.catalog.loadBundleRoster(); }

  pickDriverVersion(driver: string, versionId: string | null): void { this.picks.pickDriverVersion(driver, versionId); }

  // ── session lifecycle ───────────────────────────────────────────────
  openSession(request?: OpenSessionRequest): Promise<void> { return this.attach.openSession(request); }

  refreshTasks(): Promise<void> { return this.work.refreshTasks(); }

  refreshRuns(): Promise<void> { return this.work.refreshRuns(); }

  refreshChildren(since?: number): Promise<void> { return this.work.refreshChildren(since); }

  stopRun(runId: string): Promise<void> { return this.work.stopRun(runId); }

  noteLine(text: string): void { this.settings.noteLine(text); }

  attachRun(recordRoot: string, topology: string, runId: string): Promise<void> { return this.attach.attachRun(recordRoot, topology, runId); }

  refreshLanguage(): void { this.language.refreshLanguage(); }

  stopTask(taskId: string): Promise<void> { return this.work.stopTask(taskId); }

  sendTurn(text: string, opts?: SendTurnOptions): Promise<void> { return this.turns.sendTurn(text, opts); }

  attachRecordRoot(recordRoot: string, how: RecordOpenedHow): Promise<void> { return this.attach.attachRecordRoot(recordRoot, how); }

  openRecord(sessionId: string): Promise<void> { return this.attach.openRecord(sessionId); }

  attachExisting(sessionId: string): Promise<void> { return this.attach.attachExisting(sessionId); }

  endSession(reason?: string): Promise<void> { return this.attach.endSession(reason); }

  pickDriver(name: string): void { this.picks.pickDriver(name); }

  openAuthPrompt(cli: string): void { this.picks.openAuthPrompt(cli); }

  pickControls(length: string | null, tone: string | null): void { this.picks.pickControls(length, tone); }

  pickBundle(slug: string | null): void { this.picks.pickBundle(slug); }

  pickWorkspace(path: string | null): void { this.picks.pickWorkspace(path); }

  /** Post an authored topology spec to /api/validate. Returns
   * {valid, error?} the server produced. Emits the SPEC_VALIDATE
   * pair so parity harnesses can see the round trip. */
  async validateSpec(spec: Record<string, unknown>): Promise<{ valid: boolean; error?: string }> {
    const name = typeof spec.name === "string" ? spec.name : "";
    this.emit(Signal.SPEC_VALIDATE_REQUESTED, name ? { topology_name: name } : {});
    const result = await this.client.fetchJson<{ valid: boolean; error?: string }>("/api/validate", { method: "POST", body: spec });
    if (!result.ok) {
      const err = `validate: ${result.detail}`;
      this.emit(Signal.SPEC_VALIDATED, { valid: false, error: err });
      return { valid: false, error: err };
    }
    const r = result.data;
    if (r.valid) this.emit(Signal.SPEC_VALIDATED, { valid: true });
    else this.emit(Signal.SPEC_VALIDATED, { valid: false, error: String(r.error ?? "") });
    return { valid: !!r.valid, error: r.error };
  }

  /** Post an authored topology spec to /api/build. Validates first
   * so a bad spec never reaches the runtime. Returns whatever the
   * server produced on success or an error string. Emits the SPEC_BUILD
   * pair or SPEC_BUILD_REJECTED. */
  async buildSpec(spec: Record<string, unknown>): Promise<{ ok: boolean; run?: Record<string, unknown>; error?: string }> {
    const name = typeof spec.name === "string" ? spec.name : "";
    this.emit(Signal.SPEC_BUILD_REQUESTED, name ? { topology_name: name } : {});
    const v = await this.client.fetchJson<{ valid: boolean; error?: string }>("/api/validate", { method: "POST", body: spec });
    if (!v.ok || !v.data.valid) {
      const err = !v.ok ? `validate: ${v.detail}` : String(v.data.error ?? "invalid spec");
      this.emit(Signal.SPEC_BUILD_REJECTED, { reason: err });
      return { ok: false, error: err };
    }
    const r = await this.client.fetchJson<Record<string, unknown>>("/api/build", { method: "POST", body: spec });
    if (!r.ok) {
      const err = `build: ${r.detail}`;
      this.emit(Signal.SPEC_BUILD_REJECTED, { reason: err });
      return { ok: false, error: err };
    }
    const run = r.data;
    const unfired = Array.isArray(run.unfired_triggers) ? run.unfired_triggers : [];
    this.emit(Signal.SPEC_BUILT, {
      run_name: String(run.name ?? ""),
      status: String(run.status ?? "unknown"),
      ...(unfired.length ? { unfired_triggers_count: unfired.length } : {}),
    });
    return { ok: true, run };
  }

  submitLine(line: string, attachments?: TurnAttachment[], onRefused?: () => void): Promise<boolean> { return this.slash.submitLine(line, attachments, onRefused); }

  slashCatalog(): SlashCatalogEntry[] { return this.slash.slashCatalog(); }

  nameSession(newName: string): Promise<void> { return this.settings.nameSession(newName); }

  setControl(field: "guidance" | "length" | "tone" | "handoff", value: string): Promise<void> { return this.settings.setControl(field, value); }

  setLanguage(on: boolean): Promise<void> { return this.language.setLanguage(on); }

  setThink(value: "on" | "off" | "auto"): Promise<void> { return this.settings.setThink(value); }

  setReasoningEffort(level: string): Promise<void> { return this.settings.setReasoningEffort(level); }

  guidanceLevel(): string | null { return this.settings.guidanceLevel(); }

  renameSession(newName: string): Promise<void> { return this.settings.renameSession(newName); }

  interruptTurn(tier?: TurnInterruptedTier, recordRoot?: string): Promise<void> { return this.turns.interruptTurn(tier, recordRoot); }

  disconnect(): void {
    this.fold.disconnect();
    this.listeners.clear();
  }

  // ── internal ────────────────────────────────────────────────────────
  private handleEnvelope(sessionId: string, env: RecordEnvelope): void { this.fold.handleEnvelope(sessionId, env); }

  /** Drain the envelope queue in one pass, then fire listeners once (see `StreamFold.drainBatch`). */
  drainBatch(): void | Promise<void> { return this.fold.drainBatch(); }

  private patch(delta: Partial<Snapshot>): void {
    const next = { ...this.snap, ...delta };
    // A patch that replaces a collection raises its version, as a batch's append does at its flush.
    if (delta.rawEnvelopes !== undefined) next.envelopesVersion = this.snap.envelopesVersion + 1;
    if (delta.transcript !== undefined) next.transcriptVersion = this.snap.transcriptVersion + 1;
    if (delta.progressByCallId !== undefined) next.progressVersion = this.snap.progressVersion + 1;
    if (delta.resultByCallId !== undefined) next.resultsVersion = this.snap.resultsVersion + 1;
    this.snap = next;
    if (!this.fold.draining) {
      for (const listener of this.listeners) listener(this.snap);
    }
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) listener(this.snap);
  }
}
