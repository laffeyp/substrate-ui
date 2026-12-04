# Sprint 637 — a gate that asserts each window's security settings

```yaml
---
id: 637
status: closed
phase: analysis-tooling wave E
pass_kind: observation
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card E1)
---
```

## scope

Electronegativity automated Electron's security checklist and is archived. The checklist items that can be read from a running app become a gate: `harness/shakeout/electron_security.ts` launches the app from source, opens a second window through the app's own new-window path, enumerates every `BrowserWindow`, and asserts for each its effective `webPreferences`: `contextIsolation` true, `sandbox` true, `nodeIntegration` false, `webSecurity` true. `electron/main.ts` (the `BrowserWindow` options near line 727) sets all four today, so the gate passes now and refuses a change that weakens any of them in any window. The existing `csp_holds` gate covers the Content Security Policy item. The gate joins `gates:electron`. Verifiable property: the gate exits 0 on the tree; a build with `sandbox: false` planted in the window options fails it, naming the window and the setting; it fails if it finds fewer than two windows, so it cannot pass by reading none.

**Verify first:** Electron's security checklist (electronjs.org/docs/latest/tutorial/security) for Electron 44; the `webContents` method that returns a window's effective `webPreferences` (`getLastWebPreferences`, electronjs.org/docs/latest/api/web-contents); Playwright's `electronApplication.evaluate` for running code in the main process (playwright.dev/docs/api/class-electronapplication). Cite the URLs.

## prerequisites

- 631 (closed): the build the gates run.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `harness/shakeout/csp_holds.ts` — read in full; the model gate (its header comment, `launchArgs`, `waitForApp`).
- `harness/shakeout/lib/electron.ts` — the helpers the model gate uses.
- `harness/shakeout/new_window.ts` — how a gate opens a second window.
- `electron/main.ts` — every `new BrowserWindow` (search) and its options.
- `package.json` — `gates:electron`.

## signal contract

### Emits

None from the gate's own code; the app's tags are unchanged.

### Consumes

- The running app's windows.

### Invariants

- No file under `electron/` or `web/` changes (the plant is reverted).
- The gate launches through `launchArgs`, with its own `SUBSTRATE_HOME` and `--user-data-dir`, as the other gates do.

## artifact contract

### Files created

- `harness/shakeout/electron_security.ts` — with a header comment in the style of `csp_holds.ts`; lint-clean (`npm run lint`).
- `process/signal_reports/sprint-637-report.md`.

### Files modified

- `package.json` — `gates:electron` gains `npx tsx harness/shakeout/electron_security.ts`.

### Content assertions

- The gate checks all four settings for every window and requires at least two windows.

### Command exit codes

Logs to `runs/packaged/sprint-637-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- `npm run build`: exit 0.
- `npx tsx harness/shakeout/electron_security.ts`: exit 0; output names each window and its four settings.
- Plant: `sandbox: false` in the window options; `npx tsc -p electron`; the gate exits non-zero naming `sandbox`. Revert, rebuild, gate exit 0.
- `npm run lint`, `npx tsc -p harness`: exit 0.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### UI driving steps

- Launch; open a second window through the app's new-window path; read both windows' preferences from the main process.

### Expected log substrings

- One line per window with the four settings; for the plant, the window and `sandbox`.

### Expected runtime signals

- None asserted beyond the settings.

### Expected screenshot / visual state

- None.

## done criteria

A gate in `gates:electron` refuses any window whose isolation, sandbox, Node integration or web-security setting weakens.

## notes

- Do not commit or push. Do not quit or open either installed app. Never `pkill`; stop only processes you started. Do not end your turn while a command you started is still running.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the model gate, its helpers and the window construction.
- [x] Signal contract states nothing changes.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one new file and one script line; one concept.
