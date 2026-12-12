// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { daemonAt } from "./daemon_client";
import type { Launch } from "./launch";
import { createSession, smallWorkspace, type Session } from "../shakeout/lib/window_load";

/** What the record is sized for: 1.5 times the floor, so a machine a third faster than the
 * calibration still clears it. */
export const TARGET_S = 15;
const CAL_TURNS = 4;
const CAL_CHARS = 250_000;
/** One message's length: under the daemon's 4 MiB body cap (daemon/exchange.py _MAX_BODY_BYTES)
 * with room. */
export const TURN_CHARS = 1_000_000;

// ── the record
// ─────────────────────────────────────────────────────────────────────────────────────

const WORDS = (
  "the of and to in is that for it as was with be by on not he this are or his from at which but have an had they you were their one " +
  "all we can her has there been if more when will would who so no session record frame turn reply measure window stream pane"
).split(" ");

/** `chars` characters of seeded prose: sentences of 6 to 18 words from a fixed list plus 500 coined
 *  terms, so the text profiles as prose and no two turns repeat. */
function prose(chars: number, seed: number): string {
  let state = Math.imul(seed + 1, 2654435761) >>> 0 || 1;
  const next = () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state;
  };
  const out: string[] = [];
  let total = 0;
  while (total < chars) {
    const count = 6 + (next() % 13);
    const sentence: string[] = [];
    for (let index = 0; index < count; index++) {
      const pick = next() % (WORDS.length + 500);
      sentence.push(pick < WORDS.length ? WORDS[pick] : `term${pick - WORDS.length}`);
    }
    const text = `${sentence.join(" ")}. `;
    out.push(text);
    total += text.length;
  }
  return out.join("").slice(0, chars);
}

const dirBytes = (dir: string): number =>
  readdirSync(dir, { withFileTypes: true }).reduce(
    (sum, entry) =>
      sum +
      (entry.isDirectory()
        ? dirBytes(join(dir, entry.name))
        : statSync(join(dir, entry.name)).size),
    0,
  );

export interface Reply {
  status: number;
  ms: number;
  body: string;
}

/** One request from this process, outside the window's pool; the time is to the whole body. */
export async function call(
  origin: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<Reply> {
  const started = Date.now();
  const answer = await daemonAt(origin).call(method, path, body);
  return { status: answer.status, ms: Date.now() - started, body: answer.text };
}

export interface View {
  lines: unknown[];
  last_seq: number;
}
export const parseView = (reply: Reply): View => JSON.parse(reply.body) as View;
export const languagePath = (session: string) =>
  `/api/session/${encodeURIComponent(session)}/language`;

async function takeTurns(
  api: Session,
  session: string,
  turns: number,
  chars: number,
  seedBase: number,
): Promise<number> {
  const started = Date.now();
  for (let turn = 0; turn < turns; turn++)
    await api.post(`/api/session/${session}/turn`, {
      text: `turn ${turn}: ${prose(chars, seedBase + turn)}`,
    });
  return Date.now() - started;
}

export const recordBytes = (launch: Launch, session: string) =>
  dirBytes(join(launch.state, "sessions", session, "record"));

export interface Sizing {
  usPerChar: number;
  turns: number;
  chars: number;
}

/** The route's cost per character a turn's message carries, measured on a small session: the
 *  message is profiled as a UserMessage and again inside the composed prompt, so a sent character
 *  is paid for twice. */
export async function calibrate(api: Session, origin: string, launch: Launch): Promise<Sizing> {
  const session = await createSession(api, "language-load-cal", smallWorkspace("lang-cal"), false);
  const generated = await takeTurns(api, session, CAL_TURNS, CAL_CHARS, 1_000);
  const sent = CAL_TURNS * CAL_CHARS;
  const answer = await call(origin, "GET", languagePath(session));
  if (answer.status !== 200)
    throw new Error(
      `calibration: GET /language answered ${answer.status} ${answer.body.slice(0, 120)}`,
    );
  const usPerChar = (answer.ms * 1000) / sent;
  const chars = Math.ceil((TARGET_S * 1_000_000) / usPerChar);
  const turns = Math.max(CAL_TURNS, Math.ceil(chars / TURN_CHARS));
  console.log(
    `language_load: calibration — ${CAL_TURNS} turns, ${sent} characters sent (${generated} ms to write), record ${recordBytes(launch, session)} bytes; GET /language took ${answer.ms} ms (${parseView(answer).lines.length} lines): ${usPerChar.toFixed(3)} us per sent character`,
  );
  console.log(
    `language_load: sizing — ${TARGET_S} s wanted: ${chars} characters, so ${turns} turns of ${TURN_CHARS} (${turns * TURN_CHARS} sent; at least ${CAL_TURNS} turns)`,
  );
  return { usPerChar, turns, chars };
}

/** The large session: the sized turns, with the switch on (a session measures by default). */
export async function generate(api: Session, launch: Launch, sizing: Sizing): Promise<string> {
  const session = await createSession(
    api,
    "language-load-large",
    smallWorkspace("lang-large"),
    false,
  );
  const ms = await takeTurns(api, session, sizing.turns, TURN_CHARS, 50_000);
  console.log(
    `language_load: the large session ${session}: ${sizing.turns} turns of ${TURN_CHARS} characters written in ${ms} ms; record ${recordBytes(launch, session)} bytes`,
  );
  return session;
}

/** A turn short enough to end at once: the record grows by a few frames, so its size, the cache's
 * key, changes. */
export async function grow(api: Session, session: string, launch: Launch): Promise<number> {
  await api.post(`/api/session/${session}/turn`, { text: "ok" });
  return recordBytes(launch, session);
}

export interface SizingNames {
  log: string;
  session: string;
  workspace: string;
}

async function languageMs(origin: string, session: string): Promise<number> {
  const answer = await call(origin, "GET", languagePath(session));
  if (answer.status !== 200) throw new Error(`GET /language answered ${answer.status}`);
  return answer.ms;
}

export async function largeSession(
  api: Session,
  origin: string,
  targetSeconds: number,
  names: SizingNames,
): Promise<string> {
  const cal = await createSession(
    api,
    `${names.session}-cal`,
    smallWorkspace(`${names.workspace}-cal`),
    false,
  );
  await takeTurns(api, cal, CAL_TURNS, CAL_CHARS, 1_000);
  const calMs = await languageMs(origin, cal);
  const usPerChar = (calMs * 1000) / (CAL_TURNS * CAL_CHARS);
  const turns = Math.max(
    CAL_TURNS,
    Math.ceil((targetSeconds * 1_000_000) / usPerChar / TURN_CHARS),
  );
  const large = await createSession(
    api,
    `${names.session}-large`,
    smallWorkspace(`${names.workspace}-large`),
    false,
  );
  const written = await takeTurns(api, large, turns, TURN_CHARS, 50_000);
  console.log(
    `${names.log}: record — calibration ${CAL_TURNS} x ${CAL_CHARS} characters answered in ` +
      `${calMs} ms (${usPerChar.toFixed(3)} us per sent character); the large session ${large}: ` +
      `${turns} turns of ${TURN_CHARS} characters written in ${written} ms, ` +
      `sized for a ${targetSeconds} s answer`,
  );
  return large;
}

export async function smallSession(api: Session, names: SizingNames): Promise<string> {
  const session = await createSession(
    api,
    `${names.session}-small`,
    smallWorkspace(`${names.workspace}-small`),
    false,
  );
  await api.post(`/api/session/${session}/turn`, { text: "ok" });
  return session;
}
