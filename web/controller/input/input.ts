// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The turns the person sends: the echo, the save before sending, the post and its acknowledgement,
// and the interrupt.

import { TranscriptRole } from "../record_view/record_types";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { Signal, TurnInterruptedTier } from "../../vocabulary/signals.gen";
import type { PaneView, ViewStore } from "../pane_view";
import type { SubstrateClient } from "../../transport/substrate_client";
import { withFolderListings } from "./folder_listing";
import type {
  InputConfirmations,
  RecordEnvelope,
  TranscriptPort,
} from "../record_view/record_types";

export interface TurnAttachment {
  kind: string;
  label: string;
  ref: string;
  span?: number[];
  text?: string;
}

export interface SendTurnOptions {
  skill?: string;
  driverCommand?: boolean;
  attachments?: TurnAttachment[];
  onRefused?: () => void;
}

export interface SendPreconditions {
  ensureOpen(): Promise<void>;
  resumeIfEnded(): void;
  turnSent(): void;
}

export interface BeforeTurnResult {
  saved: number;
  refused: { path: string; why: string }[];
}
const NOTHING_SAVED: BeforeTurnResult = { saved: 0, refused: [] };
type BeforeTurn = (sessionId: string, paneId: number | null) => Promise<BeforeTurnResult>;
let beforeTurn: BeforeTurn | null = null;
export function setBeforeTurn(fn: BeforeTurn | null): void {
  beforeTurn = fn;
}

