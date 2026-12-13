// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { PaneDrawnConnection } from "../../web/vocabulary/signals.gen";
import { paneState, sendFromPane, splitPane, startAttach } from "./pane_driving";
import { scratchDir } from "./scratch_folders";
import { pollUntil, READ_BOUND, type Steps } from "./step_verdicts";

export const STREAM_LINES = 1_500;
// One line every 0.2 s for 5 minutes: the turn is still running when the last step ends.
export const STREAM_COMMAND = `i=0; while [ $i -lt ${STREAM_LINES} ]; do i=$((i+1)); echo "budget tick $i abcdefghijklmnopqrstuvwxyz"; sleep 0.2; done`;
export const ATTACH_BOUND = 10_000;
export const REPLY_BOUND = 10_000;

export function smallWorkspace(tag: string): string {
  const root = scratchDir(`budget-${tag}-`);
  writeFileSync(join(root, "note.txt"), "a workspace for a streaming pane\n");
  return root;
}

export interface Session {
  origin: string;
  post(path: string, body: unknown): Promise<Record<string, unknown>>;
  /** A GET from this process, outside the window: the answer's JSON (sprint 704: a gate that read
   * the daemon through the page's `fetch` reads it here). */
  get(path: string): Promise<Record<string, unknown>>;
}

export async function createSession(
  api: Session,
  name: string,
  workspace: string,
  streaming: boolean,
): Promise<string> {
  const made = await api.post("/api/session", {
    driver: "deterministic",
    name,
    workspace,
    make_repository: false,
    ...(streaming ? { driver_params: { script: [["bash", [STREAM_COMMAND]]] } } : {}),
  });
  return made.session_id as string;
}

/** Who starts the streaming turns: `node` the gate's own process (a request outside the window's
 *  pool), `window` the pane's input bar, as a person does. */
export type TurnStart = "node" | "window";

/** The session panes of one window, one stream each, then every session's turn running. `prefix`
 *  names the window in the steps ("w2 "); empty for a gate with one window. */
export async function startStreams(
  win: Page,
  api: Session,
  steps: Steps,
  sessions: string[],
  prefix: string,
  turns: TurnStart = "node",
): Promise<void> {
  for (let pane = 1; pane <= sessions.length; pane++) {
    if (pane > 1) await splitPane(win, pane);
    await startAttach(win, pane, sessions[pane - 1]);
    await steps.step(`${prefix}pane ${pane} stream attached`, ATTACH_BOUND, async () => {
      await pollUntil(
        `pane ${pane} connected`,
        ATTACH_BOUND,
        () => paneState(win, pane),
        (state) =>
          state?.sessionId === sessions[pane - 1] &&
          state.connection === String(PaneDrawnConnection.CONNECTED),
      );
    });
  }
  const before = await Promise.all(sessions.map((_, index) => paneState(win, index + 1)));
  if (turns === "node") {
    // POST /turn answers when the turn parks, which is after the five minutes the script runs: not
    // awaited.
    for (const id of sessions)
      void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  } else {
    // From the window, as a person sends it: the input bar of the pane, so RunController.sendTurn
    // posts the turn and the request stays open until the turn parks.
    for (let pane = 1; pane <= sessions.length; pane++)
      await steps.step(`${prefix}pane ${pane} sends its message`, READ_BOUND, () =>
        sendFromPane(win, pane, "run the script"),
      );
  }
  for (let pane = 1; pane <= sessions.length; pane++) {
    await steps.step(
      `${prefix}pane ${pane} receives its streaming turn`,
      ATTACH_BOUND,
      async () => {
        await pollUntil(
          `pane ${pane} envelopes grow`,
          ATTACH_BOUND,
          () => paneState(win, pane),
          (state) => (state?.envelopes ?? 0) >= (before[pane - 1]?.envelopes ?? 0) + 5,
        );
      },
    );
  }
}

/** One more session in a new pane, `pane` of the window, takes a turn; its reply must stream in. */
export async function extraSession(
  win: Page,
  steps: Steps,
  session: string,
  pane: number,
  prefix: string,
): Promise<void> {
  await steps.step(`${prefix}the extra session's pane opens`, READ_BOUND, async () => {
    await splitPane(win, pane);
    await startAttach(win, pane, session);
    await pollUntil(
      "the extra pane bound",
      READ_BOUND,
      () => paneState(win, pane),
      (state) => state?.sessionId === session,
    );
  });
  await steps.step(`${prefix}the extra session's reply streams in`, REPLY_BOUND, async () => {
    const bar = win.locator(`[data-pane="${pane}"] textarea[data-input-bar]`).first();
    await bar.waitFor({ state: "visible", timeout: REPLY_BOUND });
    await bar.fill("hello");
    await win.keyboard.press("Enter");
    await pollUntil(
      "the reply parked",
      REPLY_BOUND,
      () => paneState(win, pane),
      (state) => !!state?.parkReason,
    );
  });
}
