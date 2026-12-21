// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app } from "electron";
import {
  ChildProcessGoneReason,
  ChildProcessGoneType,
  MainFaultedSource,
  Signal,
} from "../../shared/signals.gen";
import { traceEmit } from "./trace";
import { asEnum, errorClass } from "./vocabulary_spellings";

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
