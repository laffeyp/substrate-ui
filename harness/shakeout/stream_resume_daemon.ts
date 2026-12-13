// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 533 — the stream resumes by event id: the daemon's side of the cursor.
//
// Plain HTTP against a server.py of its own (ServerHandle). Opens the session's SSE endpoint and
// proves the server stamps `id: <seq>` on every frame and honours a `Last-Event-ID` request header
// over a stale `since_seq=-1` query cursor. This is the cursor a browser EventSource replays on its
// own built-in auto-retry. These checks fail on a server that writes only `data:` or ignores the
// header. The controller's side of the reconnect is stream_resume_controller.ts.

import { ServerHandle } from "../flows/test_server";
import { daemonAt, readSse } from "../library/daemon_client";
import { readEnvelopes } from "../library/record_reading";

const SSE_TIMEOUT_MS = 8000;

interface Verdict {
  name: string;
  pass: boolean;
  seen: string;
}

interface RecordedSession {
  eventsUrl: string;
  seqs: number[];
}

async function recordSession(origin: string): Promise<RecordedSession> {
  const script: [string, string[]][] = [
    ["bash", ["echo start"]],
    ["bash", ["echo done"]],
  ];
  const daemon = daemonAt(origin);
  const made = await daemon.post("/api/session", {
    driver: "deterministic",
    driver_params: { script },
  });
  const sessionId = String(made.session_id);
  const turn = await daemon.post(`/api/session/${sessionId}/turn`, { text: "run the script" });
  return {
    eventsUrl: `${origin}/api/session/${sessionId}/events?since_seq=-1`,
    seqs: readEnvelopes(String(turn.record)).map((envelope) => envelope.seq),
  };
}

async function checkIdFrames(origin: string, session: RecordedSession): Promise<Verdict> {
  const frames = await readSse(session.eventsUrl, { Origin: origin }, 3, SSE_TIMEOUT_MS);
  const first = frames[0];
  const pass =
    frames.length > 0 &&
    frames.every((frame) => frame.id != null) &&
    first.seq === session.seqs[0] &&
    first.id === first.seq;
  return { name: "id_frames", pass, seen: `full first seq/id=${first?.seq}/${first?.id}` };
}

async function checkLastEventId(origin: string, session: RecordedSession): Promise<Verdict> {
  const middle = session.seqs[Math.floor(session.seqs.length / 2)];
  const headers = { Origin: origin, "Last-Event-ID": String(middle) };
  const frames = await readSse(session.eventsUrl, headers, 1, SSE_TIMEOUT_MS);
  const pass = frames.length > 0 && frames[0].seq > middle;
  return {
    name: "last_event_id_honored",
    pass,
    seen: `resumed first seq=${frames[0]?.seq} > mid ${middle}`,
  };
}

async function checkMalformedId(origin: string, session: RecordedSession): Promise<Verdict> {
  const headers = { Origin: origin, "Last-Event-ID": "not-a-number" };
  const frames = await readSse(session.eventsUrl, headers, 1, SSE_TIMEOUT_MS);
  const pass = frames.length > 0 && frames[0].seq === session.seqs[0];
  return {
    name: "malformed_id_full_stream",
    pass,
    seen: `malformed first seq=${frames[0]?.seq}`,
  };
}

async function main(): Promise<void> {
  const server = new ServerHandle();
  await server.start();
  const verdicts: Verdict[] = [];
  let range = "";
  try {
    const session = await recordSession(server.baseUrl);
    range = `recordSeqs=[${session.seqs[0]}..${session.seqs[session.seqs.length - 1]}]`;
    verdicts.push(await checkIdFrames(server.baseUrl, session));
    verdicts.push(await checkLastEventId(server.baseUrl, session));
    verdicts.push(await checkMalformedId(server.baseUrl, session));
  } finally {
    await server.stop().catch(() => undefined);
  }

  const line = verdicts.map((verdict) => `${verdict.name}: ${verdict.pass ? "pass" : "fail"}`);
  const detail = `${range} sse(${verdicts.map((verdict) => verdict.seen).join(", ")})`;
  if (verdicts.length > 0 && verdicts.every((verdict) => verdict.pass)) {
    console.log(`stream_resume_daemon: PASS — ${line.join(", ")}; ${detail}`);
    process.exit(0);
  }
  console.error(`stream_resume_daemon: FAIL — ${line.join(", ")}; ${detail}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
