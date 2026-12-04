# SIGNAL_REPORT — Sprint 632 (tar 8 under electron-builder, by `overrides`)

Logs: `runs/packaged/sprint-632-20261204T002256/`.

## 1. Observed

### scope_confirmation

Replace tar 7.5.24 with a fixed 8.x through one `overrides` entry, and keep it only if everything that uses tar still works (electron-builder packaging, the packaged smoke); otherwise withdraw it and close partial with the advisories standing.

### work_performed

- Verified sources: npm `overrides` (`https://raw.githubusercontent.com/npm/cli/latest/docs/lib/content/configuring-npm/package-json.md`, the source of docs.npmjs.com/cli/configuring-npm/package-json: "Overrides are only considered in the root `package.json`"; a value can be an exact version); tar 8 (`https://raw.githubusercontent.com/isaacs/node-tar/main/CHANGELOG.md` and `README.md` "Migration from version 7"; `npm view tar@8.1.2`: `engines.node >=22`, `type: module`, `require` export to `./dist/commonjs/server/index.min.js`, no runtime dependencies). `npm view tar dist-tags`: latest 8.1.2. The audit's tar range is `<=8.0.1`, so 8.1.2 is outside it.
- Read tar's call sites in the parents (below), then applied `npm pkg set overrides.tar=8.1.2`, `npm install`, `npm ci`.
- Ran packaging, the packaged smoke, unit tests, audit with the override in place.
- Wrote `tar-callsites.cjs` (in the log folder): the three tar call shapes the parents use, run against whichever tar the lockfile resolves. Ran it on tar 8.1.2 and, after withdrawal, on tar 7.5.24.
- Withdrew the override: restored `package.json` and `package-lock.json` from card 631's saved post-upgrade files (vite 8.4.1, tar 7.5.24); `git diff package.json` shows only the vite line. Recorded the trial and the reason in `WORKING_AGREEMENT.md` "Dependency policy". The with-override files are kept as `with-override-package.json` and `with-override-package-lock.json` in the log folder.

### tar's call sites in the two parents

| call | file:line | form | tar 8.1.2 |
|---|---|---|---|
| `tar.create(tarArgs, [dir])`, `tarArgs = {file, portable, cwd, prefix}` | `node_modules/app-builder-lib/out/targets/archive.js:34` (`.tar.*` targets only) | awaited, with `file` | works |
| `tar.extract({file, cwd, strip: 1})` | `node_modules/app-builder-lib/out/util/electronGet.js:139, 153` (`.tar.gz` Electron/artifact downloads) | awaited, with `file` | works |
| `tar.extract({file: tarPath, strip, filter, onwarn, cwd})` | `node_modules/node-gyp/lib/install.js:211` | awaited, with `file` | works |
| `pipeline(res.body, new ShaSum(...), tar.extract({strip, cwd, filter, onwarn}))` | `node_modules/node-gyp/lib/install.js:233` | **stream form, no `file`** | **fails** |

The README's migration table: `stream.pipe(tar.x({ cwd }))` becomes `extract({ input: createReadStream(...), cwd })`; the CHANGELOG: "Remove callbacks and Node.js streams ... `list()` and `extract()` read the `input` option, or a `file`." node-gyp 12.4.0's range for tar is `^7.5.4`.

## 2. Expected

`npm ls tar` shows 8.x only; `pack:dev` exit 0; smoke passes; audit without tar. Fallback per the card: if tar 8 breaks something its parents rely on, withdraw and close partial.

## 3. Delta

### dual_contract_self_grade

signal contract: pass (nothing declared).

| step | command | exit | result |
|---|---|---|---|
| 00-02 | `npm pkg set overrides.tar=8.1.2`; `npm install`; `npm ci` | 0, 0, 0 | |
| 03 | `npm ls tar` (override) | 0 | `tar@8.1.2 overridden` under app-builder-lib; `tar@8.1.2 deduped` under node-gyp; no 7.x |
| 04, 05 | `npm run pack:runtime`, `npm run pack:dev` (override) | 0, 0 | `.app` at `dist-electron/mac-arm64/Substrate.app`; `dist-electron/Substrate-1.1.0-arm64.dmg` 173,276,974 bytes |
| 06 | `node tar-callsites.cjs` on tar 8.1.2 | 1 | create ok; extract with `file` ok; `pipeline(stream, extract({...}))`: `FAIL ERR_MISSING_ARGS The "streams" argument must be specified` |
| 07 | packaged smoke x3 (override bundle) | 0, 0, 0 | `packaged_app_smoke[packaged]: ok` |
| 08 | `npm run test:unit` | 0 | 274 pass, 0 fail |
| 09, 10 | `npm audit --audit-level=high`; `npm audit --json` (override) | 0 | 18 moderate, 0 high, tar not listed |
| 11, 12 | `npm ci`; `npm ls tar vite` (withdrawn) | 0, 0 | `tar@7.5.24`, `vite@8.4.1` |
| 13 | `node tar-callsites.cjs` on tar 7.5.24 | 0 | all three shapes ok |
| 14 | `uvx pre-commit@4.7.0 run --all-files` | 0 | 13 hooks Passed |
| 15 | `npm audit --json` (final state) | 1 | 19 vulnerabilities: 18 moderate, 1 high (tar) |

Content assertion `npm ls tar` lists no 7.x: holds with the override (step 03), does not hold in the final state (step 12), by the withdrawal.

**overall:** the override is withdrawn; close partial. The card's commands passed with it; the card's rule ("accept it only if everything that uses tar still works") did not.

### blackboard_append

Not written (the lead owns BLACKBOARD.md).

## 4. Hypothesis

### rubber_duck_observations

Sequence narration: the lockfile resolved tar 8.1.2 for both parents; electron-builder produced the `.app` and `.dmg` and the app passed its smoke; a direct call of node-gyp's header-download shape against tar 8.1.2 threw.

- **Observation 1 (missing pair):** the card's pass tests (`pack:dev`, smoke) do not execute node-gyp's tar call. `@electron/rebuild` logs `buildFromSource=false` and compiles no module for this app, so it never starts `node-gyp install`. A green packaging run with the override is therefore no evidence about that call; the direct call is. Disposition: recorded as the reason for withdrawal.
- **Observation 2 (vocabulary gap in the card, not a code gap):** the card's "Verify first" asks for the call sites; the withdraw rule names packaging and smoke only ("if tar 8 breaks either"). The rule's preamble ("everything that uses tar") and its example ("an API ... its parents rely on") cover node-gyp's call, so the call-site result decided it. Supervisor can reinstate the override: copy `with-override-package.json` and `with-override-package-lock.json` over the two files and `npm ci`. Reinstating trades 19 high advisories on a path (archive extraction at install/pack time of trusted Node headers and Electron zips) for a latent failure the next time a native module is compiled from source.
- **Observation 3:** tar 8.1.2 needs Node >=22. CI uses Node 22 (`.github/workflows` `node-version: "22"`), this machine 25.9.0; no `engines` field in `package.json`.

### status_and_blockers

status: complete-partial; deferred: the 19 high advisories on tar 7.5.24 stand; re-visit when `node-gyp` (or `@electron/rebuild`) releases a version that admits tar 8 or uses `extract({ input })`.

### artifact_payloads

No tracked-file change remains from this card except `WORKING_AGREEMENT.md` (one bullet, "`tar` stays at 7.5.24 (sprint 632)"). `package.json` and `package-lock.json` equal card 631's result. The diagnostic script is `runs/packaged/sprint-632-20261204T002256/tar-callsites.cjs`.
