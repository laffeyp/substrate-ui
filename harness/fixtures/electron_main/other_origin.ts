// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as http from "node:http";

// ── a second local server: the other origin ───────────────────────────────────────────────────────

const GIF_BASE64 = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

export interface Other { port: number; origin: string; hits: string[]; close: () => Promise<void> }
export async function otherOrigin(): Promise<Other> {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    const cors = { "Access-Control-Allow-Origin": "*" };
    if (req.url?.startsWith("/events")) { res.writeHead(200, { ...cors, "Content-Type": "text/event-stream" }); res.write("data: x\n\n"); return; }
    if (req.url?.startsWith("/img")) { res.writeHead(200, { ...cors, "Content-Type": "image/gif" }); res.end(Buffer.from(GIF_BASE64, "base64")); return; }
    res.writeHead(200, { ...cors, "Content-Type": "text/html" });
    res.end("<title>other</title>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as { port: number }).port;
  return { port, origin: `http://127.0.0.1:${port}`, hits, close: () => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }) };
}
