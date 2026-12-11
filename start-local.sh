#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

cd "$ROOT_DIR"

# Start Firebase emulators in the background
firebase emulators:start &
EMULATOR_PID=$!

cleanup() {
  if kill -0 "$EMULATOR_PID" 2>/dev/null; then
    kill "$EMULATOR_PID" || true
  fi
}
trap cleanup EXIT

# Start the web app in the foreground
cd "$ROOT_DIR/apps/web"
npm run dev &
WEB_PID=$!

# Open the app in the default browser after a short delay
sleep 2
if command -v open >/dev/null 2>&1; then
  open "http://localhost:5173"
fi

wait "$WEB_PID"
