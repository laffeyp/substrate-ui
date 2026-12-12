// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/search_worker.ts
// Sprint 718 (connection refactor, stage 5): the entry of the Worker thread a search or a replace
// runs in.
//
// The service host's event loop serves every window's watch, read, listing and diff. A search whose
// pattern backtracks without end holds a thread for as long as it runs, so the search runs here, on
// a thread of its own (`SearchWorkers` in `search.ts` starts it and ends it). The loop posts one
// `SearchJob` (the route, the workspace, the request's query and body as they arrived) and this
// thread answers `{ done }`: the success the daemon's own answer is built from, or null for
// whatever the daemon is to answer. Nothing here knows of a cancel: the loop ends the thread with
// `worker.terminate()`, which stops the match where it is. A thread that answers a job waits for
// the next one.

import { parentPort } from "node:worker_threads";
import { runSearchJob, type SearchJob } from "./search";

const port = parentPort;
if (port === null)
  throw new Error("search_worker.ts is the entry of a Worker thread, not a module to import");

/** The loop ends a job by ending the thread, so a job on this side has no signal of its own that
 * could fire. */
const NEVER_ABORTED = new AbortController().signal;

port.on("message", (job: SearchJob) => {
  void runSearchJob(job, NEVER_ABORTED).then((done) => {
    port.postMessage({ done });
  });
});
