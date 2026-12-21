// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A search and a replace with a 7 MB unsaved buffer, which the daemon refuses with a 413 and the
// service host answers. The answer is compared with the daemon's own functions, run in Python. A
// body just under the daemon's limit is asked of both.

import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import * as net from "node:net";
import { join } from "node:path";
import { Signal } from "../../src/shared/signals.gen";
import { scratchDir, unlockFolder } from "../library/scratch_folders";
import { rawOf, sameAnswer, type Raw } from "./answers";
import { runReadCase } from "./read_checks";
import { ROUTE_PATH, openWorld, type ReadWorld } from "./read_world";
import { hash, row, timed, checks } from "./report";
import { spost } from "./search_cases";
import { searchWorkspace } from "./search_workspaces";
import { rawRead } from "./service_links";
import { local } from "./test_daemon";
import type { Fixture } from "./workspaces";

const DAEMON_BODY_CAP = 4 * 1024 * 1024;

function bigText(lines: number): string {
  return (
    Array.from({ length: lines }, (_, i) =>
      i === 99_999
        ? `row ${i} zz_unique_716 ${"x".repeat(40)}`
        : `row ${i} ${i % 7 === 0 ? "needle" : "hay"} ${"x".repeat(40)}`,
    ).join("\n") + "\n"
  );
}

function daemonRefusesSize(
  route: string,
  sid: string,
  declared: number,
): Promise<{ status: number; body: string }> {
  const base = new URL(local.baseUrl);
  return new Promise((resolve, reject) => {
    const socket = net.connect(Number(base.port), base.hostname, () => {
      socket.write(
        `POST /api/session/${sid}/${route} HTTP/1.1\r\nHost: ${base.host}\r\nContent-Type: application/json\r\nContent-Length: ${declared}\r\nConnection: close\r\n\r\n`,
      );
    });
    let text = "";
    socket.on("data", (chunk: Buffer) => {
      text += chunk.toString("utf8");
    });
    socket.on("error", reject);
    socket.on("close", () =>
      resolve({
        status: Number(/^HTTP\/1\.[01] (\d+)/.exec(text)?.[1] ?? 0),
        body: text.slice(text.indexOf("\r\n\r\n") + 4),
      }),
    );
  });
}

const PYTHON_SEARCH = [
  "import json, sys",
  "from pathlib import Path",
  "from backend.workspace import search",
  "args = json.load(open(sys.argv[2]))",
  "root = Path(sys.argv[1])",
  "kind = args.pop('kind')",
  "if kind == 'search':",
  "    out = search.workspace_search(root, args['q'], regex=args.get('regex', False), case=args.get('case', False), word=args.get('word', False), buffers=args.get('buffers'))",
  "else:",
  "    out = search.workspace_replace(root, args['q'], args.get('replace', ''), regex=args.get('regex', False), case=args.get('case', False), word=args.get('word', False), path=args.get('path'), buffers=args.get('buffers'))",
  "print(json.dumps(out))",
].join("\n");

function daemonSearchFunction(root: string, request: Record<string, unknown>): string {
  const dir = scratchDir("fsp-search-oracle-");
  const file = join(dir, "request.json");
  writeFileSync(file, JSON.stringify(request));
  const done = spawnSync(
    "uv",
    ["run", "--project", "../substrate", "python", "-W", "ignore", "-c", PYTHON_SEARCH, root, file],
    { cwd: join(__dirname, "..", ".."), encoding: "utf8", maxBuffer: 1 << 30 },
  );
  if (done.status !== 0)
    throw new Error(`the daemon's search function failed: ${done.stderr.slice(-400)}`);
  return JSON.stringify(JSON.parse(done.stdout.trim().split("\n").pop() ?? ""));
}

const normalised = (raw: Raw | null): string =>
  raw === null ? "refused" : JSON.stringify(JSON.parse(raw.body.toString("utf8")));

