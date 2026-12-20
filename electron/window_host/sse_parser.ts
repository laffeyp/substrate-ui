// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Reads the bytes of a Server-Sent-Events body, in pieces of any size, as the events an
// `EventSource` would give.

export interface SseEvent {
  type: string;
  data: string;
  lastEventId: string;
}

export class SseParser {
  private readonly decoder = new TextDecoder();
  private pending = "";
  private skipLf = false;
  private data: string[] = [];
  private type = "message";
  private idBuffer = "";
  lastEventId: string;

  constructor(
    private readonly options: { onRetry?: (ms: number) => void; lastEventId?: string } = {},
  ) {
    this.idBuffer = options.lastEventId ?? "";
    this.lastEventId = this.idBuffer;
  }

  push(chunk: Uint8Array): SseEvent[] {
    let text = this.decoder.decode(chunk, { stream: true });
    if (this.skipLf && text.startsWith("\n")) text = text.slice(1);
    if (text !== "") this.skipLf = false;
    const buffered = this.pending + text;
    const lines = buffered.split(/\r\n|\n|\r/);
    this.pending = lines.pop() ?? "";
    if (buffered.endsWith("\r")) this.skipLf = true;
    const out: SseEvent[] = [];
    for (const line of lines) {
      if (line === "") this.dispatch(out);
      else if (!line.startsWith(":")) this.readField(line);
    }
    return out;
  }

  private dispatch(out: SseEvent[]): void {
    this.lastEventId = this.idBuffer;
    if (this.data.length > 0)
      out.push({ type: this.type, data: this.data.join("\n"), lastEventId: this.lastEventId });
    this.data = [];
    this.type = "message";
  }

  private readField(line: string): void {
    const at = line.indexOf(":");
    const field = at < 0 ? line : line.slice(0, at);
    const value = at < 0 ? "" : line.slice(at + 1).replace(/^ /, "");
    if (field === "data") this.data.push(value);
    else if (field === "event") this.type = value;
    else if (field === "id") {
      if (!value.includes("\u0000")) this.idBuffer = value;
    } else if (field === "retry") {
      if (/^[0-9]+$/.test(value)) this.options.onRetry?.(Number(value));
    }
  }
}
