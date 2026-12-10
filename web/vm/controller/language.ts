// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The kernel's language view of the session's record: the debounced fetch and the kill switch.

import type { LanguageView } from "../types";
import type { LanguageHost } from "./host";

export class Language {
  private languageTimer: ReturnType<typeof setTimeout> | null = null;
  /** Numbers each language fetch; only the latest one's view is applied. */
  private languageRequest = 0;

  constructor(private readonly host: LanguageHost) {}

  /** Fetch the kernel's language view of this session's record. Calls within
   *  200 ms collapse to one (a record's backlog replays many Returned events at attach). */
  refreshLanguage(): void {
    if (this.languageTimer) clearTimeout(this.languageTimer);
    this.languageTimer = setTimeout(() => {
      this.languageTimer = null;
      void this.loadLanguage();
    }, 200);
  }

  private async loadLanguage(): Promise<void> {
    const sessionId = this.host.snapshot().sessionId;
    if (!sessionId) return;
    const request = ++this.languageRequest;
    const result = await this.host.client.fetchJson<LanguageView>(
      `/api/session/${encodeURIComponent(sessionId)}/language`,
    );
    // A slower, earlier fetch must not replace a later one's view.
    if (request !== this.languageRequest) return;
    if (!result.ok || this.host.snapshot().sessionId !== sessionId || !result.data) return;
    this.host.patch({ language: result.data });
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
    if (!result.ok) { this.host.controlRow(`language not changed: ${result.detail}`, true); return; }
    this.host.patch({ languageEnabled: result.data.language ?? on });
    this.host.controlRow(`language ${on ? "on" : "off"}; it applies from the next turn`, false);
  }
}