async function checkLargeRequest(
  world: ReadWorld,
  fixture: Fixture,
  [route, rest, body]: [string, string, Record<string, unknown>],
): Promise<void> {
  const text = JSON.stringify(body);
  const label = `${route}, a ${(Buffer.byteLength(text) / 1e6).toFixed(1)} MB body (${String(body.q).slice(0, 28)})`;
  const refusal = await daemonRefusesSize(rest, world.session, Buffer.byteLength(text));
  checks.check(
    `${label}: the daemon refuses the size with 413 and its text`,
    refusal.status === 413 &&
      refusal.body === `{"error":"request body over ${DAEMON_BODY_CAP} bytes"}`,
    `${refusal.status} ${refusal.body}`,
  );
  const reportsBefore = world.service.reports.length;
  const raw = await rawRead(world.link, route, world.session, fixture.ws, "", text);
  world.asked.length = 0;
  const routed = rawOf(
    await world.routed.request({
      path: `/api/session/${world.session}/${rest}`,
      method: "POST",
      body: text,
      deadlineMs: 60_000,
    }),
  );
  const want = daemonSearchFunction(fixture.ws, { kind: route, ...body });
  checks.check(
    `${label}: the daemon's own function finds a file in the buffer (the answer is not empty)`,
    (JSON.parse(want) as { files: unknown[] }).files.length > 0,
    want.slice(0, 120),
  );
  checks.check(
    `${label}: the service host answers 200 with the daemon's own function's answer`,
    raw !== null && raw.status === 200 && normalised(raw) === want,
    raw === null ? "refused" : `${raw.status} ${raw.length}`,
  );
  checks.check(
    `${label}: the window host answers the same, and the daemon was asked for no ${route}`,
    sameAnswer(routed, raw ?? routed) &&
      normalised(routed) === want &&
      world.asked.filter((asked) => ROUTE_PATH.test(asked)).length === 0,
    JSON.stringify(world.asked),
  );
  const reports = world.service.reports.slice(reportsBefore);
  checks.check(
    `${label}: the tag reported is the daemon's, once for each of the two reads`,
    reports.length === 2 &&
      reports.every(
        (r) =>
          r.name === (route === "search" ? Signal.FILES_SEARCHED : Signal.FILES_REPLACE_PREPARED),
      ),
    JSON.stringify(reports.map((r) => r.name)),
  );
  row(route, `the 7 MB body: ${String(body.q).slice(0, 28)}`, hash(want), hash(normalised(raw)));
}

export async function caseSearchLarge(daemonSocket: string): Promise<void> {
  const fixture = searchWorkspace(join(scratchDir("fsp-search-large-"), "one"));
  try {
    const opened = await openWorld(daemonSocket, fixture);
    const { world } = opened;
    const big = bigText(135_000);
    checks.check(
      "search, the 7 MB buffer is over the daemon's cap",
      Buffer.byteLength(big) > 7_000_000 && Buffer.byteLength(big) > DAEMON_BODY_CAP,
      `${Buffer.byteLength(big)} bytes`,
    );
    const requests: Array<[string, string, Record<string, unknown>]> = [
      ["search", "search", { q: "zz_unique_716", buffers: { "notes/tabs.txt": big } }],
      [
        "search",
        "search",
        { q: "needle", case: true, buffers: { "notes/tabs.txt": big, "README.md": "needle\n" } },
      ],
      [
        "search",
        "search",
        {
          q: "ro[w]\\s\\d+ (?:needle|zz_unique_716)",
          regex: true,
          word: true,
          buffers: { "notes/tabs.txt": big },
        },
      ],
      [
        "replace",
        "search/replace",
        { q: "zz_unique_716", replace: "ZZ", buffers: { "notes/tabs.txt": big } },
      ],
      [
        "replace",
        "search/replace",
        {
          q: "(row) 1000\\d\\b",
          regex: true,
          replace: "$1 ten-thousand",
          path: "notes/tabs.txt",
          buffers: { "notes/tabs.txt": big },
        },
      ],
    ];
    for (const request of requests)
      await timed(`large request ${request[0]}: ${String(request[2].q).slice(0, 28)}`, () =>
        checkLargeRequest(world, fixture, request),
      );
    opened.close();
    const under = Math.floor((DAEMON_BODY_CAP - 200) / 70);
    const near = await openWorld(daemonSocket, fixture);
    await runReadCase(
      near.world,
      spost(
        {
          q: "zz_unique_716",
          buffers: {
            "near.txt": `${Array.from({ length: under }, (_, i) => `r${i}`.padEnd(68, "x")).join("\n")}\nzz_unique_716\n`,
          },
        },
        "a body just under 4 MiB",
      ),
    );
    near.close();
  } finally {
    unlockFolder(fixture);
  }
}
