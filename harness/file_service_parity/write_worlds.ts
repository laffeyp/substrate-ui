// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Three workspaces written alike, with a session and a record each: one the daemon saves into, one
// the service host, one the window host's routing. Their trees are read with modes and hashes,
// their records by the edits they hold, and every edit the service host asks the daemon to record
// is written down.

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { MessageChannel, type MessagePort as NodePort } from "node:worker_threads";
import { FileService, type TraceReport } from "../../src/service_host/files";
import { daemonAppender, type RecordAppender, type RecordEdit } from "../../src/service_host/write";
import { DaemonRequests } from "../../src/window_host/requests";
import { routedDaemon } from "../../src/window_host/routed_daemon";
import { ServiceLink } from "../../src/window_host/service_link";
import { daemonAt } from "../library/daemon_client";
import { scratchDir } from "../library/scratch_folders";
import { hash, checks } from "./report";
import { rawLink } from "./service_links";
import { local } from "./test_daemon";
import { BOM, put, repoWorkspace, utf16, type Fixture } from "./workspaces";
import { hostEnd } from "../library/host_ports";

const WRITE_EXTRAS: Record<string, string | Buffer> = {
  "bom.txt": Buffer.concat([BOM, Buffer.from("bom é\n")]),
  "be16.txt": utf16("old be\n", true),
  "le16.txt": utf16("old le\n", false),
  "nomark16.txt": utf16("no mark\n", false, false),
  "bad16.txt": Buffer.from([0xff, 0xfe, 0x61]),
  "lone16.txt": Buffer.from([0xff, 0xfe, 0x3d, 0xd8, 0x0a, 0x00]),
  "empty.txt": "",
  "nonl.txt": "no newline",
  "crlf.txt": "a\r\nb\r\n",
  "exec.sh": "#!/bin/sh\necho hi\n",
  "nul.bin": Buffer.from([0x61, 0, 0x62]),
  "odd name é 日本 😀.txt": "odd\n",
  "src/deep/nested/keep.txt": "keep\n",
  "even.txt": "abcd",
};

export interface WriteWorld {
  name: string;
  fixture: Fixture;
  session: string;
  record: string;
}

export function treeOf(fixture: Fixture): Record<string, string> {
  const ws = fixture.ws;
  const out: Record<string, string> = {};
  const walk = (dir: string, rel: string): void => {
    for (const entry of fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const here = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (here === ".git") continue;
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink())
        out[here] = `-> ${fs.readlinkSync(full).replace(fixture.outside, "<outside>")}`;
      else if (entry.isDirectory()) {
        out[here] = "dir";
        walk(full, here);
      } else
        out[here] =
          `${(fs.statSync(full).mode & 0o777).toString(8)} ${hash(fs.readFileSync(full))}`;
    }
  };
  walk(ws, "");
  return out;
}

function writeWorkspace(base: string): Fixture {
  const fixture = repoWorkspace(base);
  put(fixture.ws, WRITE_EXTRAS);
  fs.chmodSync(join(fixture.ws, "exec.sh"), 0o755);
  symlinkSync("README.md", join(fixture.ws, "link_file"));
  symlinkSync("src/made_by_link.txt", join(fixture.ws, "link_dangling"));
  symlinkSync("src", join(fixture.ws, "link_dir"));
  return fixture;
}

async function writeWorld(name: string, base: string, record = true): Promise<WriteWorld> {
  const fixture = writeWorkspace(join(base, name));
  const made = await daemonAt(local.baseUrl).post("/api/session", {
    driver: "deterministic",
    workspace: fixture.ws,
    make_repository: false,
  });
  const session = String(made.session_id);
  if (record) await daemonAt(local.baseUrl).post(`/api/session/${session}/turn`, { text: "hello" });
  return { name, fixture, session, record: String(made.record) };
}

export interface Asked {
  session: string;
  edit: RecordEdit;
}
function countingAppender(
  socketPath: string,
  asked: Asked[],
): { appender: RecordAppender; close(): void } {
  const real = new DaemonRequests({ socketPath });
  const inner = daemonAppender(() => real);
  return {
    appender: async (session, edit) => {
      asked.push({ session, edit });
      return inner(session, edit);
    },
    close: () => real.destroy(),
  };
}

interface WriteSide {
  link: { port: NodePort; close(): void };
  routed: ReturnType<typeof routedDaemon>;
  asked: string[];
  reports: TraceReport[];
  edits: Asked[];
  close(): void;
}

export function writeSide(daemonSocket: string): WriteSide {
  const edits: Asked[] = [];
  const reports: TraceReport[] = [];
  const counted = countingAppender(daemonSocket, edits);
  const service = new FileService({ report: (r) => reports.push(r), appender: counted.appender });
  const link = rawLink(service, 1);
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const channel = new MessageChannel();
  service.attachHostLink(2, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  const asked: string[] = [];
  const counting = {
    request: (spec: Parameters<DaemonRequests["request"]>[0]) => {
      asked.push(`${spec.method ?? "GET"} ${spec.path}`);
      return real.request(spec);
    },
    openStream: real.openStream.bind(real),
  };
  return {
    link,
    routed: routedDaemon(counting, hostLink),
    asked,
    reports,
    edits,
    close: () => {
      link.close();
      channel.port1.close();
      real.destroy();
      counted.close();
    },
  };
}

export interface WriteTrio {
  daemon: WriteWorld;
  service: WriteWorld;
  routed: WriteWorld;
  side: WriteSide;
}

const PYTHON_RECORD = [
  "import json, sys",
  "from substrate import read_record",
  "print(json.dumps([{'seq': e['seq'], 'payload': e['payload']} for e in read_record(sys.argv[1]) if e['kind'] == 'FileWritten']))",
].join("\n");

export function recordEdits(world: WriteWorld): string {
  const done = spawnSync(
    "uv",
    ["run", "--project", "../substrate", "python", "-c", PYTHON_RECORD, world.record],
    { cwd: join(__dirname, "..", ".."), encoding: "utf8", maxBuffer: 1 << 30 },
  );
  if (done.status !== 0) throw new Error(`the record reader failed: ${done.stderr.slice(-400)}`);
  return done.stdout.trim().split("\n").pop() ?? "[]";
}

export async function newTrio(
  daemonSocket: string,
  tag: string,
  record = true,
): Promise<WriteTrio> {
  const base = scratchDir(`fsp-write-${tag}-`);
  const [daemon, service, routed] = [
    await writeWorld("daemon", base, record),
    await writeWorld("service", base, record),
    await writeWorld("routed", base, record),
  ];
  const initial = treeOf(daemon.fixture);
  checks.check(
    "write worlds start alike",
    [service, routed].every((world) => isDeepStrictEqual(treeOf(world.fixture), initial)),
  );
  return { daemon, service, routed, side: writeSide(daemonSocket) };
}
