// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Which page an IPC message came from, by Electron's checklist item 17: a window main created,
// its main frame, the
// app's own origin.

export interface FrameIdentity {
  processId: number;
  routingId: number;
  url: string;
}
export interface SenderWindow<Contents> {
  id: number;
  isDestroyed(): boolean;
  webContents: Contents;
}
interface SentMessage<Contents> {
  sender: Contents;
  senderFrame: FrameIdentity | null;
}

/** True for a page at the app's own address (`http://127.0.0.1:<port>`); false while the backend
 * has no port. */
export function atAppOrigin(url: string, port: number | null): boolean {
  if (port === null) return false;
  try {
    return new URL(url).origin === `http://127.0.0.1:${port}`;
  } catch {
    return false;
  }
}

/** `win` when the message came from its main frame at the app's origin and it is one of `known`;
 * otherwise null. */
export function trustedSender<
  Contents extends { mainFrame: FrameIdentity },
  Win extends SenderWindow<Contents>,
>(
  event: SentMessage<Contents>,
  win: Win | null,
  known: ReadonlyMap<number, Win>,
  port: number | null,
): Win | null {
  if (!win || win.isDestroyed() || known.get(win.id) !== win || win.webContents !== event.sender)
    return null;
  const main = event.sender.mainFrame;
  const frame = event.senderFrame;
  const fromMain = frame?.processId === main.processId && frame.routingId === main.routingId;
  return fromMain && atAppOrigin(frame.url, port) ? win : null;
}
