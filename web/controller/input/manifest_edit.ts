// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The session's name, controls and thinking switch: set before a session opens, changed by PATCH
// after, and the rows that say so.

import type { PaneView } from "../pane_view";
import { GUIDANCE_LEVEL_BUNDLES } from "../../vocabulary/controls.gen";
import { SessionRenamedOutcome, Signal } from "../../vocabulary/signals.gen";
import type { SettingsHost } from "../host";

export class ManifestEdit {
  constructor(private readonly host: SettingsHost) {}

  reset(): Pick<PaneView, "think" | "reasoningEffort" | "languageEnabled"> {
    return { think: null, reasoningEffort: null, languageEnabled: true };
  }

  empty(): Pick<
    PaneView,
    | "sessionName"
    | "driver"
    | "bundleSlug"
    | "length"
    | "tone"
    | "handoff"
    | "think"
    | "reasoningEffort"
    | "languageEnabled"
  > {
    return {
      ...this.reset(),
      sessionName: null,
      driver: null,
      // No bundle picked means "auto": the daemon gives the session its model's default guidance
      // level.
      bundleSlug: null,
      length: null,
      tone: null,
      handoff: null,
    };
  }

  /** A line in this pane's transcript from the shell (a run pane that could not open). */
  noteLine(text: string): void {
    this.controlRow(text, true);
  }

  /** Name this pane's session from the top bar. With a session open this is
   * renameSession (PATCH); before it opens, the name is held and sent when it opens. */
  async nameSession(newName: string): Promise<void> {
    const name = newName.trim();
    if (!name) return;
    if (this.host.snapshot().sessionId) {
      await this.renameSession(name);
      return;
    }
    this.host.patch({ sessionName: name });
  }

