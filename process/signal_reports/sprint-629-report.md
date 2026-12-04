# SIGNAL_REPORT — Sprint 629

Logs: `runs/packaged/sprint-629-20261203T232728/` (git-ignored), each ending `exit=<n>`, run under bash with `set -o pipefail`. Node was v25.9.0 except the coverage gate in `16` (Node 22.23.5; see Delta).

## 1. Observed

### scope_confirmation

Raise `cross-spawn`, `source-map-js`, `tar` and `undici` to fixed versions by lockfile update only, inside the ranges their parents declare; keep `package.json` unchanged; record any package a parent's range holds back; show the build, specs, `vm_smoke` and packaging still pass.

### work_performed

- Read npm's `npm-update` doc (https://github.com/npm/cli/blob/latest/docs/lib/content/commands/npm-update.md): `npm update <pkg>` installs the latest version "respecting the semver constraints of both your package and its dependencies", and "by default `npm update` will not update the semver values of direct dependencies in your project `package.json`". The four packages are not direct dependencies. No `overrides`, no `--force`, no `npm audit fix` used.
- Baseline `npm audit --json` (log `00`): exit 1; `{"moderate":19,"high":5,"critical":1,"total":25}`; high or critical: cross-spawn, electron, source-map-js, tar, undici, vite.
- Listed each package's parents and declared ranges from `package-lock.json` (below).
- `npm update cross-spawn source-map-js tar undici --no-audit --no-fund` (log `01`): exit 0, "changed 5 packages". `git diff` of the lock: 16 insertions, 16 deletions, five `version` lines (plus their `resolved`/`integrity`); no other package moved.
- Ran every gate in the card (table below), diagnosed the one failure (coverage), packaged with electron-builder.

### Versions, before and after (by parent path)

| Package | Parents (declared range) | Before | After |
| --- | --- | --- | --- |
| cross-spawn | eslint `^7.0.6`, builder-util `^7.0.6`, foreground-child (c8) `^7.0.6`, execa (jscpd) `^7.0.0`, @malept/cross-spawn-promise `^7.0.1` | 7.0.6 | 7.1.2 |
| source-map-js | css-tree (jsdom) `^1.2.1`, postcss (vite) `^1.2.1` | 1.2.1 | 1.3.0 |
| tar | app-builder-lib `^7.5.7`, node-gyp `^7.5.4` | 7.5.22 | 7.5.24 (held, below) |
| undici (root) | @electron/get `^7.24.4`, jsdom `^7.25.0` | 7.29.1 | 7.30.3 |
| undici (under node-gyp) | node-gyp `^6.25.0` | 6.29.0 | 6.29.1 |

`npm ls cross-spawn source-map-js tar undici --all` after (log `20`, exit 0): cross-spawn 7.1.2 (1 + 4 deduped), source-map-js 1.3.0, tar 7.5.24, undici 6.29.1 and 7.30.3. Fixed versions per sprint 627's table: cross-spawn 7.1.0, source-map-js 1.2.2, undici 7.30.1 and 6.29.1; all met.

### Held back: tar

`tar` is at 7.5.24, still high. 19 of the 20 high advisories (and the moderate GHSA-p96f-8xj2-g85p) are fixed only in 8.0.0 or later; 7.5.24 fixes one (GHSA-ph3c-p786-j4rp). The audit after lists `tar` high with range `<=8.0.1` and 19 advisory sources.
- Blocking parents: `app-builder-lib` (installed 26.15.3, `tar ^7.5.7`) and `node-gyp` (installed 12.4.0, `tar ^7.5.4`).
- Newest releases checked with `npm view <pkg>@<v> dependencies.tar`: `app-builder-lib` latest 26.18.0 and every 27.0.0-alpha.2 through alpha.16: `^7.5.7`. `node-gyp` 12.2.0 through 13.1.0: `^7.5.4` to `^7.5.7`. No released parent admits tar 8, so neither a parent bump nor this card's method clears it. The only route is `overrides`, which the card forbids; it is left for its own card, or for a parent that moves to tar 8.
- npm's `fixAvailable: true` for tar (627 report) is not a bump inside these ranges.

Not in this card's four packages and unchanged: electron (card 630) and vite (high, major 5 to 6+; its own card).

### npm audit counts

| | info | low | moderate | high | critical | total |
| --- | --- | --- | --- | --- | --- | --- |
| before (`00`) | 0 | 0 | 19 | 5 | 1 | 25 |
| after (`03`) | 0 | 0 | 19 | 3 | 0 | 22 |

After, high: electron, tar, vite. cross-spawn (critical), source-map-js and undici are off the list. `npm audit --omit=dev`: 0 vulnerabilities.

### signal_trace

