// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One search or replace, as it is handed to whatever runs it, and what it answers.
//
// The request is unparsed: its query, and its body as the page sent it. A null answer is the
// daemon's to give.

import type { Signal, SignalPayloads } from "../shared/signals.gen";

export type SearchReport =
  | { name: Signal.FILES_SEARCHED; payload: SignalPayloads[Signal.FILES_SEARCHED] }
  | { name: Signal.FILES_REPLACE_PREPARED; payload: SignalPayloads[Signal.FILES_REPLACE_PREPARED] };

export interface SearchSuccess {
  body: string;
  report: SearchReport;
}

export interface SearchJob {
  kind: "search" | "replace";
  base: string;
  query: ReadonlyMap<string, string>;
  body: string | undefined;
  session: string;
}

export type SearchRunner = (job: SearchJob, signal: AbortSignal) => Promise<SearchSuccess | null>;
