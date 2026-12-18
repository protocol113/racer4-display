#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
dest=${1:?Pass a new output directory}
./scripts/package-site.sh "$dest"
mkdir "$dest/guide" "$dest/web" "$dest/private" "$dest/scripts" "$dest/agent"
mv "$dest/build" "$dest/assets" "$dest"/*.html "$dest"/*.css "$dest/web/"
cp web/*.js "$dest/web/"
cp agent/*.js "$dest/agent/"
cp scripts/music.js scripts/server.js scripts/drone.js scripts/check-playback.js "$dest/scripts/"
cp package.json package-lock.json 'Start Racer4 Display.command' README.md ARM-MAPPING.md MUSIC.md STUDIO.md AGENTS.md AGENT.md PERFORMANCE.md INSTALL.md TESTING.md RELEASE.md BENCH.md "$dest/"
cp guide/promo.jpg guide/wiring.svg guide/stack.svg guide/NOTICES.txt "$dest/guide/"
