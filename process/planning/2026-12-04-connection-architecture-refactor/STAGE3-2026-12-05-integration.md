# Connection refactor, stage 3 integration (card 683)

2026-12-05, branch `connection-refactor` at `5cf304e`. Every check below was run once, by the Supervisor, one at a time. Logs are in `runs/packaged/stage-3/`.

## Checks

| Command | Exit |
|---|---|
| `ruff check .`, `ruff format --check .`, `gen_kinds.py --check` | 0, 0, 0 |
| `npm run build`, `test:unit`, `vm_smoke` | 0, 0, 0 |
| `npm run test:py` | 0 (577 passed, 5 skipped) |
| `npm run test:window-host` | 0 |
| `uvx pre-commit@4.7.0 run --all-files` | 0 |
| `npm run golden-master` | 0: a pane attached through its window host receives every committed record's envelopes, identical |
| `npm run gate:window-trace` | 0: the `STREAM_*` trace matches card 656's; the reconnect on a host's death (card 682) is the one addition, outside this fixture |
| `npm run gate:host-isolation` | 0 |
| `npm run gate:baselines` | 0 (numbers below) |
| `npm run gates:electron` | 0 |

The Electron checklist review was redone in card 679: `process/planning/2026-12-03-analysis-tooling/REVIEW-2026-12-05-electron-security-checklist-r2.md`.

## Against the stage 1 baselines

| Measure | Card 658 (before) | Now | Change |
|---|---|---|---|
| ⌘Q, one window, to backend gone | 1172 ms median, 1197 p90 | 776 median, 777 p90 | faster |
| ⌘Q, four windows, to backend gone | 1879 median, 2507 p90 | 1585 median, 1592 p90 | faster |
| W1 open, link to last row drawn | 5203 ms median, 5724 p90 | 6850 median, 6907 p90 | 32% slower |
| W1 open, first row drawn | 2112 median, 2188 p90 | 2248 median, 2310 p90 | 6% slower |
| W1 renderer working set | 413 MB median | 454 MB median | 10% larger |
| Main's CPU, four windows | 0.032 s/s median | 0.04 s/s median over the load | about the same |

The four-window quit is still measured on a stalled page (22 to 24 of 66 to 70 steps missed per run), because requests still go through the renderer until stage 4.

## Not closed: the long session opens 32% slower

Opening W1 is slower because its session stream now comes through its window host. The host posts one port message per envelope (`electron/window_host/main.ts:59`), and the page handles them one at a time (`web/vm/electron_client.ts:142`). Today's `EventSource` path also delivers one event per envelope, so whether the per-message cost explains the 1.6 s is not yet measured. Card 686 measures where the time goes, then changes the host to post each batch it reads as one message. Stage 3 closes when W1's last row is drawn no later than card 658's median plus 5%.
