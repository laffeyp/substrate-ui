// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A model failure's text, shortened to what a person reads in the transcript.

/** Pull a readable kernel out of a wrapped model-producer error. The raw
 * text is a `RuntimeError('<Responder> failed after N attempts: ...')`
 * carrying a chain of HTTPStatusError + body JSON + Go dial errors from
 * Ollama. Match the common cases first; fall back to a trimmed original.
 * The full text stays on the record's Park.detail — this is display shaping. */
export function summariseModelError(raw: string): string {
  // `dial tcp: lookup <host>: <reason>` — the DNS / connection kernel.
  const dial = raw.match(/dial tcp: lookup ([^:"'\\]+): ([^"'\\]+)/);
  if (dial) return `network — could not reach ${dial[1]} (${dial[2].trim()})`;
  // `Server error 'NNN <Reason>' for url '<url>'`
  const http = raw.match(/Server error '(\d{3}) ([^']+)'/);
  if (http) {
    const [, code, reason] = http;
    if (code === "429") return `provider rate limited (429 ${reason})`;
    if (code === "502" || code === "503" || code === "504")
      return `provider unavailable (${code} ${reason})`;
    return `provider returned ${code} ${reason}`;
  }
  // Timeout signature.
  // The count is the responder's own (`OllamaResponder(<model>) failed after <max_retries>
  // attempts`, substrate adapters/models.py). A timeout whose text carries no count reads as 3.
  if (/(timeout|timed out|deadline exceeded)/i.test(raw)) {
    const tries = raw.match(/failed after (\d+) attempts/);
    return `provider timed out — no response after ${tries ? tries[1] : "3"} attempts`;
  }
  // Anti-spin bail (loop guarded).
  if (/stopped after \d+ failed tool call/i.test(raw))
    return `tool bail: model called the same failing tool repeatedly and was stopped`;
  // Fallback: strip Python-wrapper crust and cap at 200 chars.
  const stripped = raw
    .replace(/^RuntimeError\(['"](.+?)['"]\)$/s, "$1")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (stripped.length <= 200) return stripped;
  // An OSError ends with the path it failed on (`…: '<path>'`); the cap shortens the
  // text before it and keeps the path whole, since the path is what the reader acts on.
  const os = stripped.match(/^(.*): '([^']+)'$/s);
  if (os) return `${os[1].length > 160 ? os[1].slice(0, 160) + "…" : os[1]}: '${os[2]}'`;
  return stripped.slice(0, 200) + "…";
}
