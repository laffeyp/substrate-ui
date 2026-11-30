#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
# sync-kernel.sh — one command to put a kernel-only change into the installed app.
#
# The substrate kernel (../substrate/src/substrate) is pure Python and ships LOOSE on
# disk at <app>/Contents/Resources/python/lib/python3.14/site-packages/substrate/.
# A kernel-only change needs none of the runbook's pack:runtime + electron-builder
# machinery (which rebuilds CPython and re-zips the stdlib); it needs the changed
# .py files on disk in the installed app, and an app restart to load them.
#
# This script rsyncs the source tree over the installed package, drops the shipped
# bytecode (the server runs PYTHONDONTWRITEBYTECODE=1, so a stale .pyc would win over
# fresh .py), quits the app, and reopens it. Then re-open the session in the app.
#
# Run it from a terminal, NOT from a session inside the app: quitting the app ends
# every session it hosts.
#
# Usage:
#   scripts/sync-kernel.sh                    # Substrate.app (the working install)
#   SUBSTRATE_APP="Substrate Next" scripts/sync-kernel.sh
set -euo pipefail

UI_REPO="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$UI_REPO/../substrate/src/substrate"
APP="${SUBSTRATE_APP:-Substrate}"
BUNDLE="/Applications/$APP.app"
SP="$(ls -d "$BUNDLE/Contents/Resources/python"/lib/python*/site-packages)"

[ -d "$SRC" ] || { echo "sync-kernel: no kernel source at $SRC" >&2; exit 1; }
[ -d "$SP/substrate" ] || { echo "sync-kernel: no installed kernel at $SP/substrate" >&2; exit 1; }

rsync -a --delete "$SRC/" "$SP/substrate/"
find "$SP/substrate" -name '__pycache__' -type d -prune -exec rm -rf {} + 2>/dev/null || true

osascript -e "tell application \"$APP\" to quit" || true
for _ in $(seq 1 60); do
  pgrep -f "$BUNDLE/Contents/MacOS/" >/dev/null 2>&1 || break
  sleep 1
done

open -g "$BUNDLE"
echo "sync-kernel: $SRC -> $SP/substrate; $APP quit and reopened."