None (`Emits` empty; the app's own emits are unchanged, as the specs and build show).

### signal_trace_tags

None.

## 2. Expected

`Emits` is empty; none expected, none fired.

## 3. Delta

### dual_contract_self_grade

**signal contract:** `Emits` empty. Pass.

**artifact contract:**

- `package-lock.json` modified; `package.json` unchanged (`git diff --quiet -- package.json` exit 0; sha1 identical before and after). [pass]
- `npm ls cross-spawn source-map-js tar undici`: fixed versions for three packages; tar held with parents and ranges named. [pass]
- No `overrides`, no `--force`, no `npm audit fix`. [pass]

**command exit codes:**

| Log | Command | Result |
| --- | --- | --- |
| `00`, `03` | `npm audit --json` before and after | exit 1 both (vulnerabilities remain); counts above |
| `04` | `npm ci` | exit 0 |
| `05` | `npx tsc --noEmit` | exit 0 |
| `06` | `npx tsc -p harness` | exit 0 |
| `07` | `npx tsc -p electron` | exit 0 |
| `08` | `npm run lint` | exit 0 |
| `09` | `npx vite build` | exit 0 |
| `10` | `npm run test:unit` | exit 0; 274 tests, 274 pass, 0 fail |
| `11` | `npm run test:unit:coverage` (Node 25.9.0) | exit 1; 274 pass; Functions 76.13% under threshold 78 (see below) |
| `14` | same command with the pre-bump `package-lock.json` restored and `npm ci` | exit 1; identical 76.13% (lockfile not the cause) |
| `16` | `npm run test:unit:coverage` under Node 22.23.5 | exit 0; 274 pass; Statements 42.29% (8363/19772), Branches 80.58% (2968/3683), Functions 78.19% (886/1133), Lines 42.29% (8363/19772) |
| `12` | `npx tsx harness/vm_smoke.ts` | exit 0 |
| `17` | `npm run pack:runtime` | exit 0 (CPython runtime, 76M, 1319 files, adapters import gate ok) |
| `18` | `npx electron-builder --mac --config electron-builder.config.js -c.mac.identity=null -c.mac.notarize=false` | exit 0; log: `skipped macOS code signing reason=identity explicitly is set to null`, `building target=DMG ... dist-electron/Substrate-1.1.0-arm64.dmg`; `dist-electron/mac-arm64/Substrate.app` exists |
| `19` | `uvx pre-commit@4.7.0 run --all-files` | exit 0; 13 hooks passed |
| `20` | `npm ls ... --all` | exit 0 |

`npm run pack:dev` was not run as written: its first step `npm run build` stops at mypy on `server.py` (outside this card). Run instead: `npx tsc --noEmit`, `npx tsc -p harness`, `npx tsc -p electron`, `npm run lint`, `npx vite build` (each exit 0, logs `05`-`09`), then `pack:runtime`, then electron-builder with `pack:dev`'s arguments. `dist-main/` was not cleared first (the card forbids deleting files); `tsc -p electron` rewrote it.

**Coverage gate, diagnosed.** Sprint 622 measured Functions 78.19% (886/1133) on Node 22.23.5 (its report, line 3, says so; this machine runs v25.9.0, CI's `"22"` resolves to 22.x). On v25.9.0 the same specs and source give 1165 functions and 76.13%. The pre-bump lockfile gives the same 76.13% on v25.9.0 (log `14`), and `web/` has not changed since sprint 522's era (`git log -- web`). Under Node 22.23.5 (installed with `npm install node@22.23.5 --prefix <scratchpad>`, first on `PATH`), the totals equal sprint 622's to the digit and the gate exits 0. So the bumped lockfile passes the gate on the Node CI uses; the failure on this machine's default Node pre-exists the bump and comes from the V8 function count under Node 25.

**overall:** pass, with tar held back by its parents.

### blackboard_append

Not written (the lead owns BLACKBOARD.md for this run). Proposed:

```
- **2026-12-04 built** — Sprint 629 (transitive advisory bumps) closed. Files: package-lock.json, process/signal_reports/sprint-629-report.md. cross-spawn 7.0.6->7.1.2, source-map-js 1.2.1->1.3.0, undici 7.29.1->7.30.3 and 6.29.0->6.29.1, tar 7.5.22->7.5.24 (held: app-builder-lib ^7.5.7, node-gyp ^7.5.4 exclude tar 8). Audit 25 (19 moderate, 5 high, 1 critical) -> 22 (19, 3, 0). Dual contract: pass.
- **2026-12-04 open question** — tar 8 needs a parent that admits it or an override; no released app-builder-lib (<=27.0.0-alpha.16) or node-gyp (<=13.1.0) does. Revisit when either releases with a tar ^8 range.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** none; the sequence is the command list above.

- Payload anomaly: the coverage figures differ by Node major (1165 vs 1133 functions). Disposition: `recorded`; the CI figure (Node 22) is the one the threshold names. `package.json` has no `engines` field, so a local run on Node 25 fails a gate CI passes. Not changed here.
- Payload anomaly: tar's `fixAvailable: true` conflicts with the parents' ranges. Disposition: `recorded` (above).
- Vocabulary gap, missing pair, order, timing, tone: none.
- Untracked `.coverage` and `coverage.xml` exist in `../substrate` (kernel worktree, untracked, not created by any command in this card; no tracked file there changed).

### status_and_blockers

`status: complete-partial; deferred: tar to 8.x (a parent range or an override; revisit when app-builder-lib or node-gyp releases admitting tar ^8)`

### artifact_payloads

`package-lock.json`: five `version` lines, with their `resolved` and `integrity`, as `git diff -- package-lock.json` shows (16 insertions, 16 deletions). The before and after lockfiles are saved in the log folder as `package-lock.before.json` and `package-lock.after.json`.
