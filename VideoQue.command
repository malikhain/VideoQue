#!/bin/bash
# VideoQue launcher: builds the app, serves it on this Mac, opens the browser.
# Keep this window open while the party runs. Close the window to stop the app.
set -u
cd "$(dirname "$0")" || exit 1
APP_DIR="$PWD/apps/web"

pause_and_exit() {
  echo ""
  echo "$1"
  read -r -p "Press Enter to close this window."
  exit 1
}

[ -d "$APP_DIR" ] || pause_and_exit "Cannot find the app folder: $APP_DIR"
command -v python3 >/dev/null 2>&1 || pause_and_exit "python3 is not installed. Install the macOS command line tools and try again."

cd "$APP_DIR" || pause_and_exit "Cannot open the app folder."

# Find a free port. The port must stay the same, because the saved queue
# is kept per address in the browser.
PORT=""
for candidate in 5599 5600 5601 5602; do
  if lsof -nP -iTCP:"$candidate" -sTCP:LISTEN >/dev/null 2>&1; then
    continue
  fi
  PORT="$candidate"
  break
done
[ -n "$PORT" ] || pause_and_exit "Ports 5599 to 5602 are all busy. Close other apps and try again."
URL="http://127.0.0.1:$PORT/"

# Build the app when it is not built yet, or when the code changed.
NEED_BUILD=0
[ -f dist/index.html ] || NEED_BUILD=1
if [ "$NEED_BUILD" -eq 0 ]; then
  CHANGED="$(find src index.html .env package.json -newer dist/index.html -type f -print -quit 2>/dev/null)"
  [ -n "$CHANGED" ] && NEED_BUILD=1
fi

if [ "$NEED_BUILD" -eq 1 ]; then
  echo "Building the app. This takes a few seconds the first time..."
  if ! npm run build >/tmp/videoque-build.log 2>&1; then
    pause_and_exit "The build failed. Details are in /tmp/videoque-build.log"
  fi
fi

echo "Starting VideoQue at $URL"
echo "Close this window to stop the app."
echo ""
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory dist >/dev/null 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null' EXIT

for _ in 1 2 3 4 5 6 7 8 9 10; do
  sleep 0.5
  if curl -s --max-time 2 "$URL" | grep -q 'id="root"'; then
    open "$URL"
    wait "$SERVER_PID"
    exit 0
  fi
done

pause_and_exit "The local server did not start. Try again."
