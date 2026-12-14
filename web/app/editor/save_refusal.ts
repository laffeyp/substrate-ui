// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What a refused save says: the daemon's detail, else its error, else the status.

export async function refusalDetail(answer: Response): Promise<string> {
  const body = (await answer.json().catch(() => null)) as {
    detail?: unknown;
    error?: unknown;
  } | null;
  if (typeof body?.detail === "string") return body.detail;
  if (typeof body?.error === "string") return body.error;
  return `HTTP ${answer.status}`;
}
