// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export interface RecordEnvelope {
  seq: number;
  kind: string;
  payload: Record<string, unknown>;
}

export function isEventFile(name: string): boolean {
  return name.startsWith("events-");
}

export function sessionRecord(state: string, sessionId: string): string {
  return join(state, "sessions", sessionId, "record");
}

export function readEnvelopes<T = RecordEnvelope>(record: string): T[] {
  return readdirSync(record)
    .filter(isEventFile)
    .sort()
    .flatMap((file) =>
      readFileSync(join(record, file), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as T),
    );
}

export function resultOf<T extends RecordEnvelope>(
  envelopes: T[],
  callId: unknown,
  afterSeq = -1,
): T | undefined {
  return envelopes.find(
    (envelope) =>
      envelope.kind === "ToolResult" &&
      envelope.seq > afterSeq &&
      envelope.payload.call_id === callId,
  );
}

export function returnedReasons(envelopes: RecordEnvelope[]): { seq: number; reason: string }[] {
  return envelopes
    .filter((envelope) => envelope.kind === "Returned")
    .map((envelope) => ({ seq: envelope.seq, reason: String(envelope.payload.reason) }));
}

export function relativeToWorkspace(path: unknown, workspace: string): string {
  let relative = typeof path === "string" ? path : "";
  if (relative.startsWith(workspace + "/")) relative = relative.slice(workspace.length + 1);
  while (relative.startsWith("./")) relative = relative.slice(2);
  return relative;
}
