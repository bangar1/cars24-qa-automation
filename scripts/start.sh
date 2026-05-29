#!/usr/bin/env bash
# Brings up the full stack: emulator → Appium server → FastAPI server.
# Each piece logs to /tmp/{emulator,appium,cars24_qa}.log.
# Re-running is idempotent: it skips anything already up.

set -u

ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
export ANDROID_HOME
export ANDROID_SDK_ROOT=$ANDROID_HOME
export PATH=$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH

AVD_NAME=Pixel_7_API_34
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

bold()   { printf "\033[1m%s\033[0m\n" "$*"; }
dim()    { printf "\033[2m%s\033[0m\n" "$*"; }
green()  { printf "\033[32m%s\033[0m\n" "$*"; }
yellow() { printf "\033[33m%s\033[0m\n" "$*"; }
red()    { printf "\033[31m%s\033[0m\n" "$*"; }

bold "▶ Cars24 QA Automation — stack startup"

# Mobile path (emulator + Appium) is parked. The active runner is Browser-Use
# driving Chromium directly on the Mac. To re-enable mobile, restore the
# Emulator + Appium blocks from git history.

# FastAPI --------------------------------------------------------------------
if lsof -ti :8000 > /dev/null 2>&1; then
  green "✓ Backend already running on :8000"
else
  yellow "→ Starting backend (log: /tmp/cars24_qa.log)"
  cd "$ROOT"
  nohup uv run uvicorn main:app --port 8000 --host 127.0.0.1 \
    > /tmp/cars24_qa.log 2>&1 &
  echo "  pid=$!"
  sleep 3
  if lsof -ti :8000 > /dev/null 2>&1; then
    green "✓ Backend listening on :8000"
  else
    red "✗ Backend did not start — check /tmp/cars24_qa.log"
    exit 1
  fi
fi

echo
bold "Open http://127.0.0.1:8000 to use the app."
dim   "  tail -f /tmp/cars24_qa.log    # backend logs"
dim   "  scripts/stop.sh               # stop the backend"
