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
import { setToolOutputMode, toggleToolOutputMode } from "./tool_output_mode";
import { GUIDANCE_LEVEL_BUNDLES, HANDOFF_DEFAULT, HandoffPosition, LENGTH_DEFAULT, LengthPosition, TONE_DEFAULT, TonePosition } from "./controls.gen";
import { RecordOpenedHow, SessionRenamedOutcome, Signal, TurnInterruptedTier, type SignalPayloads, ToolOutputModeSetCause } from "./signals.gen";
import { EMPTY_SNAPSHOT } from "./controller/empty_snapshot";
import { RowState } from "./controller/host";
import type { RowHost, SendTurnOptions, SnapshotHost } from "./controller/host";
import { StreamFold } from "./controller/stream_fold";
import { CatalogReads } from "./controller/catalog_reads";
import { SessionWork } from "./controller/session_work";
import { Language } from "./controller/language";
import { Turns } from "./controller/turns";
import { Attach } from "./controller/attach";
import type { OpenSessionRequest } from "./controller/attach";

/** One slash command. */
interface SlashCommand {
  names: string[];
  usage: string;
  about: string;
  choices?: readonly string[];
  current?: () => string;
  run: (rest: string) => Promise<void> | void;
}

/** A slash command as the menu reads it. */
export interface SlashCatalogEntry {
  name: string;
  aliases: string[];
  usage: string;
  about: string;
  choices: string[] | null;
  current: string | null;
}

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
      controlRow: (text, refused) => this.controlRow(text, refused),
    });
    this.language = new Language({ ...base, controlRow: (text, refused) => this.controlRow(text, refused) });
    this.turns = new Turns({
      ...base,
      controlRow: (text, refused) => this.controlRow(text, refused),
      openSession: () => this.openSession(),
      attachStream: (sessionId) => this.fold.attachStream(sessionId),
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

  /** Record which model version to run for a CLI. The
   *  choice is scoped by CLI name because two CLIs may share a version
   *  id ("gpt-5" is a codex value AND a cursor-agent value). openSession
   *  reads snap.driverVersion[driver] and folds it into
   *  driver_params.driver_version. Passing null clears the pick and the
   *  server falls back to the CLI's default_version. */
  pickDriverVersion(driver: string, versionId: string | null): void {
    const next = { ...this.snap.driverVersion };
    if (versionId == null) delete next[driver];
    else next[driver] = versionId;
    this.patch({ driverVersion: next });
    this.emit(Signal.DRIVER_VERSION_PICKED, { driver, version: versionId });
  }

  // ── session lifecycle ───────────────────────────────────────────────
  openSession(request?: OpenSessionRequest): Promise<void> { return this.attach.openSession(request); }

  refreshTasks(): Promise<void> { return this.work.refreshTasks(); }

  refreshRuns(): Promise<void> { return this.work.refreshRuns(); }

  refreshChildren(since?: number): Promise<void> { return this.work.refreshChildren(since); }

  stopRun(runId: string): Promise<void> { return this.work.stopRun(runId); }

  /** A line in this pane's transcript from the shell (a run pane that could not open). */
  noteLine(text: string): void { this.controlRow(text, true); }

  attachRun(recordRoot: string, topology: string, runId: string): Promise<void> { return this.attach.attachRun(recordRoot, topology, runId); }

  refreshLanguage(): void { this.language.refreshLanguage(); }

  stopTask(taskId: string): Promise<void> { return this.work.stopTask(taskId); }

  sendTurn(text: string, opts?: SendTurnOptions): Promise<void> { return this.turns.sendTurn(text, opts); }

  attachRecordRoot(recordRoot: string, how: RecordOpenedHow): Promise<void> { return this.attach.attachRecordRoot(recordRoot, how); }

  openRecord(sessionId: string): Promise<void> { return this.attach.openRecord(sessionId); }

  attachExisting(sessionId: string): Promise<void> { return this.attach.attachExisting(sessionId); }

  endSession(reason?: string): Promise<void> { return this.attach.endSession(reason); }

  pickDriver(name: string): void {
    // The picker freeze gates the UI dropdown (toggleDd), not this
    // method. The /model slash command calls pickDriver mid-session
    // and must always patch the driver and emit DRIVER_PICKED.
    // AuthPromptCard rows are swept only before a session is bound; a
    // mid-session switch cannot fire the card (guarded below).
    if (!this.snap.sessionId) {
      const swept = this.snap.transcript.filter((row) => row.kind !== "AuthPrompt");
      this.patch({ driver: name, transcript: swept });
    } else {
      this.patch({ driver: name });
    }
    this.emit(Signal.DRIVER_PICKED, { driver: name });
    // Auth card only fires pre-session for CLIs whose login flow fits
    // the AuthPromptCard shape.
    if (!this.snap.sessionId && this.catalog.cliLoginSupported.includes(name)) {
      this.maybeOpenAuthPrompt(name);
    }
  }

  private async maybeOpenAuthPrompt(cli: string): Promise<void> {
    try {
      const res = await this.client.fetchJson<{ authed: boolean | null }>(
        `/api/cli/${encodeURIComponent(cli)}/status`,
      );
      // CLI_STATUS_CHECKED: authed is null when the probe gave no answer.
      this.emit(Signal.CLI_STATUS_CHECKED, { driver: cli, authed: res.ok ? res.data.authed : null });
      if (!res.ok) return;
      if (res.data.authed === false) this.openAuthPrompt(cli);
    } catch {
      // status probe unreachable — no card
      this.emit(Signal.CLI_STATUS_CHECKED, { driver: cli, authed: null });
    }
  }

  openAuthPrompt(cli: string): void {
    // AuthPrompt transcript row. Row.tsx dispatches on kind="AuthPrompt"
    // to render AuthPromptCard, which owns the pty lifecycle
    // (POST /api/cli/<cli>/pty/start, GET stream, POST stdin, POST close).
    // Negative seq keeps the row above any envelope-derived rows.
    this.fold.appendTranscript({
      seq: -Math.round(Date.now()) - 7,
      kind: "AuthPrompt",
      role: "system",
      text: cli,
    });
    if (this.paneId !== null) this.emit(Signal.CLI_LOGIN_PROMPTED, { pane_id: this.paneId, driver: cli });
  }

  /** The Length and Tone positions for the session the bar opens.
   * Silent no-op after a session opens: a change then is a PATCH, recorded as SessionChanged. */
  pickControls(length: string | null, tone: string | null): void {
    if (this.snap.sessionId) return;
    // The pick travels in POST /api/session and lands on the manifest and, as SessionStarted.length/
    // tone and the `control` fragments, on the record; CONTROLS_PICKED writes it when made.
    this.patch({ length, tone });
    if (this.paneId !== null) this.emit(Signal.CONTROLS_PICKED, { pane_id: this.paneId, length, tone });
  }

  /** Choose the bundle openSession will pass unless overridden. Null
   * clears the choice. Silent no-op after a session opens; the bundle
   * is fixed on the record at that point. */
  pickBundle(slug: string | null): void {
    if (this.snap.sessionId) return;
    this.patch({ bundleSlug: slug });
    this.emit(Signal.BUNDLE_PICKED, { bundle: slug });
  }

  /** Thread the picker's chosen workspace into
   *  the controller so the next openSession sends it as the workspace
   *  field. Empty string clears (falls back to substrate's per-session
   *  sandbox default). Silent no-op once a session is bound. */
  pickWorkspace(path: string | null): void {
    if (this.snap.sessionId) return;
    this.patch({ workspacePath: (path ?? "") || null });
  }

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

  /** Route a prompt line. `/foo` goes to a slash handler, plain text
   * to `sendTurn`. Returns true when the line was consumed as a
   * slash so the caller can hand a residual back if it wants. `onRefused` runs when the server
   * refuses the message's turn, so the input bar can put the draft back. */
  async submitLine(line: string, attachments: { kind: string; label: string; ref: string; span?: number[]; text?: string }[] = [], onRefused?: () => void): Promise<boolean> {
    const text = line.trim();
    if (!text) return true;
    if (!text.startsWith("/")) {
      await this.sendTurn(text, { attachments, onRefused });
      return false;
    }
    // `//<command>` passes `/<command>` to the driver itself (e.g. Claude's /context).
    if (text.startsWith("//")) {
      await this.sendTurn(text.slice(1), { driverCommand: true, onRefused });
      return true;
    }
    const parts = text.slice(1).split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const rest = parts.slice(1).join(" ");
    this.emit(Signal.SLASH_ROUTED, { cmd });
    const command = this.slashCommands().find((c) => c.names.includes(cmd));
    if (command) {
      await command.run(rest);
      return true;
    }
    this.fold.appendTranscript({
      seq: -Math.round(Date.now()) - 4,
      kind: "SlashUnknown", role: "warning",
      text: `unknown slash: /${cmd}. /help for the list.`,
    });
    this.emit(Signal.SLASH_UNKNOWN, { cmd });
    return true;
  }

  /** The slash commands: what the menu lists, what `/help` prints and what `submitLine` runs. One table
   * serves the dispatch, `/help` and the menu (`slashCatalog`), with a description per command and, for a
   * fixed set, its choices. */
  private slashCommands(): SlashCommand[] {
    const control = (
      field: "guidance" | "length" | "tone" | "handoff", about: string, choices: readonly string[], current: () => string,
    ): SlashCommand => ({
      names: [field], usage: `/${field} <${choices.join("|")}>`, about, choices, current,
      run: (rest: string) => rest
        ? this.setControl(field, rest.trim())
        : this.controlRow(`${field}: ${current()}. use /${field} <${choices.join("|")}>.`, false),
    });
    const thinkEntry = this.snap.driver ? this.snap.reasoningLevels[this.snap.driver] : undefined;
    const thinkLevels = thinkEntry?.levels ?? [];
    const thinkOffered = [...(thinkEntry?.can_disable ? ["off"] : []), "auto", ...thinkLevels];
    const thinkUsage = `/think <${thinkOffered.join("|")}>`;
    return [
      { names: ["exit", "quit", "end"], usage: "/exit", about: "end this session", run: () => this.endSession("user_end") },
      {
        names: ["model", "driver"], usage: "/model <name>", about: "switch the model this session runs on",
        run: (rest) => {
          if (rest) this.pickDriver(rest);
          else this.fold.appendTranscript({
            seq: -Math.round(Date.now()) - 2,
            kind: "SlashHelp", role: "system",
            text: this.snap.driver ? `current driver: ${this.snap.driver}. use /model <name> to switch.` : "no model picked yet. use /model <name> to pick one.",
          });
        },
      },
      {
        names: ["name", "rename"], usage: "/name <new>", about: "rename this session",
        run: async (rest) => {
          if (rest) { await this.renameSession(rest); return; }
          this.fold.appendTranscript({
            seq: -Math.round(Date.now()) - 9,
            kind: "SlashHelp", role: "system",
            text: `current name: ${this.snap.sessionName ?? "(unnamed)"}. use /name <new> to rename.`,
          });
        },
      },
      // Guidance, length and tone, mid-session. No argument names the current value.
      control("guidance", "how much of the working standard the model gets", ["auto", ...Object.keys(GUIDANCE_LEVEL_BUNDLES)], () => this.guidanceLevel() ?? "auto"),
      control("length", "how long replies run", Object.values(LengthPosition), () => this.snap.length ?? LENGTH_DEFAULT),
      control("tone", "the register of replies", Object.values(TonePosition), () => this.snap.tone ?? TONE_DEFAULT),
      // How readily the model hands work to delegate, review or build.
      control("handoff", "how readily the model hands work to delegate, review or build", Object.values(HandoffPosition), () => this.snap.handoff ?? HANDOFF_DEFAULT),
      {
        // The model's thinking switch. Tri-state: unset is "auto" (the
        // per-model probe decides). The setter merges over the manifest's whole driver_params.
        names: ["think"], usage: thinkUsage,
        about: "the model's thinking output: on, off, auto (the per-model probe decides), or a reasoning level",
        choices: thinkOffered,
        current: () => (this.snap.reasoningEffort !== null ? this.snap.reasoningEffort : this.snap.think === null ? "auto" : this.snap.think ? "on" : "off"),
        run: (rest: string) => {
          const arg = rest.trim();
          if (!arg) {
            if (thinkOffered.length === 1) { this.controlRow("think: this model has no thinking control.", false); return; }
            const state = this.snap.reasoningEffort !== null ? this.snap.reasoningEffort : this.snap.think === null ? "auto" : this.snap.think ? "on" : "off";
            this.controlRow(`think: ${state}. use ${thinkUsage}.`, false);
            return;
          }
          if (!thinkOffered.includes(arg)) {
            this.controlRow(`think: unknown option ${JSON.stringify(arg)}. use ${thinkUsage}.`, true);
            return;
          }
          if (arg === "on" || arg === "off" || arg === "auto") return this.setThink(arg);
          return this.setReasoningEffort(arg);
        },
      },
      {
        // Load the dellm skill for this session and send the text after it as the
        // turn. The skill stays loaded for the rest of the session.
        names: ["dellm"], usage: "/dellm <text>", about: "load the plain-prose editing skill and send the text",
        run: (rest) => this.sendTurn(rest || "Apply the dellm skill to your next reply.", { skill: "dellm" }),
      },
      {
        names: ["list", "ls"], usage: "/list", about: "list the sessions on the server",
        run: async () => {
          await this.loadLiveSessions();
          const rows = this.snap.liveSessions;
          const text = rows.length
            ? `${rows.length} session${rows.length === 1 ? "" : "s"}: ${rows.map(r => `${r.name} (${r.status})`).join(", ")}`
            : "no sessions on the server";
          this.fold.appendTranscript({
            seq: -Math.round(Date.now()) - 10,
            kind: "SlashListed", role: "system",
            text,
          });
        },
      },
      { names: ["interrupt", "int"], usage: "/interrupt", about: "stop the turn in flight (also ^C)", run: () => this.interruptTurn() },
      {
        // The language lens and the bar line's shifts.
        names: ["language"], usage: "/language [open|clear|off|on]",
        about: "open the language lens; clear, hide or show the shifts on the bar line",
        choices: ["open", "clear", "off", "on"], current: () => (this.snap.languageOff ? "off" : "on"),
        run: (rest) => {
          const arg = rest.trim();
          if (arg === "clear") this.patch({ languageClearedSeq: this.snap.language?.last_seq ?? -1 });
          else if (arg === "off") this.patch({ languageOff: true });
          else if (arg === "on") this.patch({ languageOff: false });
          else if (arg === "" || arg === "open") {
            this.refreshLanguage();
            this.patch({ languageOpenTick: this.snap.languageOpenTick + 1 });
          }
          else this.controlRow(`language: unknown option ${JSON.stringify(arg)}. use /language [open|clear|off|on].`, false);
        },
      },
      {
        // The runs this session started. No id picks the latest.
        names: ["run", "runs"], usage: "/run [stop|focus] [run id]",
        about: "list this session's runs; stop one, or show its pane",
        choices: ["stop", "focus"],
        run: async (rest) => {
          await this.refreshRuns();
          const [action, id] = rest.trim().split(/\s+/);
          const runs = this.snap.runs;
          if (!action) {
            this.controlRow(runs.length
              ? runs.map((r) => `${r.run_id} · ${r.topology} · ${r.running ? "running" : `ended ${r.outcome ?? ""}`}`).join("\n")
              : "this session has started no runs", false);
            return;
          }
          const pool = action === "stop" ? runs.filter((r) => r.running) : runs;
          const run = id ? runs.find((r) => r.run_id === id) : pool[pool.length - 1];
          if (!run) { this.controlRow(id ? `no run ${id} in this session` : "no run to " + action, true); return; }
          if (action === "stop") await this.stopRun(run.run_id);
          else if (action === "focus") this.emit(Signal.RUN_FOCUS_REQUESTED, { run_id: run.run_id, topology: run.topology, sessions: run.sessions });
          else this.controlRow(`run: unknown action ${JSON.stringify(action)}. use /run [stop|focus] [run id].`, true);
        },
      },
      // Fold or unfold every tool card, as ⌘E does. /fold flips; /unfold unfolds.
      { names: ["fold"], usage: "/fold", about: "fold or unfold all tool output (also ⌘E)", run: () => { toggleToolOutputMode(ToolOutputModeSetCause.SLASH); } },
      { names: ["unfold"], usage: "/unfold", about: "unfold all tool output", run: () => { setToolOutputMode("expanded", ToolOutputModeSetCause.SLASH); } },
      { names: ["clear"], usage: "/clear", about: "clear the transcript view", run: () => { this.patch({ transcript: [] }); } },
      {
        names: ["help", "?"], usage: "/help", about: "list these commands",
        run: () => {
          this.fold.appendTranscript({
            seq: -Math.round(Date.now()) - 3,
            kind: "SlashHelp", role: "system",
            text: "slash commands",
            helpRows: this.slashCommands().map((c) => ({ usage: c.usage, about: c.about })),
          });
        },
      },
    ];
  }

  /** The slash commands as the menu shows them: each command's name, usage and
   * description, and for a fixed set its choices and the session's current value. */
  slashCatalog(): SlashCatalogEntry[] {
    return this.slashCommands().map((c) => ({
      name: c.names[0], aliases: c.names.slice(1), usage: c.usage, about: c.about,
      choices: c.choices ? [...c.choices] : null,
      current: c.current ? c.current() : null,
    }));
  }

  /** Name this pane's session from the top bar. With a session open this is
   * renameSession (PATCH); before it opens, the name is held and sent when it opens. */
  async nameSession(newName: string): Promise<void> {
    const name = newName.trim();
    if (!name) return;
    if (this.snap.sessionId) { await this.renameSession(name); return; }
    this.patch({ sessionName: name });
  }

  /** Change guidance, length or tone (vocabulary § U). Before a
   * session opens it is the pick the open carries; after, a PATCH the next turn records as
   * SessionChanged and draws in the history. The snapshot follows the server's reply. */
  async setControl(field: "guidance" | "length" | "tone" | "handoff", value: string): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) {
      if (field === "guidance") {
        const bundle = value === "auto" ? null : (GUIDANCE_LEVEL_BUNDLES as Record<string, string>)[value];
        if (bundle === undefined) { this.controlRow(`unknown guidance level ${value}`, true); return; }
        this.patch({ bundleSlug: bundle });
      } else {
        this.patch({ [field]: value } as Partial<Snapshot>);
      }
      this.controlRow(`${field} ${value} for the session this pane opens`, false);
      return;
    }
    const result = await this.client.fetchJson<{ bundle?: string | null; length?: string | null; tone?: string | null; handoff?: string | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { [field]: value } },
    );
    if (!result.ok) { this.controlRow(`${field} not changed: ${result.detail}`, true); return; }
    this.patch({
      bundleSlug: result.data.bundle ?? null,
      length: result.data.length ?? null,
      tone: result.data.tone ?? null,
      handoff: result.data.handoff ?? null,
    });
    this.controlRow(`${field} set to ${value}; it applies from the next message`, false);
  }

  setLanguage(on: boolean): Promise<void> { return this.language.setLanguage(on); }

  /** The model's thinking switch. PATCH /api/session/<id> replaces
   *  the whole `driver_params` dict, so this reads the session's current params first and changes
   *  the one key: a picked `driver_version` or `num_ctx` survives. `auto` deletes `think`, which
   *  hands the decision back to the per-model probe. Before a session opens it is the pick the
   *  open carries (`openSession` folds `snap.think` into `params`). */
  async setThink(value: "on" | "off" | "auto"): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) {
      this.patch({ think: value === "auto" ? null : value === "on", reasoningEffort: null });
      this.controlRow(`think ${value} for the session this pane opens`, false);
      return;
    }
    const current = await this.client.fetchJson<{ driver_params?: Record<string, unknown> | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
    );
    if (!current.ok) { this.controlRow(`think not changed: ${current.detail}`, true); return; }
    const params: Record<string, unknown> = { ...(current.data.driver_params ?? {}) };
    delete params.reasoning_effort;
    if (value === "auto") delete params.think;
    else params.think = value === "on";
    const result = await this.client.fetchJson<{ driver_params?: Record<string, unknown> | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { driver_params: Object.keys(params).length ? params : null } },
    );
    if (!result.ok) { this.controlRow(`think not changed: ${result.detail}`, true); return; }
    const saved = result.data.driver_params?.think;
    this.patch({ think: typeof saved === "boolean" ? saved : null, reasoningEffort: null });
    this.controlRow(`think ${value}; it applies from the next message`, false);
  }

  async setReasoningEffort(level: string): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) {
      this.patch({ reasoningEffort: level, think: null });
      this.controlRow(`think ${level} for the session this pane opens`, false);
      return;
    }
    const current = await this.client.fetchJson<{ driver_params?: Record<string, unknown> | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
    );
    if (!current.ok) { this.controlRow(`think not changed: ${current.detail}`, true); return; }
    const params: Record<string, unknown> = { ...(current.data.driver_params ?? {}) };
    delete params.think;
    params.reasoning_effort = level;
    const result = await this.client.fetchJson<{ driver_params?: Record<string, unknown> | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { driver_params: Object.keys(params).length ? params : null } },
    );
    if (!result.ok) { this.controlRow(`think not changed: ${result.detail}`, true); return; }
    const saved = result.data.driver_params?.reasoning_effort;
    this.patch({ reasoningEffort: typeof saved === "string" ? saved : null, think: null });
    this.controlRow(`think ${level}; it applies from the next message`, false);
  }

  private controlRow(text: string, refused: boolean): void {
    this.fold.appendTranscript({
      seq: -Math.round(Date.now()) - 11,
      kind: refused ? "ControlRefused" : "ControlSet", role: refused ? "warning" : "system",
      text,
    });
  }

  /** The session's guidance level, read from its bundle (§ U); null when the bundle is no level's. */
  guidanceLevel(): string | null {
    const bundle = this.snap.bundleSlug;
    const hit = Object.entries(GUIDANCE_LEVEL_BUNDLES).find(([, b]) => b === bundle);
    return hit ? hit[0] : null;
  }

  /** Rename the current session. PATCH /api/session/<id> body
   * `{name: <new>}`. Refreshes the snapshot's sessionName on ACK. */
  async renameSession(newName: string): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ name?: string | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { name: newName } },
    );
    if (this.paneId !== null) this.emit(Signal.SESSION_RENAMED, { pane_id: this.paneId, session_id: sessionId, outcome: result.ok ? SessionRenamedOutcome.RENAMED : SessionRenamedOutcome.REFUSED });
    if (!result.ok) {
      this.fold.appendTranscript({
        seq: -Math.round(Date.now()) - 7,
        kind: "RenameFailed", role: "warning",
        text: `rename failed: ${result.detail}`,
      });
      return;
    }
    this.patch({ sessionName: result.data.name ?? newName });
    this.fold.appendTranscript({
      seq: -Math.round(Date.now()) - 8,
      kind: "Renamed", role: "system",
      text: `session renamed to ${result.data.name ?? newName}`,
    });
  }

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
