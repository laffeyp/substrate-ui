# Sprint 631 — vite 5 to 8

```yaml
---
id: 631
status: closed
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D7: the high advisory on vite)
---
```

## scope

`npm audit` reports vite 5.4.21 at high: path traversal in optimized deps' `.map` handling, cross-origin script execution through custom middleware, and four `launch-editor` advisories, all in vite's development server (`npm run dev`); the shipped app is the output of `vite build`. The only fixed release is 8.4.1, three majors on (`package.json` declares `"vite": "^5"`). Upgrade to vite 8.4.1, exact-pinned, and change `vite.config.ts` only where vite's migration guides require it (vite 8 builds with Rolldown and transforms with Oxc in place of Rollup and esbuild; `build.rollupOptions` and the JSX transform are the parts of this config to check). Every window is built by vite, so the observation contract is the whole app: the full chain of Electron gates against source, and the packaged app's smoke test. Verifiable property: `vite build` exits 0 and writes `web/dist/reveal.html` and its assets; `npm run gates:electron` exits 0; the packaged smoke test passes; `npm audit` no longer lists vite.

**Verify first:** vite's migration guides from v5 to v6, v6 to v7 and v7 to v8 (vite.dev/guide/migration and the archived pages for each major), and vite 8's configuration reference for `build.rollupOptions` / `build.rolldownOptions`, `build.target`, `root`, `server.proxy`, and how JSX is transformed with `tsconfig.json`'s `"jsx": "react-jsx"`; vite's Node engine requirement for 8.4.1 against Node 22 (CI) and 25.9.0 (this machine). Cite each URL and each guide item that applies to this config, or say it does not apply.

## prerequisites

- 630 (closed): Electron 44.9.1, the runtime the gates launch.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `vite.config.ts` — read in full.
- `package.json` (`dev`, `build`, `gates:electron`, `pack:dev`), `tsconfig.json`.
- `web/reveal.html` — the one entry.
- `RUNBOOK-2026-11-12-project-r10.md` — chapter 5 (steps 4, 8–14), chapter 8 ("Tests only").
- `WORKING_AGREEMENT.md` — "Build and verification commands" (one gate, `resume_ended_session.ts`, runs the packaged app, so package first) and "Dependency policy".

## signal contract

### Emits

The window's tags are unchanged; the gates that assert them (`view_signals`, `pane_signals`, `key_signals`, `page_signals` and the rest of `gates:electron`) passing shows the built window still emits what the vocabulary names.

### Consumes

- The `web/` source and its build.

### Invariants

- No source file under `web/` or `electron/` changes. Only `package.json`, `package-lock.json` and, where a migration guide requires it, `vite.config.ts` change.
- vite exact-pinned at 8.4.1 and recorded in "Dependency policy".

## artifact contract

### Files created

- `process/signal_reports/sprint-631-report.md` — the migration items read and applied; `web/dist/` before and after (file list and total size); each gate's result.

### Files modified

- `package.json`, `package-lock.json`, `vite.config.ts` (only if required), `WORKING_AGREEMENT.md`.

### Content assertions

- `npm ls vite` prints `vite@8.4.1`.

### Command exit codes

Logs to `runs/packaged/sprint-631-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- Before the upgrade: `npx vite build`, then record `web/dist/` (file list, total bytes).
- `npm ci` after the upgrade: exit 0.
- `npm run build`: exit 0 (it runs mypy on `server.py`, which now passes); record `web/dist/` after.
- `npm run test:unit`: exit 0, 274 passed.
- `npx tsx harness/vm_smoke.ts`: exit 0.
- `npm run pack:runtime` and `npm run pack:dev`: exit 0 (writes `dist-electron/mac-arm64/Substrate.app`, which one gate needs).
- `npm run gates:electron`: exit 0. It is a long chain of gates; let it finish. If a gate fails, run that gate alone on the pre-upgrade tree (restore `package.json` and `package-lock.json`, `npm ci`, `npm run build`) and report both results before diagnosing.
- `SMOKE_UNSIGNED=1 SMOKE_DRIVER=deterministic SMOKE_APP=$PWD/dist-electron/mac-arm64/Substrate.app npx tsx harness/shakeout/packaged_app_smoke.ts`: exit 0.
- `npm run dev` starts and serves `web/reveal.html` (fetch it with `curl` on the port vite prints), then stop that process: record the status line.
- `npm audit --json`: vite not listed.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### UI driving steps

- The gates drive the windows themselves.

### Expected log substrings

- `vite build`: `built in`; `gates:electron`: every gate's pass line, the chain exit 0; the smoke test's pass line.

### Expected runtime signals

- The window's signal gates pass.

### Expected screenshot / visual state

- What the gates assert. If the pixel gate (`harness/pixel/diff.ts`) is part of the chain and reports a difference, record the regions and the size; a pixel change with every structural gate green is reported, not fixed here.

## done criteria

The app builds with vite 8.4.1, every Electron gate and the packaged smoke test pass on that build, and the dev-server advisories no longer apply.

## notes

- Do not commit or push. Do not install the bundle into `/Applications`; do not quit or open either installed app. Never `pkill`; stop only processes you started.
- If a migration item needs a change in `web/` source, stop and report it; it becomes its own card.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the config, the entry, the scripts and the runbook.
- [x] Signal contract names the gates that check the window's tags.
- [x] Artifact contract is gradable.
- [x] Observation contract present: the full gate chain and the packaged smoke test.
- [x] Sprint sweet spot: two files plus the config if required; one concept.
