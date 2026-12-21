#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
# Stop the Electron app and the server of this checkout, and start the app again.
#
# The app runs once: an Electron process left from an earlier start holds the lock, and a new one
# exits and leaves the old window. The script stops what runs from this checkout's paths, and every
# `npm exec electron` and `electron/cli.js`, waits until the app and the server are gone, starts one
# app, and returns when its server is up. The output goes to /tmp/substrate-ui-electron.log.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
ELECTRON_PATH="$REPO/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
SERVER_PATH="$REPO/server.py"
LOG="/tmp/substrate-ui-electron.log"

echo "[relaunch] repo: $REPO"

kill_matching() {
  local pattern="$1"
  local pids
  pids="$(pgrep -f "$pattern" || true)"
  if [ -n "$pids" ]; then
    echo "[relaunch] killing pattern='$pattern' pids: $pids"
    # shellcheck disable=SC2086 # pgrep prints one pid per line; kill needs each as its own argument
    kill -9 $pids 2>/dev/null || true
  fi
}

kill_matching "$ELECTRON_PATH"
kill_matching "$SERVER_PATH"
kill_matching "npm exec electron"
kill_matching "electron/cli.js"

for _ in $(seq 1 30); do
  if ! pgrep -f "$ELECTRON_PATH" >/dev/null 2>&1 \
     && ! pgrep -f "$SERVER_PATH" >/dev/null 2>&1; then
    break
  fi
  sleep 0.2
done

REMAIN_E="$( { pgrep -f "$ELECTRON_PATH" 2>/dev/null || true; } | wc -l | tr -d ' ')"
REMAIN_S="$( { pgrep -f "$SERVER_PATH" 2>/dev/null || true; } | wc -l | tr -d ' ')"
if [ "$REMAIN_E" != "0" ] || [ "$REMAIN_S" != "0" ]; then
  echo "[relaunch] FAILED to kill all: electron=$REMAIN_E server=$REMAIN_S" >&2
  pgrep -fla "$ELECTRON_PATH" 2>&1 || true
  pgrep -fla "$SERVER_PATH" 2>&1 || true
  exit 1
fi
echo "[relaunch] clean state confirmed"

: > "$LOG"
cd "$REPO"
nohup npm run electron > "$LOG" 2>&1 < /dev/null &
disown
echo "[relaunch] launched; log: $LOG"

for _ in $(seq 1 100); do
  if grep -q "server up on http" "$LOG" 2>/dev/null; then
    grep "port=" "$LOG" | head -1
    echo "[relaunch] up"
    exit 0
  fi
  sleep 0.1
done
echo "[relaunch] server did not come up within 10s — see $LOG" >&2
tail -20 "$LOG" >&2 || true
exit 1
