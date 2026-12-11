#!/bin/bash
# Builds a clickable VideoQue.app that starts the app in Terminal.
set -eu
cd "$(dirname "$0")" || exit 1
ROOT="$PWD"
rm -rf VideoQue.app
osacompile -o VideoQue.app -e "do shell script \"open -a Terminal \" & quoted form of \"$ROOT/VideoQue.command\""
echo "Made $ROOT/VideoQue.app"
