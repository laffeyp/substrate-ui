---
id: 248
card: electron-main M18
status: pending
phase: 6
pass_kind: functional
---

# Sprint 248 — report the daemon's own startup failure promptly

## scope

When the daemon exits before it is up, reject startup readiness promptly with the last
nonempty stderr line. Today Main waits five seconds for a port and reports only a
readback timeout, hiding DM30's useful refusal that another daemon owns the store.

## prerequisites

DM30 (sprint 237) is integrated and verified. No other wave-two dependency.

## context_files

Only kit AGENTS.md, this card, supervisor instructions and relevant source. User
overrides broader startup reading: no BLACKBOARD, WORKING_AGREEMENT or archives.
- electron/main/daemon_process.ts, daemon_readiness.ts, application.ts
- electron/main/dialogs.ts (read-only startup message consumer)
- Relevant existing main test helpers and process tests
- harness/shakeout/new_window.ts, electron_security.ts and their launch helpers

## signal contract

Keep SERVER_SPAWNED, SERVER_BOUND and SERVER_EXITED semantics and payloads. A refused
startup still goes through existing showStartupFailed and startup_failed quit handling,
with the actual stderr failure reason. Preserve the separate died-in-use callback.
No new vocabulary or change to successful startup readiness/health checks.

## artifact contract

Modify only electron/main/daemon_process.ts, daemon_readiness.ts, application.ts.
Create electron/main/__tests__/daemon_start_failure.spec.ts and update this card/report.
Report extra required files before editing. No new dependency or baseline growth.

Red spec first, committed: spawn a real stand-in child process that writes a distinct
stderr line and exits 3 without a port. Exercise the readiness code actually used by
application startup, and assert rejection within one second carries that line rather
than the five-second port timeout. Test final-line handling with trailing newline and
more than one line. Include a successful readback control so error handling cannot win
over normal readiness, and an empty-stderr exit with an informative bounded fallback.

Use the existing bounded 4096-byte stderr tail; do not store unlimited process output.
Handle exit-before-wait-registration without missing the outcome. Remove or settle
listeners/timers after readiness settles so an exited child cannot leave polling alive
or create unhandled rejection. Preserve intentional stop and post-start death behavior.
Avoid real daemon/store or Electron installed-app dependency in the focused process spec.
Do not add a test-only simulated failure function disconnected from the production path.

All new/changed code within existing size bounds at 100 columns, full-word new names,
file header only. No unrelated process or health-check refactor.

## observation contract

Record stand-in exit code, stderr line, elapsed rejection time and actual error message.
Show successful readback and existing startup/new-window behavior still work. Existing
new_window and electron_security gates run with scratch launch helpers; no installed
app, real store or provider. No public-facing error string should replace the useful
daemon reason with an unexplained timeout.

## command exit codes

Focused new process spec: nonzero red, 0 green. new_window and electron_security: 0;
build only as required for these gates. Required deterministic selector:
`PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base 02650ecf --run`
exit 0. Required normal hooks/changed-file checks: 0. No full unit/Python suite or broad
gate set. Record exact selector results; do not omit it from report.

## done criteria

Real early-exit child yields its last stderr line in under a second, race and success
controls pass, application uses the same failure path, existing two gates stay green.

## self-review checklist

- [x] One startup error propagation correction after DM30.
- [x] Real process regression first, actual production readiness path.
- [x] Existing signal vocabulary and died-in-use behavior preserved.
- [x] Three collaborators plus focused spec are one readiness path.
- [x] Minimal selector/specs/two named gates; full verification at stage end.

## where to work

Only paired card/daemon-start-failure worktrees. Push every commit normal hooks; no
merge/bypass/shared reset/stash. Report additional scope before edits. Commit card/report
pending. One-shot builder finishes with report then stops; supervisor integrates/closes.

## signal report

The regression is committed in `7aedc36c` and the correction in `5339c833` on
`card/daemon-start-failure`. The card stays pending for supervisor integration.

### Observation

The real Node stand-in wrote `first stderr line`, then
`another daemon already owns the store at /stand-in-store`, then a blank line, and
exited with code 3. The existing implementation rejected with
`port readback timed out after 5000ms` after 5043.8 ms. A child that published a port
but exited during the health request produced
`server health-check timed out after 15000ms` after 15108.6 ms.

On the final focused run, port readiness rejected after 20.8 ms with the exact final
nonempty line. Waiting after the child closed rejected in 0.0 ms at the report's
precision, with the same line. A silent exit 3 rejected in 20.6 ms with
`The backend server exited with code 3 before it was ready.` An exit during the health
request rejected with the daemon reason in 5.1 ms. The success control read port
56857, received HTTP 200, marked the daemon up and observed its later SIGTERM exactly
once through the died-in-use callback.

Main now carries a per-spawn abort signal through both readiness probes. The child
close event supplies the last line after its pipes drain. The tail retains at most
4096 bytes. Node cancels the pending readiness delay or health request on abort.
The existing exit handler still records process death and dispatches died-in-use.
If health succeeds just after the exit event, marking the daemon up waits for the
same startup error. The application catch passes it to `showStartupFailed` and uses
`STARTUP_FAILED`, with the existing quit request retaining precedence during an
intentional stop. That refusal dialog and quit cause were verified by source
inspection. A direct observation of the native refusal dialog and its quit trace is
pending. The focused run exercised the real process and both production readiness
probes without opening Electron.