  /** Change guidance, length or tone (vocabulary § U). Before a
   * session opens it is the pick the open carries; after, a PATCH the next turn records as
   * SessionChanged and draws in the history. The snapshot follows the server's reply. */
  async setControl(
    field: "guidance" | "length" | "tone" | "handoff",
    value: string,
  ): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) {
      if (field === "guidance") {
        const bundle =
          value === "auto" ? null : (GUIDANCE_LEVEL_BUNDLES as Record<string, string>)[value];
        if (bundle === undefined) {
          this.controlRow(`unknown guidance level ${value}`, true);
          return;
        }
        this.host.patch({ bundleSlug: bundle });
      } else {
        this.host.patch({ [field]: value } as Partial<PaneView>);
      }
      this.controlRow(`${field} ${value} for the session this pane opens`, false);
      return;
    }
    const result = await this.host.client.fetchJson<{
      bundle?: string | null;
      length?: string | null;
      tone?: string | null;
      handoff?: string | null;
    }>(`/api/session/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: { [field]: value },
    });
    if (!result.ok) {
      this.controlRow(`${field} not changed: ${result.detail}`, true);
      return;
    }
    this.host.patch({
      bundleSlug: result.data.bundle ?? null,
      length: result.data.length ?? null,
      tone: result.data.tone ?? null,
      handoff: result.data.handoff ?? null,
    });
    this.controlRow(`${field} set to ${value}; it applies from the next message`, false);
  }

  /** Switch the model the open session runs on. The pane names the new model only when the server
   * has it. */
  async setDriver(name: string): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.host.client.fetchJson<{ driver?: string | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { driver: name } },
    );
    if (!result.ok) {
      this.controlRow(`model not changed: ${result.detail}`, true);
      return;
    }
    const driver = result.data.driver ?? name;
    this.host.patch({ driver });
    this.host.emit(Signal.DRIVER_PICKED, { driver });
    this.controlRow(`model set to ${driver}; it applies from the next message`, false);
  }

  /** The model's thinking switch. PATCH /api/session/<id> replaces
   *  the whole `driver_params` dict, so this reads the session's current params first and changes
   *  the one key: a picked `driver_version` or `num_ctx` survives. `auto` deletes `think`, which
   *  hands the decision back to the per-model probe. Before a session opens it is the pick the
   *  open carries (`openSession` folds `snap.think` into `params`). */
  async setThink(value: "on" | "off" | "auto"): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) {
      this.host.patch({ think: value === "auto" ? null : value === "on", reasoningEffort: null });
      this.controlRow(`think ${value} for the session this pane opens`, false);
      return;
    }
    const current = await this.host.client.fetchJson<{
      driver_params?: Record<string, unknown> | null;
    }>(`/api/session/${encodeURIComponent(sessionId)}`);
    if (!current.ok) {
      this.controlRow(`think not changed: ${current.detail}`, true);
      return;
    }
    const params: Record<string, unknown> = { ...(current.data.driver_params ?? {}) };
    delete params.reasoning_effort;
    if (value === "auto") delete params.think;
    else params.think = value === "on";
    const result = await this.host.client.fetchJson<{
      driver_params?: Record<string, unknown> | null;
    }>(`/api/session/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: { driver_params: Object.keys(params).length ? params : null },
    });
    if (!result.ok) {
      this.controlRow(`think not changed: ${result.detail}`, true);
      return;
    }
    const saved = result.data.driver_params?.think;
    this.host.patch({ think: typeof saved === "boolean" ? saved : null, reasoningEffort: null });
    this.controlRow(`think ${value}; it applies from the next message`, false);
  }

  async setReasoningEffort(level: string): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) {
      this.host.patch({ reasoningEffort: level, think: null });
      this.controlRow(`think ${level} for the session this pane opens`, false);
      return;
    }
    const current = await this.host.client.fetchJson<{
      driver_params?: Record<string, unknown> | null;
    }>(`/api/session/${encodeURIComponent(sessionId)}`);
    if (!current.ok) {
      this.controlRow(`think not changed: ${current.detail}`, true);
      return;
    }
    const params: Record<string, unknown> = { ...(current.data.driver_params ?? {}) };
    delete params.think;
    params.reasoning_effort = level;
    const result = await this.host.client.fetchJson<{
      driver_params?: Record<string, unknown> | null;
    }>(`/api/session/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: { driver_params: Object.keys(params).length ? params : null },
    });
    if (!result.ok) {
      this.controlRow(`think not changed: ${result.detail}`, true);
      return;
    }
    const saved = result.data.driver_params?.reasoning_effort;
    this.host.patch({ reasoningEffort: typeof saved === "string" ? saved : null, think: null });
    this.controlRow(`think ${level}; it applies from the next message`, false);
  }

  controlRow(text: string, refused: boolean): void {
    this.host.appendTranscript({
      seq: this.host.localSeq(),
      kind: refused ? "ControlRefused" : "ControlSet",
      role: refused ? "warning" : "system",
      text,
    });
  }

  /** The session's guidance level, read from its bundle (§ U); null when the bundle is no level's.
   */
  guidanceLevel(): string | null {
    const bundle = this.host.snapshot().bundleSlug;
    const hit = Object.entries(GUIDANCE_LEVEL_BUNDLES).find(([, b]) => b === bundle);
    return hit ? hit[0] : null;
  }

  /** Rename the current session. PATCH /api/session/<id> body
   * `{name: <new>}`. Refreshes the snapshot's sessionName on ACK. */
  async renameSession(newName: string): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.host.client.fetchJson<{ name?: string | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { name: newName } },
    );
    const paneId = this.host.paneId();
    if (paneId !== null)
      this.host.emit(Signal.SESSION_RENAMED, {
        pane_id: paneId,
        session_id: sessionId,
        outcome: result.ok ? SessionRenamedOutcome.RENAMED : SessionRenamedOutcome.REFUSED,
      });
    if (!result.ok) {
      this.host.appendTranscript({
        seq: this.host.localSeq(),
        kind: "RenameFailed",
        role: "warning",
        text: `rename failed: ${result.detail}`,
      });
      return;
    }
    this.host.patch({ sessionName: result.data.name ?? newName });
    this.host.appendTranscript({
      seq: this.host.localSeq(),
      kind: "Renamed",
      role: "system",
      text: `session renamed to ${result.data.name ?? newName}`,
    });
  }

  /** The language kill switch. PATCH /api/session/<id> {language}. The server's
   *  flag stops the per-turn LanguageProfile write and makes /language answer empty; the next
   *  turn's topology reads it. */
  async setLanguage(on: boolean): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.host.client.fetchJson<{ language?: boolean }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { language: on } },
    );
    if (!result.ok) {
      this.controlRow(`language not changed: ${result.detail}`, true);
      return;
    }
    this.host.patch({ languageEnabled: result.data.language ?? on });
    this.controlRow(`language ${on ? "on" : "off"}; it applies from the next turn`, false);
  }
}
