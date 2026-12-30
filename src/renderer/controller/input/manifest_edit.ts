// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The session's name, controls and thinking switch: set before a session opens, changed by PATCH
// after, and the rows that say so.

import { TranscriptRole } from "../record_view/record_types";
import type { PaneView, ViewStore } from "../pane_view";
import type { TranscriptPort } from "../record_view/record_types";
import type { SubstrateClient } from "../../transport/substrate_client";
import { GUIDANCE_LEVEL_BUNDLES } from "../../vocabulary/controls.gen";
import { SessionRenamedOutcome, Signal } from "../../vocabulary/signals.gen";

export interface ManifestFields {
  driver?: string | null;
  tools_withheld?: string | null;
  bundle?: string | null;
  length?: string | null;
  tone?: string | null;
  handoff?: string | null;
  language?: boolean;
  driver_params?: Record<string, unknown> | null;
}

function thinkingOf(
  params: Record<string, unknown> | null,
): Pick<PaneView, "think" | "reasoningEffort"> {
  return {
    think: typeof params?.think === "boolean" ? params.think : null,
    reasoningEffort: typeof params?.reasoning_effort === "string" ? params.reasoning_effort : null,
  };
}

function settingsOf(
  settings: Record<string, unknown> | null,
  driver: string | null,
  versions: Record<string, string>,
): Partial<PaneView> {
  if (!driver) return thinkingOf(settings);
  const driverVersion = { ...versions };
  if (typeof settings?.driver_version === "string") driverVersion[driver] = settings.driver_version;
  else delete driverVersion[driver];
  return { ...thinkingOf(settings), driverVersion };
}

function settingsForModel(
  held: { driver?: string | null; driver_params?: Record<string, unknown> | null },
  driver: string,
  version: string | null,
): Record<string, unknown> | null {
  const settings: Record<string, unknown> = { ...(held.driver_params ?? {}) };
  if (held.driver !== driver || (settings.driver_version ?? null) !== version) {
    delete settings.think;
    delete settings.reasoning_effort;
  }
  delete settings.driver_version;
  if (version !== null) settings.driver_version = version;
  return Object.keys(settings).length ? settings : null;
}

export class ManifestEdit {
  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
    private readonly port: TranscriptPort,
  ) {}

  reset(): Pick<PaneView, "think" | "reasoningEffort" | "languageEnabled" | "toolsWithheld"> {
    return { think: null, reasoningEffort: null, languageEnabled: true, toolsWithheld: null };
  }

  empty(): Pick<
    PaneView,
    | "sessionName"
    | "driver"
    | "toolsWithheld"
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
      bundleSlug: null,
      length: null,
      tone: null,
      handoff: null,
    };
  }

  load(manifest: ManifestFields): void {
    const delta: Partial<PaneView> = {};
    if (manifest.driver !== undefined)
      delta.driver = manifest.driver ?? this.store.snapshot().driver;
    if (manifest.tools_withheld !== undefined) delta.toolsWithheld = manifest.tools_withheld;
    if (manifest.bundle !== undefined) delta.bundleSlug = manifest.bundle;
    for (const field of ["length", "tone", "handoff"] as const)
      if (manifest[field] !== undefined) delta[field] = manifest[field];
    if (manifest.language !== undefined) delta.languageEnabled = manifest.language;
    if (manifest.driver_params !== undefined) {
      const driver = delta.driver ?? this.store.snapshot().driver;
      Object.assign(
        delta,
        settingsOf(manifest.driver_params, driver, this.store.snapshot().driverVersion),
      );
    }
    this.store.patch(delta);
  }

  async nameSession(newName: string): Promise<void> {
    const name = newName.trim();
    if (!name) return;
    if (this.store.snapshot().sessionId) {
      await this.renameSession(name);
      return;
    }
    this.store.patch({ sessionName: name });
  }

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

  async setDriver(name: string, version: string | null): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    const path = `/api/session/${encodeURIComponent(sessionId)}`;
    const held = await this.client.fetchJson<{
      driver?: string | null;
      driver_params?: Record<string, unknown> | null;
    }>(path);
    if (!held.ok) {
      this.port.appendNote(`model not changed: ${held.detail}`, true);
      return;
    }
    const result = await this.client.fetchJson<{
      driver?: string | null;
      driver_params?: Record<string, unknown> | null;
    }>(path, {
      method: "PATCH",
      body: { driver: name, driver_params: settingsForModel(held.data, name, version) },
    });
    if (!result.ok) {
      this.port.appendNote(`model not changed: ${result.detail}`, true);
      return;
    }
    const driver = result.data.driver ?? name;
    this.load({ driver, driver_params: result.data.driver_params ?? null });
    this.store.emit(Signal.DRIVER_PICKED, { driver });
    const model = version === null ? driver : `${driver} ${version}`;
    this.port.appendNote(`model set to ${model}; it applies from the next message`, false);
  }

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

  guidanceLevel(): string | null {
    const bundle = this.store.snapshot().bundleSlug;
    const hit = Object.entries(GUIDANCE_LEVEL_BUNDLES).find(([, b]) => b === bundle);
    return hit ? hit[0] : null;
  }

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
        role: TranscriptRole.Warning,
        text: `rename failed: ${result.detail}`,
      });
      return;
    }
    this.store.patch({ sessionName: result.data.name ?? newName });
    this.port.append({
      seq: this.port.localSeq(),
      kind: "Renamed",
      role: TranscriptRole.System,
      text: `session renamed to ${result.data.name ?? newName}`,
    });
  }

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
