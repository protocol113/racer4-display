#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
dest=${1:?Pass a new output directory}
mkdir "$dest"
mkdir "$dest/build" "$dest/assets"
cp web/index.html web/studio.html web/patterns.html web/style.css web/studio.css "$dest/"
for name in Aurora Eclipse NeonGrid PrismHelix Reactor SolarTide TwinComets; do
  cp "web/assets/$name.gif" "$dest/assets/"
done
cp guide/wiring.svg web/assets/Racer4.svg web/assets/Racer4-overhead.svg "$dest/assets/"
cp web/build/encode-worker.js web/build/app.js web/build/studio.js web/build/viewer.js "$dest/build/"
cp web/build/bootloader.bin web/build/boot_app0.bin web/build/partitions.bin web/build/firmware.bin web/build/manifest.json "$dest/build/"
cp LICENSE NOTICE guide/NOTICES.txt "$dest/"
touch "$dest/.nojekyll"
# The hosted demo is optional so offline installer archives stay small.
if [ -n "${R4_PROMO:-}" ]; then
  cp web/watch.html "$dest/"
  cp guide/promo.jpg "$dest/assets/"
  cp "$R4_PROMO" "$dest/assets/promo.mp4"
fi
