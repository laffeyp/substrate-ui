// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What a refused save says.

export function refusalDetail(answer: Response): Promise<string> {
  return Promise.resolve(`HTTP ${answer.status}`);
}