### Commands and exits

| Command | Exit | Output |
| --- | ---: | --- |
| `npx tsx --test electron/main/__tests__/daemon_start_failure.spec.ts` at the red commit | 1 | 1 passed, 4 failed. Before readiness registration, after registration and with silent stderr, the three port failures timed out after 5046.0, 5043.8 and 5043.3 ms respectively. The health failure timed out after 15108.6 ms. |
| `npx tsx --test electron/main/__tests__/daemon_start_failure.spec.ts` after the correction | 0 | 5 passed, 0 failed. Early exit 3 surfaced the refusal in 20.8 ms. |
| `PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base 02650ecf --run` | 0 | Selected only `electron/main/__tests__/daemon_start_failure.spec.ts`. No Python specs or gates selected. The resulting `npx tsx --test electron/main/__tests__/daemon_start_failure.spec.ts` passed 5, failed 0. The refusal took 20.0 ms. |
| `npx tsc -p electron && npx vite build` | 0 | Electron compiled. Vite built 344 renderer modules in 194 ms and reported its config loader and chunk size warnings. |
| `env -u SHAKEOUT_APP TMPDIR=/tmp/sprint248-gates.mmiCmd SHAKEOUT_KEEP_SCRATCH=1 npx tsx harness/run_gates.ts --names new_window,electron_security` | 0 | 2 passed, 0 failed, 0 known failing. `new_window` checked menu behavior, separate sessions, close and activate. `electron_security` observed context isolation, sandbox and web security enabled and Node integration disabled in each of two windows. Both launched from source with scratch state and an offline roster. |
| `npx tsc --noEmit -p electron/main/__tests__` and `git diff --check` | 0 | Typecheck passed and the diff check emitted no findings. |
| `npx eslint electron/main/daemon_process.ts electron/main/daemon_readiness.ts electron/main/application.ts electron/main/__tests__/daemon_start_failure.spec.ts` | 0 | No findings. |
| `npx prettier --check electron/main/daemon_process.ts electron/main/daemon_readiness.ts electron/main/application.ts electron/main/__tests__/daemon_start_failure.spec.ts` | 0 | All files matched Prettier code style. |
| Normal `git commit` hooks for red and correction | 0 | Applicable type, signal, comment, status, lint, formatting, import-cycle, private-import, size, name, dead-code, gate-index and secrets checks passed. Python-only and shell-only checks skipped. |
| `git push -u origin card/daemon-start-failure` and `git push` | 0 | The red and correction commits were published to the card branch in order. |

The first attempt to observe trace calls tried to spy directly on a TypeScript export
accessor. The focused spec and selector failed in fixture setup. The final fixture
records the call arguments and forwards them to the production trace function. Both
commands passed with this fixture.

### signal_trace

Only the signals relevant to the sprint are listed. The focused trace arguments come
from the selector run. The normal sequences come from each gate's scratch
`main.jsonl`.

| Observation | Ordered tags and payloads |
| --- | --- |
| Stand-in refusal | `SERVER_SPAWNED {pid:38013, packaged:false}` → `SERVER_EXITED {code:3, signal:null, expected:false}` |
| `new_window` | `SERVER_SPAWNED {pid:35245, packaged:false}` → `SERVER_BOUND {port:56059, ms:247}` → `APP_QUIT_REQUESTED {cause:"app"}` → `SERVER_EXITED {code:0, signal:null, expected:true}` |
| `electron_security` | `SERVER_SPAWNED {pid:35850, packaged:false}` → `SERVER_BOUND {port:56123, ms:163}` → `APP_QUIT_REQUESTED {cause:"app"}` → `SERVER_EXITED {code:0, signal:null, expected:true}` |

### Rubber Duck Pass

**Stand-in refusal.** Main spawned a source daemon with PID 38013. The daemon exited
unexpectedly with code 3 and no terminating signal.

**New window.** Main spawned a source daemon with PID 35245. The daemon reported
port 56059 after 247 ms. The app requested quit with cause `app`. The daemon exited
as expected with code 0 and no terminating signal.

**Electron security.** Main spawned a source daemon with PID 35850. The daemon
reported port 56123 after 163 ms. The app requested quit with cause `app`. The daemon
exited as expected with code 0 and no terminating signal.

| Category | Observation and disposition |
| --- | --- |
| Missing pair | The refusal exited before binding and emitted no `SERVER_BOUND`. Both successful launches recorded a bind. The direct native refusal quit observation remains pending. |
| Order violation | None observed in the captured sequences. Normal quit preceded expected daemon exit in both gates. |
| Vocabulary gap | None observed. The refusal reused the existing exit signal and startup failure path. |
| Payload anomaly | None observed. The refusal carried code 3, a null signal and `expected:false`. Both normal exits carried code 0 and `expected:true`. |
| Timing surprise | **Resolved here.** The reproduced 5043.8 ms port delay and 15108.6 ms health delay became 20.8 ms and 5.1 ms, respectively. |
| Tone trace | **Resolved here.** The observed startup error now carries the daemon's ownership reason verbatim. The silent exit names the exit code and readiness stage. |
