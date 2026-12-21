// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { PaneDrawnConnection } from "../../src/renderer/vocabulary/signals.gen";
import { paneState, sendFromPane, splitPane, startAttach } from "./pane_driving";
import { scratchDir } from "./scratch_folders";
import { pollUntil, READ_BOUND, type Steps } from "./step_verdicts";

export const STREAM_LINES = 1_500;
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

export type TurnStart = "node" | "window";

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
    for (const id of sessions)
      void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  } else {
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
