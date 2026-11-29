#!/usr/bin/env bash
# Runbook chapter 5A steps 17-20, detached (own session via the launcher's
# start_new_session) because step 17 quits Substrate Next, which hosts the
# session that launched this script. Per-step logs follow the run's
# NN-<name>.log convention.
set -uo pipefail

REPO="/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/substrate-ui"
LOGDIR="$REPO/runs/packaged/next-rebuild-20261128-224329"
APP="$REPO/dist-electron-next/mac-arm64/Substrate Next.app"
NEXT_MAIN="/Applications/Substrate Next.app/Contents/MacOS/Substrate"
WORK_MAIN="/Applications/Substrate.app/Contents/MacOS/Substrate"
SESSION_ID="s_c9a10872b8f747d6a30a8d70"
STAMP=$(date +%Y%m%d-%H%M%S)

export PATH="/Users/peterlaffey/.nvm/versions/node/v25.9.0/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
unset SUBSTRATE_HOME
cd "$REPO" || exit 1

log() { echo "$*" | tee -a "$LOGDIR/17-20-driver.log"; }
fail() { log "FAIL: $1"; exit 1; }

# pgrep -f does not match these paths on this machine (measured); ps does.
# Helpers carry --type=; the main process does not.
main_running() {
  ps -axo command= | grep -F "$1" | grep -vF -- "--type=" | grep -q .
}
main_pid() {
  ps -axo pid=,command= | grep -F "$1" | grep -vF -- "--type=" | awk '{print $1}' | head -1
}

SUB_PID_BEFORE=$(main_pid "$WORK_MAIN")
log "start $(date +%H:%M:%S); Substrate main pid before: ${SUB_PID_BEFORE:-NONE}"

sleep 20  # let the launching session's last message render before the quit

# Step 17 — quit Substrate Next; wait up to 60 s for the main pid to go.
osascript -e 'tell application "Substrate Next" to quit' > "$LOGDIR/17-quit.log" 2>&1
echo "osascript exit=$? (0 or non-zero both allowed)" >> "$LOGDIR/17-quit.log"
for i in $(seq 1 60); do
  main_running "$NEXT_MAIN" || break
  sleep 1
done
if main_running "$NEXT_MAIN"; then fail "step 17: Substrate Next main still up after 60 s"; fi
echo "step 17 ok: Substrate Next quit, main pid gone" >> "$LOGDIR/17-quit.log"
log "step 17 ok"

# Step 17a — the two installs side by side. Needs Substrate running.
main_running "$WORK_MAIN" || fail "step 17a: Substrate is not running"
if npx tsx harness/shakeout/two_installs.ts > "$LOGDIR/17a-two-installs.log" 2>&1; then
  log "step 17a ok"
else
  fail "step 17a exit non-zero — see 17a-two-installs.log"
fi

# Step 18 — trash the installed bundle.
OLDVER=$(/usr/libexec/PlistBuddy -c "Print :CFBundleVersion" "/Applications/Substrate Next.app/Contents/Info.plist") || fail "step 18: cannot read installed CFBundleVersion"
if mv "/Applications/Substrate Next.app" "$HOME/.Trash/Substrate Next-$OLDVER-replaced-$STAMP.app"; then
  echo "step 18 ok: trashed CFBundleVersion $OLDVER" > "$LOGDIR/18-trash.log"
  log "step 18 ok (trashed $OLDVER)"
else
  fail "step 18: mv to Trash failed"
fi

# Step 19 — install.
if ditto "$APP" "/Applications/Substrate Next.app" && xattr -dr com.apple.quarantine "/Applications/Substrate Next.app"; then
  echo "step 19 ok" > "$LOGDIR/19-install.log"
  log "step 19 ok"
else
  fail "step 19: ditto/xattr failed"
fi

# Step 20 — launch, in the background, with launchd's environment.
if env -i HOME="$HOME" USER="$USER" PATH=/usr/bin:/bin:/usr/sbin:/sbin open -g "/Applications/Substrate Next.app"; then
  echo "step 20 ok" > "$LOGDIR/20-launch.log"
  log "step 20 ok"
else
  fail "step 20: open failed"
fi

sleep 15

# 5A.1 verification snapshot.
{
  echo "=== 5A.1 verification ==="
  /usr/libexec/PlistBuddy -c "Print :CFBundleName" -c "Print :CFBundleIdentifier" -c "Print :CFBundleVersion" "/Applications/Substrate Next.app/Contents/Info.plist"
  echo "next main pid: $(main_pid "$NEXT_MAIN")"
  echo "substrate main pid before: ${SUB_PID_BEFORE:-NONE}  after: $(main_pid "$WORK_MAIN")"
  echo "--- Substrate Next log tail ---"
  tail -8 "$HOME/Library/Logs/Substrate Next/substrate.log"
  echo "--- latest Substrate Next trace APP_BOOTED ---"
  TRACE=$(ls -dt "$HOME/Library/Logs/Substrate Next/traces/"*/ 2>/dev/null | head -1)
  if [ -n "$TRACE" ]; then grep -h "APP_BOOTED" "${TRACE}main.jsonl" 2>/dev/null | head -2; fi
  echo "--- Substrate SERVER_STARTED count in its current boot ---"
  STRACE=$(ls -dt "$HOME/Library/Logs/Substrate/traces/"*/ 2>/dev/null | head -1)
  if [ -n "$STRACE" ]; then grep -c "SERVER_STARTED" "${STRACE}server.jsonl" 2>/dev/null; fi
} > "$LOGDIR/21-verification.log" 2>&1
log "verification written"

# Resume the launching session in the new build (runbook 5A intro).
open "substrate-next://session/$SESSION_ID"
log "17-20 done"
