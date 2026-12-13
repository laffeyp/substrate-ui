// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The session's name, controls and thinking switch: set before a session opens, changed by PATCH
// after, and the rows that say so.

import type { PaneView, ViewStore } from "../pane_view";
import type { TranscriptPort } from "../record_view/record_types";
import type { SubstrateClient } from "../../transport/substrate_client";
import { GUIDANCE_LEVEL_BUNDLES } from "../../vocabulary/controls.gen";
import { SessionRenamedOutcome, Signal } from "../../vocabulary/signals.gen";

export class ManifestEdit {
  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
    private readonly port: TranscriptPort,
  ) {}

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

  /** Name this pane's session from the top bar. With a session open this is
   * renameSession (PATCH); before it opens, the name is held and sent when it opens. */
  async nameSession(newName: string): Promise<void> {
    const name = newName.trim();
    if (!name) return;
    if (this.store.snapshot().sessionId) {
      await this.renameSession(name);
      return;
    }
    this.store.patch({ sessionName: name });
  }

  /** Change guidance, length or tone (vocabulary § U). Before a
   * session opens it is the pick the open carries; after, a PATCH the next turn records as
   * SessionChanged and draws in the history. The snapshot follows the server's reply. */
  async setControl(
    field: "guidance" | "length" | "tone" | "handoff",
    value: string,
  ): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) {
      if (field === "guidance") {
        const bundle =
          value === "auto" ? null : (GUIDANCE_LEVEL_BUNDLES as Record<string, string>)[value];
        if (bundle === undefined) {
          this.port.appendNote(`unknown guidance level ${value}`, true);
          return;
        }
        this.store.patch({ bundleSlug: bundle });
      } else {
        this.store.patch({ [field]: value } as Partial<PaneView>);
      }
      this.port.appendNote(`${field} ${value} for the session this pane opens`, false);
      return;
    }
    const result = await this.client.fetchJson<{
      bundle?: string | null;
      length?: string | null;
      tone?: string | null;
      handoff?: string | null;
    }>(`/api/session/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: { [field]: value },
    });
    if (!result.ok) {
      this.port.appendNote(`${field} not changed: ${result.detail}`, true);
      return;
    }
    this.store.patch({
      bundleSlug: result.data.bundle ?? null,
      length: result.data.length ?? null,
      tone: result.data.tone ?? null,
      handoff: result.data.handoff ?? null,
    });
    this.port.appendNote(`${field} set to ${value}; it applies from the next message`, false);
  }

  /** Switch the model the open session runs on. The pane names the new model only when the server
   * has it. */
  async setDriver(name: string): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ driver?: string | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { driver: name } },
    );
    if (!result.ok) {
      this.port.appendNote(`model not changed: ${result.detail}`, true);
      return;
    }
    const driver = result.data.driver ?? name;
    this.store.patch({ driver });
    this.store.emit(Signal.DRIVER_PICKED, { driver });
    this.port.appendNote(`model set to ${driver}; it applies from the next message`, false);
  }

  /** The model's thinking switch. PATCH /api/session/<id> replaces
   *  the whole `driver_params` dict, so this reads the session's current params first and changes
   *  the one key: a picked `driver_version` or `num_ctx` survives. `auto` deletes `think`, which
   *  hands the decision back to the per-model probe. Before a session opens it is the pick the
   *  open carries (`openSession` folds `snap.think` into `params`). */
  async setThink(value: "on" | "off" | "auto"): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) {
      this.store.patch({ think: value === "auto" ? null : value === "on", reasoningEffort: null });
      this.port.appendNote(`think ${value} for the session this pane opens`, false);
      return;
    }
    const current = await this.client.fetchJson<{
      driver_params?: Record<string, unknown> | null;
    }>(`/api/session/${encodeURIComponent(sessionId)}`);
    if (!current.ok) {
      this.port.appendNote(`think not changed: ${current.detail}`, true);
      return;
    }
    const params: Record<string, unknown> = { ...(current.data.driver_params ?? {}) };
    delete params.reasoning_effort;
    if (value === "auto") delete params.think;
    else params.think = value === "on";
    const result = await this.client.fetchJson<{
      driver_params?: Record<string, unknown> | null;
    }>(`/api/session/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: { driver_params: Object.keys(params).length ? params : null },
    });
    if (!result.ok) {
      this.port.appendNote(`think not changed: ${result.detail}`, true);
      return;
    }
    const saved = result.data.driver_params?.think;
    this.store.patch({ think: typeof saved === "boolean" ? saved : null, reasoningEffort: null });
    this.port.appendNote(`think ${value}; it applies from the next message`, false);
  }

  async setReasoningEffort(level: string): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) {
      this.store.patch({ reasoningEffort: level, think: null });
      this.port.appendNote(`think ${level} for the session this pane opens`, false);
      return;
    }
    const current = await this.client.fetchJson<{
      driver_params?: Record<string, unknown> | null;
    }>(`/api/session/${encodeURIComponent(sessionId)}`);
    if (!current.ok) {
      this.port.appendNote(`think not changed: ${current.detail}`, true);
      return;
    }
    const params: Record<string, unknown> = { ...(current.data.driver_params ?? {}) };
    delete params.think;
    params.reasoning_effort = level;
    const result = await this.client.fetchJson<{
      driver_params?: Record<string, unknown> | null;
    }>(`/api/session/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: { driver_params: Object.keys(params).length ? params : null },
    });
    if (!result.ok) {
      this.port.appendNote(`think not changed: ${result.detail}`, true);
      return;
    }
    const saved = result.data.driver_params?.reasoning_effort;
    this.store.patch({ reasoningEffort: typeof saved === "string" ? saved : null, think: null });
    this.port.appendNote(`think ${level}; it applies from the next message`, false);
  }

  /** The session's guidance level, read from its bundle (§ U); null when the bundle is no level's.
   */
  guidanceLevel(): string | null {
    const bundle = this.store.snapshot().bundleSlug;
    const hit = Object.entries(GUIDANCE_LEVEL_BUNDLES).find(([, b]) => b === bundle);
    return hit ? hit[0] : null;
  }

  /** Rename the current session. PATCH /api/session/<id> body
   * `{name: <new>}`. Refreshes the snapshot's sessionName on ACK. */
  async renameSession(newName: string): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ name?: string | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { name: newName } },
    );
    const paneId = this.store.paneId;
    if (paneId !== null)
      this.store.emit(Signal.SESSION_RENAMED, {
        pane_id: paneId,
        session_id: sessionId,
        outcome: result.ok ? SessionRenamedOutcome.RENAMED : SessionRenamedOutcome.REFUSED,
      });
    if (!result.ok) {
      this.port.append({
        seq: this.port.localSeq(),
        kind: "RenameFailed",
        role: "warning",
        text: `rename failed: ${result.detail}`,
      });
      return;
    }
    this.store.patch({ sessionName: result.data.name ?? newName });
    this.port.append({
      seq: this.port.localSeq(),
      kind: "Renamed",
      role: "system",
      text: `session renamed to ${result.data.name ?? newName}`,
    });
  }

  /** The language kill switch. PATCH /api/session/<id> {language}. The server's
   *  flag stops the per-turn LanguageProfile write and makes /language answer empty; the next
   *  turn's topology reads it. */
  async setLanguage(on: boolean): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ language?: boolean }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { language: on } },
    );
    if (!result.ok) {
      this.port.appendNote(`language not changed: ${result.detail}`, true);
      return;
    }
    this.store.patch({ languageEnabled: result.data.language ?? on });
    this.port.appendNote(`language ${on ? "on" : "off"}; it applies from the next turn`, false);
  }
}
