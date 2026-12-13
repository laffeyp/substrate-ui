// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the person picks before a session opens: the model and its version, the login card,
// controls, bundle and folder.

import { Signal } from "../../vocabulary/signals.gen";
import type { Catalog } from "../catalog/catalog";
import type { TranscriptPort } from "../record_view/record_types";
import type { PaneView, ViewStore } from "../pane_view";
import type { SubstrateClient } from "../../transport/substrate_client";

export class SessionForm {
  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
    private readonly port: TranscriptPort,
    private readonly catalog: Catalog,
  ) {}

  empty(): Pick<PaneView, "driverVersion"> {
    return { driverVersion: {} };
  }

  /** Record which model version to run for a CLI. The
   *  choice is scoped by CLI name because two CLIs may share a version
   *  id ("gpt-5" is a codex value AND a cursor-agent value). openSession
   *  reads snap.driverVersion[driver] and folds it into
   *  driver_params.driver_version. Passing null clears the pick and the
   *  server falls back to the CLI's default_version. */
  pickDriverVersion(driver: string, versionId: string | null): void {
    const next = { ...this.store.snapshot().driverVersion };
    if (versionId == null) delete next[driver];
    else next[driver] = versionId;
    this.store.patch({ driverVersion: next });
    this.store.emit(Signal.DRIVER_VERSION_PICKED, { driver, version: versionId });
  }

  /** The model for the session this pane opens. Silent no-op once a session is bound: `/model`
   * changes that
   *  one's (`ManifestEdit.setDriver`). */
  pickDriver(name: string): void {
    if (this.store.snapshot().sessionId) return;
    const swept = this.store.snapshot().transcript.filter((row) => row.kind !== "AuthPrompt");
    this.store.patch({ driver: name, transcript: swept });
    this.store.emit(Signal.DRIVER_PICKED, { driver: name });
    // Auth card only fires for CLIs whose login flow fits the AuthPromptCard shape.
    if (this.catalog.cliLoginSupported.includes(name)) {
      this.maybeOpenAuthPrompt(name);
    }
  }

  private async maybeOpenAuthPrompt(cli: string): Promise<void> {
    try {
      const res = await this.client.fetchJson<{ authed: boolean | null }>(
        `/api/cli/${encodeURIComponent(cli)}/status`,
      );
      // CLI_STATUS_CHECKED: authed is null when the probe gave no answer.
      this.store.emit(Signal.CLI_STATUS_CHECKED, {
        driver: cli,
        authed: res.ok ? res.data.authed : null,
      });
      if (!res.ok) return;
      if (res.data.authed === false) this.openAuthPrompt(cli);
    } catch {
      // status probe unreachable — no card
      this.store.emit(Signal.CLI_STATUS_CHECKED, { driver: cli, authed: null });
    }
  }

  openAuthPrompt(cli: string): void {
    // AuthPrompt transcript row. Row.tsx dispatches on kind="AuthPrompt"
    // to render AuthPromptCard, which owns the pty lifecycle
    // (POST /api/cli/<cli>/pty/start, GET stream, POST stdin, POST close).
    // Negative seq keeps the row above any envelope-derived rows.
    this.port.append({
      seq: this.port.localSeq(),
      kind: "AuthPrompt",
      role: "system",
      text: cli,
    });
    const paneId = this.store.paneId;
    if (paneId !== null)
      this.store.emit(Signal.CLI_LOGIN_PROMPTED, { pane_id: paneId, driver: cli });
  }

  /** The Length and Tone positions for the session the bar opens.
   * Silent no-op after a session opens: a change then is a PATCH, recorded as SessionChanged. */
  pickControls(length: string | null, tone: string | null): void {
    if (this.store.snapshot().sessionId) return;
    // The pick travels in POST /api/session and lands on the manifest and, as
    // SessionStarted.length/ tone and the `control` fragments, on the record; CONTROLS_PICKED
    // writes it when made.
    this.store.patch({ length, tone });
    const paneId = this.store.paneId;
    if (paneId !== null) this.store.emit(Signal.CONTROLS_PICKED, { pane_id: paneId, length, tone });
  }

  /** Choose the bundle openSession will pass unless overridden. Null
   * clears the choice. Silent no-op after a session opens; the bundle
   * is fixed on the record at that point. */
  pickBundle(slug: string | null): void {
    if (this.store.snapshot().sessionId) return;
    this.store.patch({ bundleSlug: slug });
    this.store.emit(Signal.BUNDLE_PICKED, { bundle: slug });
  }

  /** Thread the picker's chosen workspace into
   *  the controller so the next openSession sends it as the workspace
   *  field. Empty string clears (falls back to substrate's per-session
   *  sandbox default). Silent no-op once a session is bound. */
  pickWorkspace(path: string | null): void {
    if (this.store.snapshot().sessionId) return;
    this.store.patch({ workspacePath: (path ?? "") || null });
  }
}
