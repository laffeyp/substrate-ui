// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The SHA-256 of some bytes or of a file, in hexadecimal.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const digestOf = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

export const digestOfFile = (path: string): string => digestOf(readFileSync(path));
