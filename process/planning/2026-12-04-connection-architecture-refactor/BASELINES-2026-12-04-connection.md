# Connection refactor baselines: quit, W1 open, main's own load

Measured 2026-12-05 by `npm run gate:baselines` (`harness/shakeout/connection_baselines.ts`, card 658), ten runs each, on today's build before any host exists.

Machine: Apple M5 Max, 18 cores, 128 GiB, macOS 26.5.1, Node 25.9.0, Electron 44.9.1 run from source. Commit `c41b00e7dc01`, branch `connection-refactor`, with the script and its `package.json` line uncommitted. Three other Substrate or Electron main processes were running on the machine (the installed Substrate Next app and a second daemon); nothing else drove a window. p90 is the nearest rank: the 9th of ten sorted values. The full log is the run's output; every number below is copied from it.

## The three baselines

| Measurement | Median | p90 | Runs |
|---|---|---|---|
| ⌘Q, one window, three streaming panes and an editor: `app.quit()` to the backend gone | 1172 ms | 1197 ms | 10 |
| same, to the app process's exit | 1121 ms | 1145 ms | 10 |
| ⌘Q, four windows of three streaming panes, an editor in each: to the backend gone | 1879 ms | 2507 ms | 10 |
| same, to the app process's exit | 1823 ms | 2441 ms | 10 |
| W1 open: link to the last row drawn (seq at or past the record's last minus 500) | 5203 ms | 5724 ms | 10 of 10 drew it |
| W1 open: link to the first row drawn | 2112 ms | 2188 ms | 10 |
| W1 renderer working set (budget 1536 MB) | 413 MB | 448 MB | 10 |

Per-run quit to backend gone, one window: 1158 1167 724 1230 1195 1176 1146 1197 1185 1114 ms. Four windows: 1361 2162 1705 2513 2507 1564 2055 2052 1514 1429 ms. Per-run last-row time: 5185 4978 5200 5724 5129 5866 5205 5246 5298 5173 ms.

What each measures:
- Quit. `harness/shakeout/lib/window_load.ts` makes the page busy as card 664's gate does: per window three session panes whose turns print a line every 0.2 s (the first pane's session on a workspace with a 100,000-line file), the editor driven in the first pane (tree, open, type and save, scroll, lines and bytes reads, file watch, search), one more session in a new pane of the last window, then the editor open again in each window's first pane and the load held 15 s. The quit is `app.quit()`, the call the gates time. The 3000 ms bound of cards 657 and 664 holds at the median in both and is missed by none of the one-window runs; two of ten four-window runs (2513, 2507 ms) are within 500 ms of it.
- W1 record. Built once by the same code as `long_session_open.ts`: 37,606 envelopes (card: 37,603), 14.7 MiB hot segment. Each run copies it into a fresh launch and opens it from a `substrate://session/<id>` link. Open time uses the `wall` stamp of the first `TRANSCRIPT_ROW_DRAWN` that meets the gate's last-row rule, minus the time just before the link. Polling at 250 ms found the row 89 ms after it was written at the median (5292 ms). No `RENDERER_GONE`, no page crash, no `INVARIANT_BROKEN` in any run. The gate's own `elapsed_s` is not used: it stops only after three polls with no growth, so it adds six seconds to the figure.

## Main's own load

Taken from outside main. The interval is the first stream starting to the end of the 15 s hold: median 18 s with one window, 90 s with four.

| Measure | One window | Four windows |
|---|---|---|
| Main's CPU, seconds per second (`ps -o time=` every 500 ms), whole interval, median / p90 | 0.022 / 0.024 | 0.032 / 0.034 |
| Same, last 15 s only | 0.015 / 0.017 | 0.022 / 0.025 |
| Records main checked per second (every record in `main.jsonl`, `window-*.jsonl`, `server.jsonl`), median / p90 | 35.6 / 36.2 | 49.1 / 49.2 |
| Peak records in one second, median / p90 | 87 / 98 | 93 / 95 |
| Server records among them per run | 34 or 35 | 18 to 21 |
| `readServerRecords`, ms per second of load, median / p90 | 0.361 / 0.364 | 0.537 / 0.738 |
| `electron/invariants.ts` `see` over every record, ms per second, median / p90 | 0.119 / 0.122 | 0.119 / 0.170 |

`readServerRecords` (`electron/main.ts:144–171`) cannot be timed from outside, and the card changes no app code, so the figure is rebuilt from parts timed on the run's own files:
- one call that returns early (open, fstat, close of `server.jsonl`): 9.3 µs median with one window, 10.2 µs with four, over 20,000 calls;
- calls per second: 4 from the 250 ms timer, plus one for each record main checks that is not a server record (`checkRecord` calls it first);
- parse and `see` per server record: 3.3 µs median with one window, 2.7 µs with four.

The bytes `readSync` copies are not in the figure. They are at most the new `server.jsonl` bytes per second, which here is a few dozen small lines.

## What the numbers say

- Main is nearly idle under this load: 2 to 3 percent of one core, about half a millisecond a second in `readServerRecords`. The figure grows with the trace and with the records main checks, not with the page's load as such.
- The four-window load does not reach its full shape today. In all ten runs 30 of 54 steps missed their bounds (card 664's gate shows the same: panes 2 and 3 of most windows never connect, trees never list), because the six-connection pool is full. Records per second and main's CPU are therefore lower than a working four-window app would produce, and the later stages' runs will carry more records per second than this baseline. The quit time here is the quit of a stalled page; it is what milestone 1's gate must not exceed, and a later run that unstalls the page changes the load under it.
- Stage 3's bound on ⌘Q is the four-window p90, 2507 ms, and the one-window p90, 1197 ms. The card's earlier figures (0.6 s; 1.3 to 2.2 s) lie inside or below these ranges.

Run again with `npm run gate:baselines` (`RUNS`, `BASELINES=quit-1w,quit-4w,w1-open`, `HOLD_MS`, `PANES` choose).
