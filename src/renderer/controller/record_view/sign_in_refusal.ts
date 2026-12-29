// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Whether a turn's model error is a CLI driver refusing the turn for want of a sign-in (sprint
// 725). Only text the CLIs are known to print: cursor-agent's "Authentication required … run
// 'agent login'" (2026-12-29), and "Not logged in", which backend/drivers/login.py reads for codex
// and cursor-agent.

const REFUSALS: readonly RegExp[] = [
  /Authentication required\. Please run '[^']*login'/,
  /Not logged in/,
];

export function isSignInRefusal(detail: string): boolean {
  return REFUSALS.some((refusal) => refusal.test(detail));
}
