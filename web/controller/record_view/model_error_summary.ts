// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A model failure's text, shortened to what a person reads in the transcript.

export function summariseModelError(raw: string): string {
  const dial = raw.match(/dial tcp: lookup ([^:"'\\]+): ([^"'\\]+)/);
  if (dial) return `network — could not reach ${dial[1]} (${dial[2].trim()})`;
  const http = raw.match(/Server error '(\d{3}) ([^']+)'/);
  if (http) {
    const [, code, reason] = http;
    if (code === "429") return `provider rate limited (429 ${reason})`;
    if (code === "502" || code === "503" || code === "504")
      return `provider unavailable (${code} ${reason})`;
    return `provider returned ${code} ${reason}`;
  }
  if (/(timeout|timed out|deadline exceeded)/i.test(raw)) {
    const tries = raw.match(/failed after (\d+) attempts/);
    return `provider timed out — no response after ${tries ? tries[1] : "3"} attempts`;
  }
  if (/stopped after \d+ failed tool call/i.test(raw))
    return `tool bail: model called the same failing tool repeatedly and was stopped`;
  const stripped = raw
    .replace(/^RuntimeError\(['"](.+?)['"]\)$/s, "$1")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (stripped.length <= 200) return stripped;
  const os = stripped.match(/^(.*): '([^']+)'$/s);
  if (os) return `${os[1].length > 160 ? os[1].slice(0, 160) + "…" : os[1]}: '${os[2]}'`;
  return stripped.slice(0, 200) + "…";
}
