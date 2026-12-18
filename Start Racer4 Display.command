#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ ! -f web/build/app.js ]]; then
  echo "This checkout needs a local build. See README.md."
  exit 1
fi
if ! curl -fsS --max-time 2 http://127.0.0.1:4184/build/manifest.json | cmp -s - web/build/manifest.json; then
  if [[ -f private/start.sh ]]; then
    sh private/start.sh &
  else
    node scripts/server.js &
  fi
  server=$!
  trap 'kill "$server" 2>/dev/null || true' EXIT
  sleep 1
  kill -0 "$server"
fi
open -a "Google Chrome" http://127.0.0.1:4184/studio.html
if [[ -n "${server:-}" ]]; then wait "$server"; fi
