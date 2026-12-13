// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app } from "electron";
import {
  ChildProcessGoneReason,
  ChildProcessGoneType,
  MainFaultedSource,
  Signal,
} from "../../signals.gen";
import { traceEmit } from "./trace";
import { asEnum, errorClass } from "./vocabulary_spellings";

// Faults (vocabulary v0.24, P-0.24-FAULTS). Each hook observes and changes nothing: Node's
// uncaughtExceptionMonitor runs before the default handler, so Electron still shows its dialog; an
// unhandled rejection in Electron main is only a warning (measured on Electron 44, 2026-11-08),
// read here from the warning event, which leaves the printed warning as it was. No message text
// (E1).
const ERROR_CLASS_RE = /^([A-Z][A-Za-z0-9_]*(?:Error|Exception))\b/;

export function watchFaults(): void {
  process.on("uncaughtExceptionMonitor", (err, origin) => {
    traceEmit(Signal.MAIN_FAULTED, {
      error_type: errorClass(err),
      source:
        origin === "unhandledRejection" ? MainFaultedSource.REJECTION : MainFaultedSource.EXCEPTION,
    });
  });
  process.on("warning", (warning) => {
    // Node writes two warnings per rejection; the first carries the reason, the second its advice.
    if (
      warning.name !== "UnhandledPromiseRejectionWarning" ||
      warning.message.startsWith("Unhandled promise rejection.")
    )
      return;
    traceEmit(Signal.MAIN_FAULTED, {
      error_type: ERROR_CLASS_RE.exec(warning.message)?.[1] ?? "non-error",
      source: MainFaultedSource.REJECTION,
    });
  });
  app.on("child-process-gone", (_e, details) => {
    traceEmit(Signal.CHILD_PROCESS_GONE, {
      type: asEnum(ChildProcessGoneType, details.type, ChildProcessGoneType.UNKNOWN),
      reason: asEnum(ChildProcessGoneReason, details.reason, ChildProcessGoneReason.ABNORMAL_EXIT),
      exit_code: details.exitCode,
    });
  });
}