export class Input implements InputConfirmations {
  readonly saveWarnings = new Map<number, number>();
  readonly waitingEchoes: { seq: number; text: string }[] = [];
  ackPending: { sessionId: string; turnIndex: number } | null = null;
  private lastPost: Promise<void> = Promise.resolve();

  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
    private readonly port: TranscriptPort,
    private readonly session: SendPreconditions,
  ) {}

  reset(nextSessionId: string | null): Pick<PaneView, "nextTurnIndex" | "turnFailure"> {
    this.waitingEchoes.length = 0;
    this.saveWarnings.clear();
    if (this.ackPending && this.ackPending.sessionId !== nextSessionId) this.ackPending = null;
    this.lastPost = Promise.resolve();
    return this.empty();
  }

  empty(): Pick<PaneView, "nextTurnIndex" | "turnFailure"> {
    return { nextTurnIndex: 0, turnFailure: null };
  }

  noteTurnFailure(detail: string): void {
    this.store.patch({ turnFailure: { detail, atT: Date.now() / 1000 } });
  }

  noteEndRefused(detail: string): void {
    this.port.append({
      seq: this.port.localSeq(),
      kind: "EndRefused",
      role: TranscriptRole.Warning,
      text: `session not ended: ${detail}`,
    });
  }

  forgetTurns(): void {
    this.store.patch({ nextTurnIndex: 0 });
  }

  recorded(
    sessionId: string,
    envelope: RecordEnvelope,
  ): { replaces: number | null; warning: number | null } {
    const pending = this.ackPending;
    if (
      pending &&
      pending.sessionId === sessionId &&
      envelope.payload?.turn_index === pending.turnIndex
    ) {
      this.ackPending = null;
      this.store.emit(Signal.TURN_ACK, { session_id: sessionId });
    }
    const said = envelope.payload?.text;
    const text = typeof said === "string" ? said : "";
    const waiting = this.waitingEchoes.findIndex((echo) => echo.text === text);
    if (waiting < 0) return { replaces: null, warning: null };
    const [echo] = this.waitingEchoes.splice(waiting, 1);
    const warning = this.saveWarnings.get(echo.seq) ?? null;
    this.saveWarnings.delete(echo.seq);
    return { replaces: echo.seq, warning };
  }

  private takePlace(): { after: Promise<void>; release: () => void } {
    const after = this.lastPost;
    let release: () => void = () => undefined;
    this.lastPost = new Promise<void>((resolve) => {
      release = resolve;
    });
    return { after, release };
  }

  async sendTurn(text: string, opts: SendTurnOptions = {}): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;
    const place = this.takePlace();
    try {
      await this.send(trimmed, opts, place);
    } finally {
      place.release();
    }
  }

  private async send(
    trimmed: string,
    opts: SendTurnOptions,
    place: { after: Promise<void>; release: () => void },
  ): Promise<void> {
    const viewOnly = this.store.snapshot().viewOnly;
    if (viewOnly) {
      this.port.appendNote(viewOnly, true);
      this.store.emit(Signal.TURN_REFUSED_VIEW_ONLY, {});
      return;
    }
    await this.session.ensureOpen();
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    this.session.resumeIfEnded();
    const echoSeq = this.port.localSeq();
    this.port.append({
      seq: echoSeq,
      kind: EnvelopeKind.UserMessage,
      role: TranscriptRole.User,
      text: trimmed,
      ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
    });
    this.waitingEchoes.push({ seq: echoSeq, text: trimmed });
    const turnIndex = this.store.snapshot().turnIndex;
    this.store.patch({ nextTurnIndex: turnIndex + 1, turnFailure: null });
    this.session.turnSent();
    const attachments = opts.attachments ?? [];
    const before = beforeTurn
      ? await beforeTurn(sessionId, this.store.paneId).catch((e: unknown): BeforeTurnResult => ({
          saved: 0,
          refused: [{ path: "", why: `the save before sending failed: ${String(e)}` }],
        }))
      : NOTHING_SAVED;
    if (before.refused.length) {
      const warningSeq = this.port.localSeq();
      this.saveWarnings.set(echoSeq, warningSeq);
      this.port.append({
        seq: warningSeq,
        kind: "SaveRefused",
        role: TranscriptRole.Warning,
        text: `not saved before sending: ${before.refused.map((r) => r.why).join("; ")}`,
      });
    }
    await place.after;
    this.store.emit(Signal.TURN_SUBMITTED, {
      session_id: sessionId,
      turn_index: turnIndex,
      text_length: trimmed.length,
      attachments: attachments.length,
      saved: before.saved,
    });
    const listed = await withFolderListings(this.client, sessionId, attachments);
    this.ackPending = { sessionId, turnIndex };
    const posting = this.client.fetchJson<unknown>(
      `/api/session/${encodeURIComponent(sessionId)}/turn`,
      {
        method: "POST",
        body: opts.skill
          ? { text: trimmed, skill: opts.skill }
          : opts.driverCommand
            ? { text: trimmed, driver_command: true }
            : attachments.length
              ? { text: trimmed, attachments: listed }
              : { text: trimmed },
      },
    );
    place.release();
    const result = await posting;
    if (!result.ok) {
      const waiting = this.waitingEchoes.findIndex((echo) => echo.seq === echoSeq);
      if (waiting >= 0) this.waitingEchoes.splice(waiting, 1);
      if (this.store.snapshot().nextTurnIndex === turnIndex + 1)
        this.store.patch({ nextTurnIndex: turnIndex });
      this.port.append({
        seq: this.port.localSeq(),
        kind: "TurnError",
        role: TranscriptRole.Warning,
        text: `turn refused: ${result.detail}`,
      });
      this.noteTurnFailure(String(result.detail));
      if (this.ackPending?.turnIndex === turnIndex) this.ackPending = null;
      this.store.emit(Signal.TURN_REFUSED, {
        failure_class: result.failureClass,
        detail: result.detail,
      });
      opts.onRefused?.();
    } else if (this.ackPending?.turnIndex === turnIndex) {
      this.ackPending = null;
      this.store.emit(Signal.TURN_ACK, { session_id: sessionId });
    }
  }

  async interruptTurn(
    tier: TurnInterruptedTier = TurnInterruptedTier.HARD,
    recordRoot?: string,
  ): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    const params = new URLSearchParams({ tier });
    if (recordRoot) params.set("record_root", recordRoot);
    const result = await this.client.fetchJson<{
      interrupted?: boolean;
      landed?: boolean;
      signal?: boolean;
      pending?: boolean;
      tier?: string;
      scope?: "session" | "descent";
      record_root?: string;
    }>(`/api/session/${encodeURIComponent(sessionId)}/interrupt?${params.toString()}`, {
      method: "POST",
      body: {},
    });
    if (!result.ok) {
      this.port.append({
        seq: this.port.localSeq(),
        kind: "InterruptFailed",
        role: TranscriptRole.Warning,
        text: `interrupt failed: ${result.detail}`,
      });
      return;
    }
    const wasInterrupted = result.data?.interrupted === true;
    const landed = result.data?.landed === true;
    const isSignal = result.data?.signal === true;
    const isPending = result.data?.pending === true;
    const scope = result.data?.scope === "descent" ? "descent" : "session";
    const scopeSuffix = scope === "descent" ? " · scoped to child" : "";
    let text: string;
    if (isSignal) {
      text = `^C — soft interrupt requested; the model will stop after this tool${scopeSuffix}`;
    } else if (isPending && !landed) {
      text = "^C — interrupt taken; the turn stops when it finishes loading";
    } else if (wasInterrupted && tier === TurnInterruptedTier.HARD) {
      text =
        scope === "descent"
          ? "^C — hard interrupt; tool cancelled · cancel_producer on the child's runtime"
          : "^C — hard interrupt; producer cancelled";
    } else if (wasInterrupted) {
      text = `^C interrupt (${landed ? "landed" : "dispatched — envelope arriving on /events"})${scopeSuffix}`;
    } else {
      text =
        scope === "descent"
          ? "^C — no turn in flight on the child (already parked or ended)"
          : "^C — no turn in flight";
    }
    this.port.append({
      seq: this.port.localSeq(),
      kind: "Interrupted",
      role: TranscriptRole.System,
      text,
    });
    this.store.emit(Signal.TURN_INTERRUPTED, {
      was_interrupted: wasInterrupted,
      landed,
      tier,
      signal: isSignal,
      scope,
    });
  }
}
