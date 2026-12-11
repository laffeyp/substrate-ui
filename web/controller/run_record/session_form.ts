// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the person picks before a session opens: the model and its version, the login card, controls, bundle and folder.

import { Signal } from "../../vocabulary/signals.gen";
import type { PicksHost } from "../host";

export class SessionForm {
  constructor(private readonly host: PicksHost) {}

  /** Record which model version to run for a CLI. The
   *  choice is scoped by CLI name because two CLIs may share a version
   *  id ("gpt-5" is a codex value AND a cursor-agent value). openSession
   *  reads snap.driverVersion[driver] and folds it into
   *  driver_params.driver_version. Passing null clears the pick and the
   *  server falls back to the CLI's default_version. */
  pickDriverVersion(driver: string, versionId: string | null): void {
    const next = { ...this.host.snapshot().driverVersion };
    if (versionId == null) delete next[driver];
    else next[driver] = versionId;
    this.host.patch({ driverVersion: next });
    this.host.emit(Signal.DRIVER_VERSION_PICKED, { driver, version: versionId });
  }

  pickDriver(name: string): void {
    // The picker freeze gates the UI dropdown (toggleDd), not this
    // method. The /model slash command calls pickDriver mid-session
    // and must always patch the driver and emit DRIVER_PICKED.
    // AuthPromptCard rows are swept only before a session is bound; a
    // mid-session switch cannot fire the card (guarded below).
    if (!this.host.snapshot().sessionId) {
      const swept = this.host.snapshot().transcript.filter((row) => row.kind !== "AuthPrompt");
      this.host.patch({ driver: name, transcript: swept });
    } else {
      this.host.patch({ driver: name });
    }
    this.host.emit(Signal.DRIVER_PICKED, { driver: name });
    // Auth card only fires pre-session for CLIs whose login flow fits
    // the AuthPromptCard shape.
    if (!this.host.snapshot().sessionId && this.host.cliLoginSupported().includes(name)) {
      this.maybeOpenAuthPrompt(name);
    }
  }

  private async maybeOpenAuthPrompt(cli: string): Promise<void> {
    try {
      const res = await this.host.client.fetchJson<{ authed: boolean | null }>(
        `/api/cli/${encodeURIComponent(cli)}/status`,
      );
      // CLI_STATUS_CHECKED: authed is null when the probe gave no answer.
      this.host.emit(Signal.CLI_STATUS_CHECKED, { driver: cli, authed: res.ok ? res.data.authed : null });
      if (!res.ok) return;
      if (res.data.authed === false) this.openAuthPrompt(cli);
    } catch {
      // status probe unreachable — no card
      this.host.emit(Signal.CLI_STATUS_CHECKED, { driver: cli, authed: null });
    }
  }

  openAuthPrompt(cli: string): void {
    // AuthPrompt transcript row. Row.tsx dispatches on kind="AuthPrompt"
    // to render AuthPromptCard, which owns the pty lifecycle
    // (POST /api/cli/<cli>/pty/start, GET stream, POST stdin, POST close).
    // Negative seq keeps the row above any envelope-derived rows.
    this.host.appendTranscript({
      seq: -Math.round(Date.now()) - 7,
      kind: "AuthPrompt",
      role: "system",
      text: cli,
    });
    const paneId = this.host.paneId();
    if (paneId !== null) this.host.emit(Signal.CLI_LOGIN_PROMPTED, { pane_id: paneId, driver: cli });
  }

  /** The Length and Tone positions for the session the bar opens.
   * Silent no-op after a session opens: a change then is a PATCH, recorded as SessionChanged. */
  pickControls(length: string | null, tone: string | null): void {
    if (this.host.snapshot().sessionId) return;
    // The pick travels in POST /api/session and lands on the manifest and, as SessionStarted.length/
    // tone and the `control` fragments, on the record; CONTROLS_PICKED writes it when made.
    this.host.patch({ length, tone });
    const paneId = this.host.paneId();
    if (paneId !== null) this.host.emit(Signal.CONTROLS_PICKED, { pane_id: paneId, length, tone });
  }

  /** Choose the bundle openSession will pass unless overridden. Null
   * clears the choice. Silent no-op after a session opens; the bundle
   * is fixed on the record at that point. */
  pickBundle(slug: string | null): void {
    if (this.host.snapshot().sessionId) return;
    this.host.patch({ bundleSlug: slug });
    this.host.emit(Signal.BUNDLE_PICKED, { bundle: slug });
  }

  /** Thread the picker's chosen workspace into
   *  the controller so the next openSession sends it as the workspace
   *  field. Empty string clears (falls back to substrate's per-session
   *  sandbox default). Silent no-op once a session is bound. */
  pickWorkspace(path: string | null): void {
    if (this.host.snapshot().sessionId) return;
    this.host.patch({ workspacePath: (path ?? "") || null });
  }
}
