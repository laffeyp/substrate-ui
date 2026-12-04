# SIGNAL_REPORT — Sprint 627

Logs: `runs/packaged/sprint-627-20261203T231854/` (git-ignored), each command's exit in its `.exit` file or its log's last line, run under bash with `set -o pipefail`. Audited on 2026-12-03 against the npm registry's advisory endpoint; the advisory set changes with the registry.

## 1. Observed

### scope_confirmation

Add an `npm audit` step to the `web` job before the build, `.github/dependabot.yml` for `npm` and `github-actions` weekly, and record every advisory standing today (package, installed version, advisory id and severity, `dependencies` or `devDependencies`, the fixing version, minor or major) so each becomes its own lock-bump card; choose and justify `--audit-level`. No change to `package.json` or `package-lock.json` in this card, no `npm audit fix`, no commit, no push.

### work_performed

- Read npm's `audit` documentation and `audit-level` and `omit` definitions, and GitHub's Dependabot options reference (below).
- Ran `npm audit --json` on the worktree's lockfile and on `HEAD`'s lockfile, `npm audit --omit=dev`, and `npm audit` at levels moderate, high and critical, with and without `--omit=dev`.
- Computed the fixing version of every advisory from its vulnerable range and npm's published versions, and each package's root dependency from `npm explain`.
- Added the step "Dependency advisories (npm audit, high and above)" to `ci.yml`, directly before the build, and wrote `.github/dependabot.yml`; validated both.

### signal_trace

None (`Emits` empty).

### signal_trace_tags

None.

## 2. Expected

`Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

- npm `audit`: https://github.com/npm/cli/blob/latest/docs/lib/content/commands/npm-audit.md. "Exit Code": exit 0 when no vulnerabilities are found; when some are, "the exit code will depend on the `audit-level` config". "`--audit-level` ... specify the minimum vulnerability level that will cause the command to fail" (in CI). `--omit`: "packages will be omitted from the submitted payload as appropriate". The `audit-level` values (`info`, `low`, `moderate`, `high`, `critical`, `none`) and the `omit` values (`dev`, `optional`, `peer`) are in https://github.com/npm/cli/blob/latest/workspaces/config/lib/definitions/definitions.js (the page's own config section is generated and was empty in the source file). `--json` is shown in the page's Examples ("Get the detailed audit report in JSON format: `npm audit --json`"). npm 11.12.1 ran here.
- GitHub Dependabot: https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference (source: https://github.com/github/docs/blob/main/content/code-security/reference/supply-chain-security/dependabot-options-reference.md). Required keys: `version` ("Always: `2`"), `updates`, `package-ecosystem`, `directory` or `directories`, `schedule.interval` (`daily`, `weekly`, ...; `weekly` "once a week, by default on Monday"). Ecosystem value for GitHub Actions: `github-actions`; its `directory` is `/` ("Dependabot will search the `/.github/workflows` directory"). The page's examples use `npm`.
- Schema: GitHub publishes no schema file that I found; SchemaStore's `dependabot-2.0.json` ("GitHub Dependabot v2 config", https://json.schemastore.org/dependabot-2.0.json) is the community one. Validation is against that.
- electron-builder: `node_modules/app-builder-lib/scheme.json`, `electronVersion`: "Defaults to version of `electron` ... dependency"; `electron-builder.config.js` does not set it.

### The audit today (logs `01`-`05`, `audit.json`)

`npm audit --json` exits 1: 25 vulnerable packages (npm's "vulnerabilities" are packages): 19 moderate, 5 high, 1 critical. The packages carry 49 distinct advisory ids (56 rows below, because `undici` and `minimatch` each have two installed versions); by advisory severity: 1 critical, 30 high, 22 moderate, 3 low.

Sprint 601's `npm ci` printed 21 (15 moderate, 5 high, 1 critical). The 25 are not from sprint 625's `dependency-cruiser`: the `HEAD` lockfile alone audits at 25 today, the same 25 packages (log `02`; the two package sets compared equal). Four moderate advisories reached the database after sprint 601, or sprint 601 counted differently; I did not determine which.

### What stands at each level (logs `05` and `09`)

| Command | Exit |
| --- | --- |
| `npm audit` (default, any severity) | 1 |
| `npm audit --audit-level=moderate`, `high` and `critical`, whole tree | 1, 1, 1 |
| `npm audit --omit=dev` and with each of those levels | 0, 0, 0, 0; 0 vulnerabilities |
| `npm audit --audit-level=high` (the CI step's command) | 1: 25 vulnerabilities (19 moderate, 5 high, 1 critical) |

### Chosen level: `high`, over the whole tree

The step runs `npm audit --audit-level=high`. It fails today and is expected to, until the six packages at high or critical are bumped.

- Whole tree, not `--omit=dev`. Every one of the 25 packages sits in the dev tree, and `--omit=dev` finds 0 at every level. But `electron` 44.4.5 is a `devDependency`, and electron-builder packages the version of `electron` it finds (`scheme.json` above), so the shipped runtime is in the dev tree. `--omit=dev` would report a clean audit while GHSA-jr5w-w6x2-84p9 (high) stands on the runtime that ships.
- `high`, not `moderate`. 19 of the 25 packages are moderate: the minimatch advisories and the packages that only depend on it (the `@typescript-eslint` packages, `eslint`, `electron-builder`, `c8`), `esbuild` (dev server, reached by `vite` and `tsx`), `fast-uri`, `glob`. None is reachable from the shipped app and the fixes are majors of tooling (`minimatch` 9/10 to 11, `glob` 13 to 14). A moderate level fails on every one of them for no change in what ships.
- `high`, not `critical`. Critical is one advisory, `cross-spawn` (Windows batch-file command injection), in build tooling; the `high` electron advisory is the one that ships.
- What `high` also fails on: build-time tools (`tar` 20 high advisories, `vite`, `source-map-js`, `undici`, `cross-spawn`). Those are a supply-chain exposure on the CI runner and the developer's machine, not in the app. Whether those should fail CI is a policy choice; `critical` plus a separate `electron` check would be the narrower alternative, and was not built.
- Placement: directly before the build, after the three measuring steps (jscpd, client-spec coverage, diff-cover), so a failing audit does not stop them. A failing audit does skip the build step (GitHub's default `success()` status check), and the build already fails today on mypy for `server.py`; both report on the same run.

### Advisories, one row each

Fixing version: the lowest published stable version at or above the installed one that is outside the advisory's vulnerable range (`npm view <package> versions`). "Bump" compares it with the installed version. Titles are cut at 90 characters.

| Package | Installed | Advisory | Severity | Title | Fixed in | Bump |
| --- | --- | --- | --- | --- | --- | --- |
| cross-spawn | 7.0.6 | GHSA-ghv9-86vm-4v8m | critical | cross-spawn: Command injection on Windows when spawning batch files | 7.1.0 | minor |
| cross-spawn | 7.0.6 | GHSA-m6qr-m48x-3xhh | high | cross-spawn: Argument injection on Windows via backslashes before a double quote | 7.1.0 | minor |
| electron | 44.4.5 | GHSA-jr5w-w6x2-84p9 | high | Electron: Mitigation for compromised eMudhra intermediate certificates | 44.9.1 | minor |
| source-map-js | 1.2.1 | GHSA-68fv-2mgg-jv7q | high | source-map-js allows event-loop denial of service through indexed source-map section offse | 1.2.2 | patch |
| tar | 7.5.22 | GHSA-25mm-r35j-6hgm | high | node-tar UnpackSync never completes sync-stream extraction after any failing entry (PEND/U | 8.0.0 | major |
| tar | 7.5.22 | GHSA-3wwj-8j6r-q339 | high | node-tar: Symlink containment bypass via chained symlinks lets tar.x() create links that r | 8.0.0 | major |
| tar | 7.5.22 | GHSA-4pf9-5fpx-xmr6 | high | node-tar: Symlink target escapes the extraction directory through an in-archive symlink ch | 8.0.0 | major |
| tar | 7.5.22 | GHSA-6wwr-g865-f46r | high | node-tar: Nested symlink target can escape node-tar extraction root | 8.0.0 | major |
| tar | 7.5.22 | GHSA-72fp-85cc-g945 | high | node-tar crashes the process with an uncaught exception on a 4-byte zstd magic header when | 8.0.0 | major |
| tar | 7.5.22 | GHSA-7c32-79xj-j3jp | high | node-tar: A small archive exhausts memory or CPU through path-reservation bookkeeping | 8.0.2 | major |
| tar | 7.5.22 | GHSA-98v3-7xjr-fg83 | high | node-tar async extraction deadlocks permanently when an entry's linkpath is a hierarchical | 8.0.0 | major |
| tar | 7.5.22 | GHSA-9hmx-4f52-v64x | high | node-tar: Decompression within the ratio limit is buffered in memory without backpressure, | 8.0.0 | major |
| tar | 7.5.22 | GHSA-ffhw-4r4q-5cwv | high | node-tar: Global PAX extended header injects attacker-controlled linkpath into tar.Parser  | 8.0.0 | major |
| tar | 7.5.22 | GHSA-gvrf-jx37-rjv5 | high | node-tar: Symlink linkpath escape check is lexical: '..' after an in-archive symlink creat | 8.0.0 | major |
| tar | 7.5.22 | GHSA-hqgx-p3r3-2cfg | high | node-tar: SymbolicLink extraction escapes the extraction directory on non-Windows hosts vi | 8.0.0 | major |
| tar | 7.5.22 | GHSA-jmj2-9c5q-vw73 | high | node-tar: Symlink linkpath containment bypass via entry paths ending in '/.' | 8.0.0 | major |
| tar | 7.5.22 | GHSA-mhqm-9wj8-w7r4 | high | node-tar: Symlink containment bypass via nested symlink + '..' (lexical linkpath check) | 8.0.0 | major |
| tar | 7.5.22 | GHSA-mpg7-vg3p-wc3m | high | node-tar: Newline injection in PAX extended-header records enables entry-attribute forgery | 8.0.0 | major |
| tar | 7.5.22 | GHSA-ph3c-p786-j4rp | high | node-tar: Non-finite PAX size (Infinity) bypasses validation, causing extraction entry los | 7.5.24 | patch |
| tar | 7.5.22 | GHSA-qv2w-fc3h-pm27 | high | node-tar: Archive framing differential from PAX size still being applied to GNU/PAX meta e | 8.0.0 | major |
| tar | 7.5.22 | GHSA-rgjp-p5j7-w36x | high | node-tar parses PAX extended headers by newline-splitting instead of length-delimiting, ca | 8.0.0 | major |
| tar | 7.5.22 | GHSA-wpwg-r92p-fjjh | high | node-tar: Incomplete NUL-byte truncation in ustar, GNU, and PAX names causes name differen | 8.0.0 | major |
| tar | 7.5.22 | GHSA-xm6h-2993-3ch9 | high | node-tar PathReservations.getDirs() quadratic memory amplification via unbounded symlink l | 8.0.0 | major |
| undici | 7.29.1 | GHSA-2m5v-pch6-74hx | high | undici vulnerable to TLS certificate validation bypass via dropped tls options in Agent | 7.30.1 | minor |
| undici | 6.29.0 | GHSA-2m5v-pch6-74hx | high | undici vulnerable to TLS certificate validation bypass via dropped tls options in Agent | 6.29.1 | patch |
| undici | 7.29.1 | GHSA-4w7w-5xrc-9h26 | high | undici vulnerable to cache poisoning and cross-user disclosure via cross-origin redirects | 7.30.1 | minor |
| undici | 7.29.1 | GHSA-qrxm-fqhp-jwvm | high | undici vulnerable to Denial of Service via TLS 1.2 certificate-changing renegotiation | 7.30.1 | minor |
| undici | 6.29.0 | GHSA-qrxm-fqhp-jwvm | high | undici vulnerable to Denial of Service via TLS 1.2 certificate-changing renegotiation | 6.29.1 | patch |
| undici | 7.29.1 | GHSA-xjj6-f33q-929c | high | undici vulnerable to Denial of Service via unhandled error on excessive content-encodings | 7.30.1 | minor |
| undici | 6.29.0 | GHSA-xjj6-f33q-929c | high | undici vulnerable to Denial of Service via unhandled error on excessive content-encodings | 6.29.1 | patch |
| vite | 5.4.21 | GHSA-587h-7wmj-h5pm | high | launch-editor: `fs.existsSync()` existence check can be bypassed on Windows | 6.4.4 | major |
| electron | 44.4.5 | GHSA-x562-297c-g43g | moderate | Electron: Pointer lock permission requests can be attributed to the wrong frame | 44.5.0 | minor |
| esbuild | 0.21.5 | GHSA-67mh-4wv8-2f99 | moderate | esbuild enables any website to send any requests to the development server and read the re | 0.25.0 | minor |
| fast-uri | 3.1.8 | GHSA-w74x-v6f9-j3xg | moderate | fast-uri vulnerable to URI scheme spoofing via percent-encoded scheme decoding | 3.1.9 | patch |
| fast-uri | 3.1.8 | GHSA-wjr9-j795-jxcr | moderate | fast-uri vulnerable to host confusion via unchecked WHATWG host canonicalization | 3.1.9 | patch |
| glob | 13.0.7 | GHSA-qxr8-q827-836c | moderate | Glob : `ignore` patterns lack the braceExpandMax limit applied to `pattern` | 14.0.6 | major |
| minimatch | 9.0.9 | GHSA-c859-jr93-m5j4 | moderate | minimatch: minimatch.escape() output matches more or less than the literal input | 11.0.8 | major |
| minimatch | 10.2.6 | GHSA-c859-jr93-m5j4 | moderate | minimatch: minimatch.escape() output matches more or less than the literal input | 11.0.8 | major |
| minimatch | 9.0.9 | GHSA-g3hv-75wg-m249 | moderate | minimatch has potential denial of service via globparts amplification | 11.0.1 | major |
| minimatch | 10.2.6 | GHSA-g3hv-75wg-m249 | moderate | minimatch has potential denial of service via globparts amplification | 11.0.1 | major |
| tar | 7.5.22 | GHSA-p96f-8xj2-g85p | moderate | node-tar: ReadEntry pending PAX size reapplication permits metadata-body file smuggling  | 8.0.0 | major |
| undici | 7.29.1 | GHSA-4qv8-2p9j-2685 | moderate | undici vulnerable to Denial of Service via unbounded memory in the EventSource parser | 7.30.1 | minor |
| undici | 6.29.0 | GHSA-4qv8-2p9j-2685 | moderate | undici vulnerable to Denial of Service via unbounded memory in the EventSource parser | 6.29.1 | patch |
| undici | 7.29.1 | GHSA-55wc-3pg8-jfw6 | moderate | undici vulnerable to Denial of Service via unhandled exception in the decompress intercept | 7.30.1 | minor |
| undici | 7.29.1 | GHSA-9fm3-97px-rjf6 | moderate | undici WebSocket client vulnerable to Denial of Service via unbounded automatic PONG buffe | 7.30.1 | minor |
| undici | 6.29.0 | GHSA-9fm3-97px-rjf6 | moderate | undici WebSocket client vulnerable to Denial of Service via unbounded automatic PONG buffe | 6.29.1 | patch |
| undici | 7.29.1 | GHSA-f72v-6w45-q472 | moderate | undici vulnerable to Subresource Integrity bypass via non-lowercase algorithm tokens | 7.30.1 | minor |
| vite | 5.4.21 | GHSA-4w7w-66w2-5vf9 | moderate | Vite Vulnerable to Path Traversal in Optimized Deps `.map` Handling | 6.4.2 | major |
| vite | 5.4.21 | GHSA-698v-4r3x-3vcv | moderate | launch-editor: escapeCmdArgs() omits % escaping on Windows | 6.4.4 | major |
| vite | 5.4.21 | GHSA-fx2h-pf6j-xcff | moderate | vite: `server.fs.deny` bypass on Windows alternate paths | 6.4.3 | major |
| vite | 5.4.21 | GHSA-r825-w8mm-5pxw | moderate | launch-editor: Editor CLI flag misinterpretation causing arbitrary command execution for s | 6.4.4 | major |
| vite | 5.4.21 | GHSA-rq7h-c2jc-7f22 | moderate | Vite: Files outside `server.fs.allow` could be served when project paths match system path | 6.4.4 | major |
| vite | 5.4.21 | GHSA-v6wh-96g9-6wx3 | moderate | launch-editor: NTLMv2 hash disclosure via UNC path handling on Windows | 6.4.3 | major |
| fast-uri | 3.1.8 | GHSA-333x-w4r6-6crp | low | fast-uri vulnerable to scheme injection via an unescaped first-segment colon in suffix ref | 3.1.9 | patch |
| fast-uri | 3.1.8 | GHSA-xhq7-xmqj-769h | low | fast-uri vulnerable to improper path equivalence in relative reference normalization | 3.1.9 | patch |
| vite | 5.4.21 | GHSA-9jrq-w75r-8gcw | low | Vite: Cross origin script execution through Vite custom middleware | 6.4.4 | major |

### Packages, one row each (each becomes a lock-bump card)

"Declared in" is the root `package.json` section for a direct dependency; a transitive package is in the dev tree under the root dependencies named in "Pulled in by" (from `npm explain`). All 25 are dev tree: `npm audit --omit=dev` lists none. A package marked "via" has no advisory of its own; it is vulnerable because a package it depends on is, and clears when that one does. The last column is npm's own `fixAvailable` field, as printed; I did not apply any of them. `fixAvailable: true` for `tar` cannot mean a bump inside the dependents' ranges: `app-builder-lib` requires `tar ^7.5.7` and `node-gyp` `^7.5.4` (`npm explain tar`), and the fix is 8.0.2; that needs an override or newer parents, which I did not test. `electron-builder@25.1.0` as the fix for `minimatch` is npm's suggestion and is a lower version than the installed 26.15.3.

| Package | Installed | Severity | Declared in | Pulled in by | Advisories | Fix (lowest version clearing every advisory) | npm's `fixAvailable` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| cross-spawn | 7.0.6 | critical | transitive (dev tree) | electron-builder, eslint, @typescript-eslint/eslint-plugin, typescript-eslint, @typescript-eslint/parser, eslint-plugin-react-hooks, jscpd, c8 | 2 | 7.0.6 -> 7.1.0 (minor) | true |
| electron | 44.4.5 | high | devDependencies | - | 2 | 44.4.5 -> 44.9.1 (minor) | true |
| source-map-js | 1.2.1 | high | transitive (dev tree) | jsdom, vite | 1 | 1.2.1 -> 1.2.2 (patch) | true |
| tar | 7.5.22 | high | transitive (dev tree) | electron-builder | 20 | 7.5.22 -> 8.0.2 (major) | true |
| undici | 6.29.0, 7.29.1 | high | transitive (dev tree) | electron-builder, electron, jsdom | 8 | 6.29.0 -> 6.29.1 (patch); 7.29.1 -> 7.30.1 (minor) | true |
| vite | 5.4.21 | high | devDependencies | - | 8 | 5.4.21 -> 6.4.4 (major) | vite@8.4.1 (major) |
| @electron/universal | 2.0.3 | moderate | transitive (dev tree) | electron-builder | via minimatch | with minimatch | electron-builder@25.1.0 (major) |
| @eslint/config-array | 0.23.5 | moderate | transitive (dev tree) | eslint, @typescript-eslint/eslint-plugin, typescript-eslint, @typescript-eslint/parser, eslint-plugin-react-hooks | via minimatch | with minimatch | true |
| @typescript-eslint/eslint-plugin | 8.70.1 | moderate | devDependencies | - | via @typescript-eslint/type-utils, @typescript-eslint/utils | with @typescript-eslint/type-utils, @typescript-eslint/utils | true |
| @typescript-eslint/parser | 8.70.1 | moderate | devDependencies | - | via @typescript-eslint/typescript-estree | with @typescript-eslint/typescript-estree | typescript-eslint@8.74.0 |
| @typescript-eslint/type-utils | 8.70.1 | moderate | transitive (dev tree) | @typescript-eslint/eslint-plugin, typescript-eslint | via @typescript-eslint/typescript-estree, @typescript-eslint/utils | with @typescript-eslint/typescript-estree, @typescript-eslint/utils | true |
| @typescript-eslint/typescript-estree | 8.70.1 | moderate | transitive (dev tree) | @typescript-eslint/parser, @typescript-eslint/eslint-plugin, typescript-eslint | via minimatch | with minimatch | typescript-eslint@8.74.0 |
| @typescript-eslint/utils | 8.70.1 | moderate | transitive (dev tree) | @typescript-eslint/eslint-plugin, typescript-eslint | via @typescript-eslint/typescript-estree | with @typescript-eslint/typescript-estree | typescript-eslint@8.74.0 |
| app-builder-lib | 26.15.3 | moderate | transitive (dev tree) | electron-builder | via @electron/universal, dmg-builder, electron-builder-squirrel-windows, minimatch | with @electron/universal, dmg-builder, electron-builder-squirrel-windows, minimatch | electron-builder@25.1.0 (major) |
| c8 | 12.0.0 | moderate | devDependencies | - | via test-exclude | with test-exclude | c8@9.1.0 (major) |
| dmg-builder | 26.15.3 | moderate | transitive (dev tree) | electron-builder | via app-builder-lib | with app-builder-lib | electron-builder@25.1.0 (major) |
| electron-builder | 26.15.3 | moderate | devDependencies | - | via app-builder-lib, dmg-builder | with app-builder-lib, dmg-builder | electron-builder@25.1.0 (major) |
| electron-builder-squirrel-windows | 26.15.3 | moderate | transitive (dev tree) | electron-builder | via app-builder-lib | with app-builder-lib | true |
| esbuild | 0.21.5 | moderate | transitive (dev tree) | vite, tsx | 1 | 0.21.5 -> 0.25.0 (minor) | vite@8.4.1 (major) |
| eslint | 10.11.0 | moderate | devDependencies | - | via minimatch | with minimatch | true |
| fast-uri | 3.1.8 | moderate | transitive (dev tree) | electron-builder | 4 | 3.1.8 -> 3.1.9 (patch) | true |
| glob | 13.0.7 | moderate | transitive (dev tree) | electron-builder, c8 | 1 | 13.0.7 -> 14.0.6 (major) | c8@9.1.0 (major) |
| minimatch | 9.0.9, 10.2.6 | moderate | transitive (dev tree) | electron-builder, eslint, @typescript-eslint/eslint-plugin, typescript-eslint, @typescript-eslint/parser, eslint-plugin-react-hooks, c8 | 2 | 9.0.9 -> 11.0.8 (major); 10.2.6 -> 11.0.8 (major) | electron-builder@25.1.0 (major) |
| test-exclude | 8.0.0 | moderate | transitive (dev tree) | c8 | via glob, minimatch | with glob, minimatch | c8@9.1.0 (major) |
| typescript-eslint | 8.70.1 | moderate | devDependencies | - | via @typescript-eslint/eslint-plugin, @typescript-eslint/parser, @typescript-eslint/typescript-estree, @typescript-eslint/utils | with @typescript-eslint/eslint-plugin, @typescript-eslint/parser, @typescript-eslint/typescript-estree, @typescript-eslint/utils | typescript-eslint@8.74.0 |

### Outside every scanner here (recorded for the runbook round, plan card F1)

- substrate-ui's Python dependencies are the kernel's `uv.lock` in `../substrate`, a separate repository; `npm audit` and `dependabot.yml` here do not read it.
- The bundled CPython 3.14.4 (`PY_VER="3.14.4"` in `scripts/fetch-python-runtime.sh`, a python-build-standalone release) is in the packaged app and is outside `npm audit`, Dependabot and the kernel lock.

### What did not hold as the card wrote it

- "21 advisories today": the audit now reports 25 packages (and 49 advisory ids), not 21; see above. The card's own figure was sprint 601's.
- The card says `package.json` and `package-lock.json` are not changed in this card. They are not, by this card; both carry sprint 625's `dependency-cruiser` change in the same worktree (the audit of `HEAD`'s lockfile, log `02`, is the clean comparison).
- "validates against GitHub's schema": no schema from GitHub; SchemaStore's `dependabot-2.0.json` is the one validated against (log `07`), with a control: the same file with `interval: fortnightly` fails it with 2 errors.

### dual_contract_self_grade

**signal contract:** `Emits` empty. Pass.

**artifact contract:**

- `.github/dependabot.yml` exists; `version: 2`; two `updates` entries, `npm` and `github-actions`, each `directory: "/"`, `interval: "weekly"`. [pass]
- `.github/workflows/ci.yml`: one audit step before the build. [pass]
- This report: advisory table, chosen level and why, the audit's exit code with that level (1). [pass]
- `package.json` and `package-lock.json`: not touched by this card; no `npm audit fix` run. [pass]

**command exit codes:**

| Log | Command | Result |
| --- | --- | --- |
| `01`, `audit.json` | `npm audit --json > audit.json` (worktree lockfile) | exit 1; `{"info":0,"low":0,"moderate":19,"high":5,"critical":1,"total":25}` |
| `02` | the same on `HEAD`'s `package.json` and `package-lock.json` copied to a scratch directory (`--package-lock-only`) | exit 1; same 25 packages |
| `03` | `npm audit --omit=dev --json` | exit 0; 0 vulnerabilities |
| `05` | the CI step's command, `npm audit --audit-level=high` | exit 1 (expected while the six packages at high or critical stand); 25 vulnerabilities (19 moderate, 5 high, 1 critical) |
| `06` | YAML parse of `ci.yml` and `dependabot.yml` (`python3 yaml.safe_load`) | exit 0 |
| `07` | `dependabot.yml` against SchemaStore's `dependabot-2.0.json` (`jsonschema` Draft 7) | exit 0; 0 errors; control 2 errors |
| `08` | `uvx pre-commit@4.7.0 run --all-files` | exit 0; 13 hooks passed |

**overall:** pass.

### blackboard_append

Not written (no BLACKBOARD edits). Proposed for the Supervisor:

```
- **2026-12-04 agent-resolved** — npm audit level in CI? Decision: `--audit-level=high`, whole tree, not `--omit=dev`. Grounds: project — electron is a devDependency and electron-builder packages its installed version (app-builder-lib scheme.json, electronVersion); `npm audit --omit=dev` finds 0 at every level while GHSA-jr5w-w6x2-84p9 (high) stands on electron 44.4.5; SDD — n/a; practice — npm docs, audit "Exit Code" and `--audit-level`. Revisit if: electron moves to `dependencies`, or build-tool highs should not fail CI.
- **2026-12-04 built** — Sprint 627 closed. Files: .github/dependabot.yml, .github/workflows/ci.yml, process/signal_reports/sprint-627-report.md.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** none fired; the trace is empty by contract.

**Observations:**

- Payload anomaly: the advisory count moved from 21 to 25 with no lockfile change between sprint 601 and the `HEAD` audit; the registry's advisory set grew. Disposition: `recorded` (above). A lockfile audited on two days can differ.
- Payload anomaly: the audit step fails on every run until six packages are bumped, and skips the build while it does. Disposition: `recorded`; the card expects the failure.
- Payload anomaly: `npm`'s `fixAvailable` is `true` for `tar` although the dependents' ranges exclude 8.x. Disposition: `recorded`, untested (applying a fix is out of scope).
- Vocabulary gap, missing pair, order, timing, tone: none.

### status_and_blockers

`status: complete`

### artifact_payloads

Files created: `.github/dependabot.yml`, `process/signal_reports/sprint-627-report.md`. Files modified: `.github/workflows/ci.yml` (one step and its comment). Contents are on disk at those paths.
