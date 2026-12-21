// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { daemonSocketPath } from "../src/window_host/requests";
import { SseParser } from "../src/window_host/sse_parser";
import { runTest, checks } from "./daemon_requests_rig";

function checkParser(): void {
  const feed = (chunks: Array<string | number[]>): string[] => {
    const parser = new SseParser();
    return chunks.flatMap((chunk) =>
      parser
        .push(typeof chunk === "string" ? new TextEncoder().encode(chunk) : Uint8Array.from(chunk))
        .map((event) => `${event.type}:${event.data}`),
    );
  };
  checks.check(
    "parser: a frame split in three chunks",
    feed(["id: 4\nda", 'ta: {"a":1}', "\n\n"]).join("|") === 'message:{"a":1}',
  );
  checks.check(
    "parser: CRLF split between chunks is one terminator",
    feed(["data: x\r", "\n\r", "\n"]).join("|") === "message:x",
  );
  checks.check("parser: a comment dispatches nothing", feed([": ping\n\n"]).length === 0);
  checks.check(
    "parser: `event: end` names its type",
    feed(["event: end\ndata: end\n\n"]).join("|") === "end:end",
  );
  checks.check(
    "parser: data lines join with LF",
    feed(["data: a\ndata: b\n\n"]).join("|") === "message:a\nb",
  );
  checks.check(
    "parser: a multibyte character split between chunks",
    feed([
      [0x64, 0x61, 0x74, 0x61, 0x3a, 0x20, 0xc3],
      [0xa9, 0x0a, 0x0a],
    ]).join("|") === "message:é",
  );
}

function checkPaths(): void {
  checks.check(
    "socket path: SUBSTRATE_DAEMON_SOCK wins",
    daemonSocketPath({ SUBSTRATE_DAEMON_SOCK: "/a/b.sock", SUBSTRATE_HOME: "/h" }) === "/a/b.sock",
  );
  checks.check(
    "socket path: <SUBSTRATE_HOME>/daemon.sock",
    daemonSocketPath({ SUBSTRATE_HOME: "/h" }) === "/h/daemon.sock",
  );
  checks.check(
    "socket path: ~/.substrate/daemon.sock by default",
    daemonSocketPath({}).endsWith("/.substrate/daemon.sock"),
  );
}

function main(): void {
  checkParser();
  checkPaths();
}

runTest("window_host_parsing_and_paths", main);
