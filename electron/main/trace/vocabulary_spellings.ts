// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

export function errorClass(err: unknown): string {
  if (err instanceof Error) return err.name || err.constructor?.name || "Error";
  return "non-error";
}

// Electron's reasons and process types, as the vocabulary spells them (hyphens and spaces to _).
export const asEnum = <E extends string>(
  values: Record<string, E>,
  raw: string,
  fallback: E,
): E => {
  const spelled = raw.toLowerCase().replace(/[- ]/g, "_");
  return (Object.values(values) as string[]).includes(spelled) ? (spelled as E) : fallback;
};
